// 构建后验证真实媒体时钟和渲染进程经主进程返回的交接流程。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-cues-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = Object.fromEntries(ids.map((id, i) => {
  const path = join(profile.path, id + '.wav')
  writeFileSync(path, guideWave(16))
  return [id, { id, path, title: 'Test ' + i, artist: 'Test', format: 'WAV', duration: 16, qualityChecked: true }]
}))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
  queue: ids.map(id => ({ id, key: id })), current: ids[0],
  prefs: {
    autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false, output: 'browser',
    followSystemMotion: false, reduce: false, reduceFeedback: false, mode: 102, persistentBack: true,
    transition: 'crossfade', crossfadeSeconds: 5, adaptiveMix: false, mixCard: true, mixRing: true
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const scale = process.argv.includes('--200') ? 2 : 1
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.locator('main > header').waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main')).setSize(1200, 780)
  })
  const send = c => w.evaluate(c => window.light.send(c), c)
  const set = patch => send({ type: 'settings', patch })
  const state = () => w.evaluate(() => window.light.initial())
  const snap = async name => {
    if (process.env.LIGHTMUSIC_SHOTS)
      await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, name + '.png'), scale: 'css' })
  }
  async function until(check) {
    const deadline = Date.now() + 8000
    while (Date.now() < deadline) {
      const s = await state()
      if (check(s)) return s
      await w.waitForTimeout(40)
    }
    const { playing, session, time, transitionFrom } = await state()
    assert.fail(JSON.stringify({ playing, session, time, transitionFrom, errors }))
  }
  const cues = w.locator('.playback-mix-cue')
  const inspect = () => cues.evaluateAll(nodes => nodes.map(el => ({
    shape: el.classList.contains('playback-mix-ring') ? 'ring' : 'card',
    visible: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      el.querySelector('rect').getTotalLength() > 100 && el.getBoundingClientRect().width > 0,
    duration: Math.round(el.getAnimations()[0].effect.getComputedTiming().duration),
    progress: Math.round(el.getAnimations()[0].currentTime)
  })))
  async function start() {
    await send({ type: 'play', ids, index: 0 })
    return until(s => s.playing && s.time > 0.2 && s.time < 3)
  }
  async function fade(time = 10) {
    const { session } = await start()
    await send({ type: 'seek', session, time })
    await until(s => s.transitionFrom === session && s.time > 0.5 && s.time < 3)
    return inspect()
  }
  function pair(nodes) {
    assert.deepEqual(nodes.filter(x => x.visible).map(x => x.shape).sort(), ['card', 'ring'], JSON.stringify(nodes))
    assert.equal(nodes.length, 2)
    assert.equal(nodes[0].progress, nodes[1].progress)
  }

  // 两路解码器就绪后模拟主进程繁忙，保留两路真实播放器。
  await app.evaluate(({ ipcMain }) => {
    function delay(_event, _session, type) {
      if (type !== 'advance') return
      ipcMain.removeListener('report', delay)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200)
    }
    ipcMain.prependListener('report', delay)
  })
  const delayed = await fade()
  pair(delayed)
  assert.ok(delayed[0].duration < 4900 && delayed[0].duration > 4000)
  await send({ type: 'toggle' })
  await cues.first().waitFor({ state: 'detached' })
  console.log('PASS delayed five-second handoff and pause', delayed[0].duration)

  await set({ crossfadeSeconds: 6 })
  await w.evaluate(() => {
    const frames = window.cueFrames = { entering: false, leaving: false }
    function sample() {
      const ring = document.querySelector('.playback-mix-ring')
      if (ring) {
        const alpha = Number(getComputedStyle(ring).opacity)
        const clock = ring.getAnimations()[0]
        if (alpha > 0 && alpha < 1) {
          if (clock.currentTime < 360) frames.entering = true
          if (clock.currentTime > clock.effect.getComputedTiming().duration - 540) frames.leaving = true
        }
      }
      if (!frames.leaving) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  pair(await fade(9))
  await w.locator('.playback-bar .open-cover').click()
  await w.locator('.playpage .album-meta .playback-mix-card').waitFor()
  await w.waitForTimeout(450)
  const player = await inspect()
  pair(player)
  await snap('mix-player')
  await set({ style: 'sonnet', cardMode: 'always', cardInPlayer: true })
  await w.locator('main > iframe.folia').waitFor()
  await w.locator('.song-card .playback-mix-card').waitFor()
  await w.waitForTimeout(300)
  pair(await inspect())
  await snap('mix-folia')
  await w.locator('header .collapse').click()
  await w.locator('.playback-bar .openSong .playback-mix-card').waitFor()
  const back = await inspect()
  pair(back)
  assert.ok(back[0].progress > player[0].progress)
  await cues.first().waitFor({ state: 'detached' })
  assert.equal(await cues.count(), 0)
  assert.deepEqual(await w.evaluate(() => window.cueFrames), { entering: true, leaving: true })
  console.log('PASS dock, sidebar, floating card, dock and natural cleanup')

  // 重叠开始时尚无歌曲卡片，途中打开播放选项应接续原时钟。
  await set({ cardMode: 'off', mixRing: false, foliaAutoHide: false })
  await w.locator('.playback-bar .open-cover').click()
  await w.locator('main > iframe.folia').waitFor()
  assert.deepEqual(await fade(9), [])
  await w.locator('.folia-launch').click()
  await w.locator('.folia-tools .playback-mix-card').waitFor()
  await w.waitForTimeout(300)
  const tools = await inspect()
  assert.deepEqual(tools.map(x => x.shape), ['card'])
  assert.ok(tools[0].visible && tools[0].progress > 500)
  await snap('mix-tools')
  await w.keyboard.press('Escape')
  await w.locator('.folia-tools').waitFor({ state: 'detached' })
  await w.locator('header .collapse').click()
  await w.locator('.playback-bar .openSong').waitFor()
  assert.equal(await cues.count(), 0)
  console.log('PASS card-only late mount in Folia and dismissal across remount')

  await set({ mixCard: false, mixRing: true, crossfadeSeconds: 5 })
  const ring = await fade()
  assert.deepEqual(ring.map(x => x.shape), ['ring'])
  assert.ok(ring[0].visible)
  await send({ type: 'previous' })
  await send({ type: 'next' })
  await send({ type: 'previous' })
  await cues.first().waitFor({ state: 'detached' })
  assert.equal((await state()).transitionFrom, undefined)
  await set({ mixCard: true, reduceFeedback: true })
  assert.deepEqual(await fade(), [])
  await set({ reduceFeedback: false, crossfadeSeconds: 4 })
  assert.deepEqual(await fade(11), [])
  await set({ crossfadeSeconds: 5 })
  assert.deepEqual(await fade(12), [])
  console.log('PASS ring only, rapid skips, reduced motion, short fade and late seek')
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  profile.remove()
}
