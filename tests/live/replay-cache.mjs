// Run after npm run build. Reads public streams without retaining media or URLs.
import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), 'lm-replay-check-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
let verified = 0
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const page = await app.firstWindow()
  await page.waitForSelector('main')
  const send = (c) => page.evaluate((c) => window.light.send(c), c)
  const patch = (patch) => send({ type: 'settings', patch })
  const stats = async () => JSON.parse(await send({ type: 'streamMetrics' }))
  await patch({
    onlineLyrics: false, hotSearch: false, autoUpgrade: false, autoSwitch: false,
    preferLossless: false, playQuality: 320000, preload: false, skipFailed: false,
    connectionRetries: 0, fadeStop: false
  })
  assert.equal(await page.evaluate(async () => (await window.light.initial()).prefs.memoryReplay), true)
  // Count media responses, not resolver calls or artwork requests.
  await app.evaluate(() => {
    const original = globalThis.fetch
    globalThis.audioBodies = 0
    globalThis.fetch = async (...args) => {
      const r = await original(...args)
      if (r.ok && /^(audio\/|application\/octet-stream)/i.test(r.headers.get('content-type') || ''))
        globalThis.audioBodies++
      return r
    }
  })
  const count = () => app.evaluate(() => globalThis.audioBodies)
  for (const item of process.argv.length > 2 ? process.argv.slice(2) : ['KW', 'NC', 'KG', 'QS=晚风=鹿晗']) {
    const [source, term = '大个女', artist = '陈奕迅'] = item.split('=')
    const t = await page.evaluate(async ({ source, term, artist }) => {
      const tracks = await window.light.search(term, source, 1)
      return tracks.find(t => t.source === source && !t.video && t.artist.includes(artist))
    }, { source, term, artist }).catch(() => null)
    if (!t) {
      console.log(source, 'no matching search result')
      continue
    }
    const pull = (range) => page.evaluate(async ({ id, range }) => {
      const r = await fetch('light://media/' + id, {
        cache: 'no-store', signal: AbortSignal.timeout(45000),
        headers: { Range: range }
      })
      if (!r.ok) return { status: r.status }
      const b = new Uint8Array(await r.arrayBuffer())
      return { status: r.status, bytes: b.length, sample: Array.from(b.subarray(0, 128)) }
    }, { id: t.id, range }).catch(() => ({}))
    const start = await count()
    const first = await pull('bytes=0-')
    if (!first.bytes) {
      console.log(source, 'no complete playable response', first.status || '-')
      continue
    }
    const ready = await stats()
    const n = await count()
    const second = await pull('bytes=0-127')
    const next = await stats()
    const cached = next.hits > ready.hits
    console.log(source, t.title, first.bytes, 'audio requests', n - start, 'range hit', cached)
    if (!cached) continue
    assert.deepEqual(second.sample, first.sample)
    assert.equal(second.bytes, 128)
    assert.equal(await count(), n)
    for (let i = 0; i < 2; i++) {
      await send({ type: 'play', ids: [t.id] })
      await page.waitForFunction(async () => {
        const s = await window.light.initial()
        return s.playing && +document.querySelector('#audio-system').dataset.clock > 0.35
      }, undefined, { timeout: 15000 })
      await send({ type: 'stop' })
      await page.waitForFunction(async () => !(await window.light.initial()).playing)
      assert.equal(await count(), n)
    }
    assert((await stats()).hits >= next.hits + 2)
    console.log(source, 'two decoded replays without new audio requests')
    if (!verified) {
      await patch({ playQuality: 128000 })
      const hits = (await stats()).hits
      await pull('bytes=0-127')
      assert.equal((await stats()).hits, hits)
      await patch({ playQuality: 320000 })
      assert.equal((await pull('bytes=0-127')).bytes, 128)
      assert((await stats()).hits > hits)
      console.log('quality keys remain separate')
    }
    verified++
  }
  assert(verified, 'No cached samples to verify')
} finally {
  await app?.close()
  if (dirname(profile) === resolve(tmpdir()) && /^lm-replay-check-[\w-]+$/.test(basename(profile)))
    rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
