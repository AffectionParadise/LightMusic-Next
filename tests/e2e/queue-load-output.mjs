// Same 100k catalogue as queue-load. Keep the large drawer visible while the
// audio clock advances. Spectral checks use output-transitions.mjs separately.
import { _electron as electron } from 'playwright'
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve, basename } from 'node:path'
import assert from 'node:assert/strict'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'

const folder = resolve(process.argv[2] || '')
assert.match(basename(folder), /^queue-fixture-[a-zA-Z0-9]+$/)
const output = process.argv[3] || 'browser'
assert.ok(['browser', 'shared', 'exclusive'].includes(output))
const dir = mkdtempSync(join(folder, 'transitions-'))
copyFileSync(join(folder, 'seed.json'), join(dir, 'library.json'))
writeFileSync(join(dir, 'media-directory.json'), JSON.stringify(folder))
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: dir,
  LIGHTMUSIC_TEST_WINDOWS: 'hidden',
  LIGHTMUSIC_TEST_OUTPUT: '1'
}
delete env.ELECTRON_RUN_AS_NODE
const release = await reserveAudioOutput()
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(20000)
  const errors = []
  w.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(({ ipcMain }) => {
    globalThis.blocks = 0
    ipcMain.prependListener('pcm', (_e, _token, _rate, bytes) => {
      if (bytes.some((b) => b)) globalThis.blocks++
      bytes.fill(0)
    })
  })
  await w.locator('.queue-trigger:visible').first().click()
  await w.locator('.queue-panel .queue-entry').first().waitFor()
  await w.evaluate(() => {
    const log = (window.playLog = { starts: [], loads: [] })
    const play = HTMLMediaElement.prototype.play
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      ...src,
      set(url) {
        const row = { src: String(url), ready: false }
        log.loads.push(row)
        this.addEventListener('canplay', () => (row.ready = true), { once: true })
        return src.set.call(this, url)
      }
    })
    HTMLMediaElement.prototype.play = function (...args) {
      if (log.current !== this) {
        log.starts.push({
          src: this.src,
          at: performance.now(),
          remaining: log.current && log.current.duration - log.current.currentTime
        })
        log.current = this
      }
      return play.apply(this, args)
    }
    window.light.onQueueUpdate((s) => {
      log.state = {
        key: s.current,
        next: s.next,
        session: s.session,
        from: s.transitionFrom,
        output: s.outputInfo,
        fallback: s.outputFallback,
        error: s.error,
        pcm: s.pcmSession ?? s.session,
        transition: s.prefs.transition,
        playing: s.playing,
        mode: s.prefs.mode
      }
    })
  })
  const send = async (cmd) => {
    const message = await w.evaluate((c) => window.light.send(c), cmd)
    if (message) throw Error(message)
  }
  const current = () => w.evaluate(() => window.playLog.state)
  const playing = async (index) => {
    const key = 'q' + String(index).padStart(6, '0')
    await w.waitForFunction((key) => {
      const { state: s, current: el } = window.playLog
      return (
        s?.error ||
        s?.fallback ||
        (s?.playing &&
          s.key === key &&
          el &&
          !el.paused &&
          el.currentTime > 0.25 &&
          document.querySelector('.qb-now strong')?.textContent.includes(key.slice(1)))
      )
    }, key)
    const s = await current()
    assert.ok(!s.fallback && !s.error, JSON.stringify(s))
    if (output !== 'browser') assert.match(s.output, /WASAPI/)
    return s
  }
  await send({
    type: 'settings',
    patch: { output, preload: true, mode: 102, transition: 'normal', crossfadeSeconds: 1 }
  })
  await send({ type: 'toggle' })
  let index = 1
  await playing(index)
  for (const transition of ['normal', 'gapless', 'crossfade']) {
    await send({ type: 'settings', patch: { transition } })
    for (let turn = 0; turn < 2; turn++) {
      const before = await playing(index)
      assert.equal(before.transition, transition)
      await w.waitForFunction(
        (id) => window.playLog.loads.some((item) => item.ready && item.src.includes(id)),
        before.next
      )
      await send({ type: 'seek', session: before.session, time: 6.25 })
      const after = await playing(++index)
      const start = await w.evaluate(() => window.playLog.starts.at(-1))
      assert.ok(start.src.includes(before.next), 'unexpected song')
      assert.equal(after.from, before.session)
      assert.equal(after.pcm, before.pcm)
      assert.equal(after.output, before.output)
      if (transition === 'crossfade')
        assert.ok(start.remaining > 0.65 && start.remaining <= 1.1, JSON.stringify(start))
      else assert.ok(start.remaining <= 0.08)
      console.log('PASS', output, transition, after.key, 'remaining ms', Math.round(start.remaining * 1000))
      if (transition === 'crossfade') await w.waitForTimeout(950)
    }
  }
  if (output !== 'browser') assert.ok((await app.evaluate(() => globalThis.blocks)) > 50)
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  release()
}
