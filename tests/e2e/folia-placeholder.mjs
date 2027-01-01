// 在 npm run build 后运行。可传 --all 检查每种渲染器缺少歌词文件的情况。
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
  // 观察沙箱真实数据包，不修改播放时钟。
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
    // 隐藏测试窗口不附着到系统桌面。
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

  const mixedFile = join(profile.path, 'mixed.lrc')
  const mixed = [
    '[version:2]', '[Verse]', '[00:03.000]云影', '第一处缺少时间', '第二处缺少时间',
    '【００：１５，０００】小路', '[副歌]', '[00:23]蓝天', '等灯亮起', '[00:31]街角',
    '[note:sample]', '<00:39.10>晨<00:39.50>光<00:40.00>', '最后一句'
  ].join('\n')
  writeFileSync(mixedFile, mixed)
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, mixedFile)
  await status.click()
  await w.locator('iframe.folia[data-content=mixed]').waitFor()
  const sync = w.locator('.folia-sync')
  await status.press('Enter')
  await sync.waitFor()
  const list = sync.getByRole('listbox')
  const search = sync.locator('.sync-sidebar input')
  const focusLine = sync.locator('.sync-current strong')
  const clock = sync.locator('.sync-actions input')
  const apply = sync.getByRole('button', { name: '应用', exact: true })
  assert.equal(await list.getByRole('option').count(), 7)
  assert.equal(await focusLine.innerText(), '[Verse]')
  assert.equal(await source(), mixed)
  const revision = (await state()).lyricRevision
  await snap('sync')
  const textFilter = sync.getByRole('button', { name: '仅看缺少时间的歌词' })
  await textFilter.click()
  assert.equal(await list.getByRole('option').count(), 4)
  await textFilter.click()
  await search.fill('#6')
  assert.equal(await focusLine.innerText(), '[副歌]')
  await search.fill('段落标记')
  assert.equal(await list.getByRole('option').count(), 2)
  await search.fill('')
  const winSize = async (width, height, scale) => {
    await app.evaluate(({ BrowserWindow }, [x, y, z]) => {
      const win = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main'))
      win.setContentSize(x, y)
      win.webContents.setZoomFactor(z)
    }, [width, height, scale])
    await w.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  const sizes = [
    [2560, 1440, 1], [1920, 1080, 1], [1366, 768, 1.25], [1232, 870, 1.5], [1226, 860, 1.5],
    [980, 720, 1.5], [975, 720, 1.5], [960, 650, 1.75], [690, 490, 2]
  ]
  for (const [width, height, scale] of sizes) {
    const small = width / scale < 700
    await set({ language: small ? 'en' : 'zh', theme: small ? 'day' : 'default', reduce: small })
    await winSize(width, height, scale)
    await search.fill('第二处')
    const measure = () => sync.evaluate(el => {
      const boxes = [el, ...el.querySelectorAll('.sync-review,.sync-heading,.sync-tabs,.sync-sidebar,.sync-detail,.sync-inspect,.sync-context,.sync-current,.sync-timing,.sync-step,.sync-actions')]
      const clipped = boxes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.className)
      const r = el.getBoundingClientRect()
      return {css: [innerWidth, innerHeight], dpr: devicePixelRatio, clipped, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1}
    })
    const overview = await measure()
    assert.deepEqual(overview.clipped, [], 'search at ' + width)
    assert.ok(overview.inside)
    if (width === 690) await snap('review-' + width)
    await list.getByRole('option').first().click()
    assert.equal(await focusLine.innerText(), '第二处缺少时间')
    if (small) await snap('picked-' + width)
    await clock.fill('00:09.100')
    if (width === 690) await snap('timing-' + width)
    const detail = await measure()
    assert.deepEqual(detail.clipped, [], 'editor at ' + width)
    assert.ok(detail.inside)
    if (await sync.locator('.sync-review[data-compact]').count()) {
      await sync.getByRole('button', {name: 'Back to untimed lines'}).click()
      assert.equal(await search.inputValue(), '第二处')
      assert.equal(await list.locator('[aria-selected=true] strong').innerText(), '第二处缺少时间')
    }
    await search.fill('')
    console.log('PASS review layout', width, height, scale, JSON.stringify(detail))
  }
  await winSize(1200, 780, 1)
  await set({ language: 'zh', theme: 'default', reduce: false })
  await search.fill('缺少')
  assert.equal(await list.getByRole('option').count(), 2)
  assert.equal(await focusLine.locator('mark').innerText(), '缺少')
  await sync.getByRole('button', { name: '下一处', exact: true }).click()
  assert.equal(await focusLine.innerText(), '第二处缺少时间')
  assert.ok(await search.evaluate(input => input === document.activeElement))
  await sync.getByRole('button', { name: '上一处', exact: true }).click()
  assert.equal(await focusLine.innerText(), '第一处缺少时间')
  assert.ok(await search.evaluate(input => input === document.activeElement))
  await search.press('ArrowDown')
  assert.equal(await focusLine.innerText(), '第二处缺少时间')
  await search.press('F3')
  assert.equal(await focusLine.innerText(), '第一处缺少时间')
  await search.fill('无匹配')
  await sync.locator('.sync-empty').waitFor()
  await search.press('Escape')
  assert.equal(await sync.locator('mark').count(), 0)
  await sync.getByRole('button', { name: '下一处' }).click()
  assert.equal(await focusLine.innerText(), '第一处缺少时间')
  assert.equal((await state()).time, 28)
  await sync.locator('.sync-anchor').first().click()
  await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 5) < 0.2)
  await send({ type: 'seek', session, time: 28 })
  await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 28) < 0.2)
  await search.fill('等灯')
  await sync.getByRole('button', { name: '全文阅读' }).click()
  await sync.locator('.lyric-scroll').waitFor()
  assert.equal(await sync.locator('[data-sync-match]').innerText(), '等灯亮起')
  assert.ok(await sync.locator('[data-sync-match]').evaluate(el => {
    const box = el.getBoundingClientRect()
    const parent = el.closest('.lyric-scroll').getBoundingClientRect()
    return box.top >= parent.top && box.bottom <= parent.bottom
  }))
  assert.equal((await state()).time, 28)
  await sync.getByRole('button', { name: /未同步 ·/ }).click()
  assert.equal(await focusLine.innerText(), '等灯亮起')
  await clock.fill('00:31')
  assert.equal(await apply.isDisabled(), true)
  await sync.getByRole('button', { name: '取当前时间' }).click()
  assert.equal(await clock.inputValue(), '00:26.000')
  await snap('sync-edit')
  await apply.click()
  await w.waitForFunction(() => window.stageText?.includes('等灯亮起'))
  assert.equal(await source(), mixed)
  assert.equal((await state()).session, session)
  const stale = { type: 'placeLyric', session, revision, index: 1, ms: 9000 }
  assert.equal(await send(stale), '')
  assert.equal(await send({ ...stale, session: session + 1, revision: (await state()).lyricRevision }), '')
  await sync.getByText('匹配的歌词已补时').waitFor()
  await sync.getByRole('button', { name: '显示全部未同步行' }).click()
  assert.equal(await list.getByRole('option').count(), 6)
  await list.getByRole('option').last().click()
  assert.equal(await focusLine.innerText(), '最后一句')
  assert.equal(await sync.locator('.sync-anchor').count(), 1)
  await w.keyboard.press('Escape')
  await sync.waitFor({ state: 'detached' })
  await sameStage()
  assert.equal(await status.evaluate(el => document.activeElement === el), true)
  console.log('PASS mixed lyric search, anchors, correction, stale revisions and source preservation')

  // 数千个重复条目不应生成同量控件，也不能在用户选末项时按文字误选首项。
  const long = ['[00:03]云影', ...Array(1500).fill('相同行'), '[00:31]街角'].join('\n')
  writeFileSync(mixedFile, long)
  await send({ type: 'openLyrics' })
  await w.waitForFunction(async () => (await window.light.initial()).lines.some(l => l.after?.length === 1500))
  await status.press('Enter')
  await list.waitFor()
  assert.ok(await list.getByRole('option').count() <= 20)
  await list.press('End')
  await list.locator('[aria-selected=true][aria-posinset="1500"]').waitFor()
  await search.fill('#1501')
  await clock.fill('[00:27.500]')
  await apply.click()
  await sync.getByText('匹配的歌词已补时').waitFor()
  assert.equal((await state()).lines.find(l => l.time === 3).after.length, 1499)
  assert.equal((await state()).lines.find(l => l.time === 27.5).text, '相同行')
  assert.equal(await source(), long)
  const finalGap = '[00:03]云影\n待校时\n[00:31]街角'
  writeFileSync(mixedFile, finalGap)
  await sync.getByRole('button', { name: '打开歌词文件' }).click()
  await w.waitForFunction(async () => (await window.light.initial()).lines.some(l => l.after?.[0] === '待校时'))
  assert.equal(await search.inputValue(), '')
  assert.equal(await focusLine.innerText(), '待校时')
  await clock.fill('00:26.000')
  await apply.click()
  await sync.waitFor({ state: 'detached' })
  await w.waitForFunction(() => window.stageText?.includes('待校时'))
  assert.equal(await status.count(), 0)
  assert.equal((await state()).time, 28)
  assert.equal(await source(), finalGap)
  await sameStage()
  console.log('PASS bounded long list, last duplicate, file replacement and final correction')

  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, file)
  const plain = '<tt><body><p>静读第一行</p><p>静读第二行</p>' +
    Array.from({ length: 78 }, (_, i) => '<p>静读第' + (i + 3) + '行</p>').join('') + '</body></tt>'
  writeFileSync(file, plain)
  await send({ type: 'openLyrics' })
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
  // 用实际滚动区检查静读位置，不能用未同步提示条的坐标代替。
  const reading = w.locator('.lyric-scroll')
  await reading.press('PageDown')
  await w.waitForFunction(() => {
    const list = document.querySelector('.lyric-scroll')
    return Math.abs(list.scrollTop - list.clientHeight * 0.8) <= 1
  })
  const top = await reading.evaluate(el => el.scrollTop)
  await set({ reduce: true })
  await w.waitForFunction(async () => (await window.light.initial()).prefs.reduce)
  await reading.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  assert.ok(Math.abs(await reading.evaluate(el => el.scrollTop) - top) <= 1)
  await reading.press('Home')
  await w.waitForFunction(() => document.querySelector('.lyric-scroll').scrollTop === 0)
  await set({ reduce: false })
  console.log('PASS untimed reading retains scroll on settings change and Home returns to the first line')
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
