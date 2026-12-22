// Opt-in after npm run build. Only the blocked originals are synthetic.
// Search, media probes, playback and seeking all use the normal network stack.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const sources = ['NC', 'KG', 'QQ', 'KW', 'MG', 'QI', 'QS', 'HF', 'GG', 'FS', 'BI', 'LZ', 'FA', 'XM', 'ME']
const selected = process.argv.slice(2).filter((key) => key !== '--native')
for (const key of selected) assert.ok(sources.includes(key))
const songs = (selected.length ? selected : sources).map((source) => ({
  id: source + '-blocked',
  source,
  format: source,
  title: '大个女',
  artist: '陈奕迅',
  album: 'U 87',
  duration: 236,
  remote: { id: '123', isTrial: 1 }
}))
const home = mkdtempSync(join(tmpdir(), 'lm-playback-match-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: home, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  writeFileSync(join(home, 'library.json'), JSON.stringify({
    version: 1,
    data: Object.fromEntries(songs.map((t) => [t.id, t])),
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: songs.map((t) => t.id) },
      { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] }
    ],
    prefs: {
      autoResume: false, autoUpgrade: false, skipFailed: false, preload: false,
      hotSearch: false, onlineLyrics: false, diskCache: false, memoryReplay: false, fadeStop: false,
      connectionRetries: 0, javaResolvers: !process.argv.includes('--native'), playQuality: 999000
    }
  }))
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(async () => {
    const s = await window.light.initial()
    const { peak, clock } = document.querySelector('#audio-system').dataset
    return {
      id: s.queue.find((q) => q.key === s.current)?.id,
      session: s.session,
      enabled: s.prefs.autoSwitch,
      failed: !!s.error && !s.playing,
      started: s.startedSession === s.session && s.playing,
      source: s.actualSource,
      duration: s.duration,
      clock: Number(clock),
      peak: Number(peak)
    }
  })
  async function check(t, enabled, seek = 0) {
    let previous = seek
    const limit = Date.now() + 30000
    while (Date.now() < limit) {
      await w.waitForTimeout(200)
      const s = await read()
      assert.equal(s.id, t.id)
      assert.equal(s.enabled, enabled)
      if (!enabled) {
        assert.ok(!s.started && !s.source)
        if (s.failed) return
      } else {
        assert.ok(!s.failed, 'no playable match')
        if (!s.started || !s.source || s.clock <= previous || !s.peak) continue
        assert.notEqual(s.source, t.source)
        assert.ok(Math.abs(s.duration - t.duration) <= 3)
        if (previous > seek) return s
        previous = s.clock
      }
    }
    assert.fail('playback timed out')
  }
  for (const t of songs) {
    try {
      for (const autoSwitch of [false, true]) {
        await send({ type: 'settings', patch: { autoSwitch } })
        await send({ type: 'play', ids: [t.id] })
        const start = await check(t, autoSwitch)
        if (autoSwitch) {
          await send({ type: 'seek', session: start.session, time: 210 })
          const tail = await check(t, true, 210)
          assert.equal(tail.session, start.session)
          assert.equal(tail.source, start.source)
          console.log(t.source, '→', tail.source, 'duration', tail.duration, 'clock', tail.clock, 'peak', tail.peak)
        }
        await send({ type: 'stop' })
      }
    } catch (e) {
      const reason = ['no playable match', 'playback timed out'].includes(e.message) ? e.message : e.code
      console.error(t.source, e.name, reason || 'unavailable')
      process.exitCode = 1
      await send({ type: 'stop' })
    }
  }
} finally {
  await app?.close()
  if (dirname(home) === resolve(tmpdir()) && basename(home).startsWith('lm-playback-match-'))
    rmSync(home, { recursive: true, force: true, maxRetries: 3 })
}
