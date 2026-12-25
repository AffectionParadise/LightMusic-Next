// After npm run build. Optional --all checks every renderer with no lyric file.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-placeholder-'))
const id = 'a'.repeat(64)
const path = join(profile.path, id + '.wav')
const file = join(profile.path, 'reading.ttml')
writeFileSync(path, guideWave(60))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
  data: { [id]: {
    id, path, title: '秋日回声', artist: '云岸乐队', album: '山川来信',
    format: 'WAV', duration: 60, qualityChecked: true
  } },
  current: id, queue: [{ id, key: id }],
  prefs: {
    autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false, output: 'browser',
    followOS: false, followSystemMotion: false, style: 'sonnet', mode: 101
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
const set = (patch) => send({ type: 'settings', patch })
const state = () => w.evaluate(() => window.light.initial())
const frame = w.locator('main > iframe.folia')
const status = w.locator('button.folia-status')
const stage = w.frameLocator('main > iframe.folia')
const snap = async (name) => {
  if (!process.env.LIGHTMUSIC_SHOTS) return
  await w.waitForTimeout(450)
  const png = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    return (await win.webContents.capturePage()).toPNG().toString('base64')
  })
  writeFileSync(join(process.env.LIGHTMUSIC_SHOTS, name + '.png'), Buffer.from(png, 'base64'))
}
try {
  await w.locator('main > header').waitFor()
  // Observe the actual sandbox packets without modifying the player clock.
  await w.evaluate(() => {
    const post = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (data, ...rest) {
      if (data?.config?.lines) window.stageText = data.config.lines.map((l) => l.fullText)
      if (data?.bins) window.stageTime = data.time
      return post.call(this, data, ...rest)
    }
  })
  await send({ type: 'play', ids: [id] })
  await w.getByRole('button', { name: '打开播放页' }).click()
  await stage.locator('#stage[data-mode=sonnet] canvas').first().waitFor()
  await w.waitForFunction(() => document.querySelector('iframe.folia')?.dataset.stageState === 'ready')
  await status.waitFor()
  await send({ type: 'toggle' })
  const { session } = await state()
  const source = () => send({ type: 'lyricText', session })
  const host = await frame.elementHandle()
  const sameStage = async () => {
    assert.ok(await host.evaluate((el) => el.isConnected && el.matches('main.visual-page > iframe.folia')))
    assert.equal(await w.locator('footer[data-mode=compact]').count(), 1)
    assert.equal(await w.locator('.playpage,.no-lyrics').count(), 0)
  }
  await sameStage()
  assert.equal(await frame.getAttribute('data-content'), 'empty')
  assert.equal(await source(), '')
  assert.deepEqual((await state()).lines, [])
  const labels = ['秋日回声', '云岸乐队', '山川来信']
  assert.deepEqual(await w.evaluate(() => window.stageText), labels)
  await set({ foliaAutoHide: true })
  await w.locator('footer[data-mode=compact]').evaluate((el) => { el.dataset.idle = '' })
  await status.waitFor({ state: 'hidden' })
  await w.locator('.folia-launch').waitFor({ state: 'hidden' })
  await w.locator('footer[data-mode=compact]').evaluate((el) => { delete el.dataset.idle })
  await status.waitFor()
  await w.locator('.folia-launch').waitFor()
  console.log('PASS Folia status and options follow the compact bar idle transition')
  await set({ foliaAutoHide: false })
  await send({ type: 'seek', session, time: 28 })
  await w.waitForFunction(() => Math.abs(window.stageTime - 4) < 0.1)
  assert.ok(Math.abs((await state()).time - 28) < 1)
  await snap('placeholder')
  let wallpaper
  if (process.argv.includes('--all')) {
    const styles = catalog.styles.filter((item) => item.id !== 'normal')
    for (const { id } of styles) {
      await set({ style: id })
      const root = stage.locator('#stage[data-mode="' + id + '"]')
      await root.waitFor({ state: 'attached' })
      await root.evaluate((el) => new Promise((resolve, reject) => {
        const begin = performance.now()
        function check() {
          if (el.innerText.trim() || [...el.querySelectorAll('canvas')].some((c) => c.width && c.height) ||
            [...el.querySelectorAll('*')].some((node) => node.shadowRoot?.childElementCount) ||
            el.querySelector('iframe')) return resolve()
          if (performance.now() - begin > 4000) return reject(new Error('No stage content for ' + el.dataset.mode))
          requestAnimationFrame(check)
        }
        check()
      }))
      await w.waitForFunction(() => document.querySelector('iframe.folia')?.dataset.stageState === 'ready')
      await sameStage()
      assert.deepEqual(errors, [], id)
      console.log('PASS empty', id)
    }
    await set({ style: 'sonnet' })
    // Hidden test windows do not attach to the OS desktop.
    if ((await state()).windowing.wallpaper !== 'unsupported') {
      const created = app.waitForEvent('window', { timeout: 8000 })
      const enabling = send({ type: 'wallpaperMode' })
      await w.locator('.decision-actions [data-answer=confirm]').click()
      await enabling
      wallpaper = await created
      wallpaper.setDefaultTimeout(8000)
      await wallpaper.waitForURL(/#wallpaper$/)
      await wallpaper.frameLocator('iframe.folia[data-content=empty]').locator('#stage[data-mode=sonnet] canvas').first().waitFor()
    }
  }
  await set({ staticLyrics: true, offset: -2 })
  await w.waitForFunction(() => window.stageTime === 2)
  await set({ staticLyrics: false })
  await w.waitForFunction(() => window.stageTime === 4)
  console.log('PASS empty stage, independent visual loop and still image')

  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, file)
  const plain = '<tt><body><p>静读第一行</p><p>静读第二行</p></body></tt>'
  writeFileSync(file, plain)
  await status.click()
  await w.locator('iframe.folia[data-content=reading]').waitFor()
  if (wallpaper) {
    await wallpaper.locator('iframe.folia[data-content=reading]').waitFor()
    await set({ wallpaperStyle: 'lyrics' })
    await wallpaper.locator('.wallpaper-line').getByText('静读第一行', { exact: true }).waitFor()
    await set({ wallpaperStyle: 'follow' })
    await wallpaper.locator('iframe.folia[data-content=reading]').waitFor()
    await send({ type: 'wallpaperMode' })
    console.log('PASS isolated follow wallpaper and lyrics-only reading')
  }
  await sameStage()
  assert.equal(await source(), plain)
  assert.deepEqual(await w.evaluate(() => window.stageText), labels)
  await status.press('Enter')
  await w.locator('.lyric-unsynced').waitFor()
  await snap('reading')
  assert.equal(await w.locator('.lyric-scroll .stamp').count(), 0)
  await w.keyboard.press('Escape')
  await w.locator('.folia-reading').waitFor({ state: 'detached' })
  assert.equal((await state()).time, 28)
  await set({ language: 'en', theme: 'day', reduce: true })
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    win.setContentSize(690, 490)
    win.webContents.setZoomFactor(2)
  })
  for (const titlebarSide of ['left', 'right']) {
    await set({ titlebarSide })
    await w.locator('main > header[data-controls=' + titlebarSide + ']').waitFor()
    const ok = await w.locator('main > header button').evaluateAll((buttons) => {
      const rects = buttons.map((el) => el.getBoundingClientRect()).filter((box) => box.width)
      rects.sort((a, b) => a.left - b.left)
      return rects.every((box, i) => box.left >= 0 && box.right <= innerWidth &&
        (!i || box.left >= rects[i - 1].right))
    })
    assert.ok(ok, 'visible, non-overlapping title bar controls on ' + titlebarSide)
  }
  await snap('narrow-header')
  await w.getByRole('button', { name: 'Read lyrics' }).click()
  await w.locator('.lyric-unsynced').waitFor()
  await snap('narrow')
  writeFileSync(file, '<tt><body><p begin="0s">第一句</p><p begin="25s">回到原词</p></body></tt>')
  await w.getByRole('button', { name: 'Open lyrics file' }).click()
  await w.locator('.folia-reading').waitFor({ state: 'detached' })
  await w.waitForFunction(() => window.stageText?.includes('回到原词') && window.stageTime === 26)
  await sameStage()
  assert.equal(await status.count(), 0)
  assert.equal((await state()).session, session)
  await set({ style: 'normal' })
  await w.locator('.playpage .words').waitFor()
  assert.equal(await frame.count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS source integrity, 200% English reader, timed import, offset and explicit standard style')
} finally {
  await app.close()
  profile.remove()
}
