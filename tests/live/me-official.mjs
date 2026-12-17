// Opt-in live test. Uses LightMusic's main playback bar and briefly outputs audio.
import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const url = 'https://www.missevan.com/sound/player?id=5883161'
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-me-')),
  LIGHTMUSIC_TEST_WINDOWS: 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.')] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(20000)
  await w.waitForSelector('main')
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('programSearch')
  const input = w.getByLabel('搜索节目', { exact: true })
  await input.fill(url)
  await input.press('Enter')
  const row = w.locator('.resource-song').filter({ hasText: '三年三天' }).first()
  const inspect = () =>
    app.evaluate(({ BrowserWindow, webContents }, url) => {
      const wc = webContents.getAllWebContents().find((wc) => wc.getURL() === url)
      const prefs = wc?.getLastWebPreferences()
      return {
        windows: BrowserWindow.getAllWindows().length,
        provider: !!wc,
        secure: prefs?.sandbox && prefs?.contextIsolation && !prefs.nodeIntegration,
        audible: wc?.isCurrentlyAudible(),
        muted: wc?.isAudioMuted()
      }
    }, url)
  const before = await inspect()
  const state = () =>
    w.evaluate(async () => {
      const s = await window.light.initial()
      return {
        session: s.session,
        playing: s.playing,
        status: s.mePlayback,
        error: s.error,
        time: s.time,
        duration: s.duration,
        bar: Number(document.querySelector('#audio-system').dataset.clock)
      }
    })
  const send = (command) => w.evaluate((c) => window.light.send(c), command)
  await send({ type: 'settings', patch: { volume: 0.25, skipFailed: false, mode: 100 } })
  const responses = new Set()
  app.context().on('response', (response) => {
    const { protocol, hostname, pathname } = new URL(response.url())
    if (protocol !== 'https:') return
    if (hostname === 'bvc-drm.bilivideo.com' && pathname.endsWith('/bilidrm'))
      responses.add('BiliDRM ' + response.status())
    if (pathname.endsWith('.m4s') || pathname.endsWith('.m3u8'))
      responses.add(pathname.slice(pathname.lastIndexOf('.')) + ' ' + response.status())
  })
  const bar = w.locator('footer.playback-bar')
  const toggle = bar.locator('button.play')
  const until = async (condition, timeout = 6000) => {
    const start = Date.now()
    do {
      await w.waitForTimeout(200)
      const current = await state()
      const audio = await inspect()
      assert.equal(audio.windows, before.windows)
      if (current.error) assert.fail(current.error)
      if (await condition(current, audio)) return current
    } while (Date.now() - start < timeout)
    assert.fail(JSON.stringify([await state(), await inspect()]))
  }
  await row.getByRole('button', { name: 'Play', exact: true }).click()
  const started = await until((s, m) => m.audible && m.secure && s.status === 'ready' && s.bar > 2.5, 35000)
  assert.ok(started.duration >= 191 && started.duration < 194)
  await bar.locator('.me-playback').waitFor()
  await toggle.click()
  await until((s, m) => !s.playing && m.muted)
  await w.waitForTimeout(500)
  const paused = await state()
  await w.waitForTimeout(1100)
  assert.ok(Math.abs((await state()).bar - paused.bar) < 0.1)
  const rail = bar.getByRole('slider', { name: 'Progress' })
  const point = await rail.evaluate((el) => {
    const knob = parseFloat(getComputedStyle(el).getPropertyValue('--knob'))
    return { x: knob / 2 + ((el.clientWidth - knob) * 42) / Number(el.max), y: el.clientHeight / 2 }
  })
  await rail.click({ position: point })
  await until((s) => !s.playing && Math.abs(s.bar - 42) < 1)
  await send({ type: 'settings', patch: { speed: 1.5 } })
  await toggle.click()
  const resumed = await until((s, m) => m.audible && s.playing && s.bar > 44)
  assert.equal(resumed.session, started.session)
  if (process.argv.includes('--screenshot'))
    await w.screenshot({ path: '.scratch/runs/screenshots/me-main.png' })
  await send({ type: 'settings', patch: { mute: true } })
  await until((s, m) => s.playing && m.muted && s.bar > resumed.bar)
  await send({ type: 'seek', time: started.duration - 4, session: resumed.session })
  const tail = await until((s, m) => s.playing && m.muted && s.bar > started.duration - 3, 15000)
  const ended = await until((s, m) => !s.playing && !m.provider && !s.status, 18000)
  console.log('End of programme', { tail: tail.bar, position: ended.time, bar: ended.bar })
  assert.ok(ended.time === 0 && ended.bar < 0.1)
  await toggle.click()
  const replay = await until((s, m) => s.playing && m.muted && s.status === 'ready' && s.bar > 0.5, 25000)
  assert.ok(replay.bar < 6 && replay.session !== started.session)
  await send({ type: 'stop' })
  await until((s, m) => !s.playing && !m.provider && !s.status)
  console.log('PASS 三年三天 in main bar · audible, pause, seek, resume, mute and stop, no new window', {
    start: started.bar,
    paused: paused.bar,
    resumed: resumed.bar,
    responses: [...responses]
  })
} finally {
  await app.close()
  rmSync(env.LIGHTMUSIC_PROFILE, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 })
}
