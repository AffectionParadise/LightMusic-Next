import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempSync(join(tmpdir(), 'lm-playback-settings-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  const ids = ['d'.repeat(64), 'e'.repeat(64)]
  const data = {}
  for (const id of ids) {
    const filename = id + '.wav'
    const path = join(profile, filename)
    writeFileSync(path, guideWave(60))
    data[id] = { id, path, filename, format: 'WAV', duration: 60, title: id[0], qualityChecked: true }
  }
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({
      version: 1,
      data,
      lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
      queue: ids.map((id, i) => ({ id, key: 'song' + i })),
      current: 'song0',
      prefs: {
        mode: 102,
        autoCheckUpdates: false,
        autoResume: false,
        hotSearch: false,
        onlineLyrics: false,
        followSystemMotion: false,
        mixNeuralAuto: false,
        output: 'browser'
      }
    })
  )
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(9000)
  await page.waitForSelector('main')
  const send = (command) => page.evaluate((c) => window.light.send(c), command)
  const set = (patch) => send({ type: 'settings', patch })
  const resize = (width) =>
    app.evaluate(({ BrowserWindow }, width) => {
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith('#main'))
        .setContentSize(width, 550)
    }, width)
  const panel = page.locator('.pref-page[data-page=playback]')
  const input = (key) => panel.locator('[data-pref="' + key + '"] input[type=checkbox]')
  const result = panel.locator('.automix-preview').getByText(/候选/)

  // 逐帧采样，含废弃方案到收到替代方案之间。只查最终坐标会漏掉一次完整上下跳动。
  async function toggle(key, { playing = false, keyboard = false, repeat = false } = {}) {
    const control = input(key)
    await control.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const gap = await control.evaluate((el) => {
      const help = el.closest('.setting-line').querySelector('.setting-info').getBoundingClientRect()
      return el.getBoundingClientRect().left - help.right
    })
    assert.ok(gap >= 4 && gap <= 12, key + ' switch gap ' + gap)
    if (keyboard) await control.focus()
    const before = await control.isChecked()
    const box = await control.boundingBox()
    const measure = await control.evaluateHandle((el) => {
      const pane = el.closest('.pref-page')
      const top = el.getBoundingClientRect().top
      const scroll = pane.scrollTop
      let move = 0,
        drift = 0,
        frame
      const sample = () => {
        move = Math.max(move, Math.abs(el.getBoundingClientRect().top - top))
        drift = Math.max(drift, Math.abs(pane.scrollTop - scroll))
        frame = requestAnimationFrame(sample)
      }
      sample()
      return () => {
        cancelAnimationFrame(frame)
        return { move, drift, connected: el.isConnected }
      }
    })
    const click = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    if (keyboard) await page.keyboard.press('Space')
    else await click()
    const changed = before ? ':not(:checked)' : ':checked'
    await panel.locator('[data-pref="' + key + '"] input' + changed).waitFor()
    if (repeat) await click()
    await page.waitForTimeout(350)
    if (playing) await result.waitFor()
    const { move, drift, connected } = await measure.evaluate((stop) => stop())
    await measure.dispose()
    assert.ok(connected, key + ' was remounted')
    assert.equal(await control.isChecked(), repeat ? before : !before, key)
    assert.ok(move < 1 && drift < 1, key + ' moved ' + move + 'px, scrolled ' + drift + 'px')
  }

  await resize(760)
  await set({ language: 'zh', transition: 'crossfade', adaptiveMix: false, reduce: false })
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  await page.locator('.pref-grid nav [data-page=playback]').click()
  await input('adaptiveMix').waitFor()
  await page.waitForTimeout(350)
  await toggle('adaptiveMix')
  await resize(930)
  await set({ language: 'en', reduce: true })
  await panel.getByText('Adapt overlap to tempo', { exact: true }).waitFor()
  await toggle('adaptiveMix', { keyboard: true })
  await resize(760)
  await set({ language: 'zh', transition: 'automix', reduce: false, mixGpu: false })
  await input('mixBeatModel').waitFor()
  await page.waitForTimeout(350)
  for (const key of ['mixBeatModel', 'mixKeyModel', 'mixVocalModel']) {
    await toggle(key)
    await panel.locator('[data-pref=mixThreads]').waitFor()
    await toggle(key)
    await panel.locator('[data-pref=mixThreads]').waitFor({ state: 'detached' })
  }
  await toggle('mixStems', { repeat: true })
  await send({ type: 'play', ids })
  const preview = panel.locator('.automix-preview')
  await preview.locator('[aria-busy=true]').waitFor()
  const pending = await preview.boundingBox()
  await result.waitFor()
  const ready = await preview.boundingBox()
  assert.ok(Math.abs(pending.height - ready.height) < 1, 'First analysis shifted the settings')
  for (const key of ['mixVocals', 'mixStretch', 'mixGpu', 'mixBeatModel']) {
    await toggle(key, { playing: true })
    await toggle(key, { playing: true })
  }
  assert.deepEqual(errors, [])
  console.log('Playback switches stayed in place during disclosure, wrapping and live reanalysis')
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true })
}
