// The first request precedes firstWindow(). Install the fixture before loading
// the unmodified main bundle, without touching the user's profile or network.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

function fixture() {
  const wav = Buffer.alloc(44 + 24 * 16000)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  globalThis.reads = []
  globalThis.fetch = async (input, options) => {
    const u = new URL(input.url || input)
    if (u.host === 'mobi.kuwo.cn') {
      const rid = u.searchParams.get('rid')
      return Response.json({
        code: 200,
        data: { rid, duration: 24, url: 'https://cdn.kuwo.cn/' + rid + '.wav' }
      })
    }
    if (u.host !== 'cdn.kuwo.cn') return new Response(null, { status: 404 })
    const match = new Headers(options?.headers).get('range')?.match(/^bytes=(\d+)-(\d*)$/)
    const from = Number(match?.[1] || 0)
    const to = Math.min(wav.length - 1, Number(match?.[2] || wav.length - 1))
    const headers = new Headers({
      'content-type': 'audio/wav',
      'content-length': String(to - from + 1),
      'accept-ranges': 'bytes'
    })
    if (match) headers.set('content-range', 'bytes ' + from + '-' + to + '/' + wav.length)
    if (to > 1023) {
      globalThis.reads.push([u.pathname, from, to])
      if (globalThis.offline) return new Response(null, { status: 503 })
    }
    return new Response(wav.subarray(from, to + 1), { status: match ? 206 : 200, headers })
  }
}

for (const mode of ['resume', 'retry', 'automatic', 'live', 'video']) {
  const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-resume-'))
  const dir = profile.path
  const track = (id) => ({
    id: 'KW-' + id,
    source: 'KW',
    remote: { id },
    format: 'KW',
    title: 'Test ' + id,
    artist: 'Demo',
    album: 'Fixture',
    duration: 24
  })
  const first = track('720')
  if (mode === 'live')
    Object.assign(first, {
      source: 'XM',
      id: 'XM-fm_23',
      format: 'M3U8',
      remote: { id: 'fm_23' },
      resourceId: 'fm_23',
      duration: 0
    })
  if (mode === 'video') Object.assign(first, { video: true, format: 'MV' })
  const queue = [first, track('721')].map((t, i) => ({ id: t.id, key: 'track-' + i }))
  writeFileSync(
    join(dir, 'library.json'),
    JSON.stringify({
      version: 1,
      queue,
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
        { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
      ],
      current: queue[0].key,
      data: { [first.id]: first, 'KW-721': track('721') },
      time: 6.5,
      prefs: {
        savePosition: true,
        autoResume: mode === 'automatic',
        onlineLyrics: false,
        hotSearch: false,
        preload: false,
        autoUpgrade: false,
        javaResolvers: false,
        autoSwitch: false,
        skipFailed: true,
        memoryReplay: false,
        diskCache: false,
        connectionRetries: 0,
        mode: 102
      }
    })
  )
  const entry = join(dir, 'startup.mjs')
  writeFileSync(
    join(dir, 'fixture.mjs'),
    "import { app } from 'electron'\napp.setAppPath(" +
      JSON.stringify(resolve('.')) +
      ')\nglobalThis.offline=' +
      (mode === 'retry') +
      ';\n(' +
      fixture.toString() +
      ')()\n'
  )
  writeFileSync(
    entry,
    "import './fixture.mjs'\nimport " + JSON.stringify(pathToFileURL(resolve('out/main/index.js')).href)
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: [entry, '--mute-audio'], env })
  try {
    const w = await app.firstWindow()
    w.setDefaultTimeout(12000)
    await w.waitForSelector('#audio-system', { state: 'attached' })
    const state = () => w.evaluate(() => window.light.initial())
    const reads = () => app.evaluate(() => globalThis.reads)
    const s = await state()
    assert.equal(s.current, 'track-0')
    if (mode === 'live' || mode === 'video') {
      assert.ok(s.deferred && !s.playing)
      assert.deepEqual(await reads(), [])
      console.log('PASS deferred', mode)
      continue
    }
    const session = s.session
    let before
    if (mode !== 'automatic') {
      assert.ok(!s.deferred && !s.playing)
      if (mode === 'retry') {
        const deadline = Date.now() + 6000
        while (!(await reads()).length && Date.now() < deadline) await w.waitForTimeout(50)
        await w.waitForTimeout(2300)
      } else {
        await w.waitForFunction(() => document.querySelector('#audio-system').dataset.engine === 'media')
        await w.waitForTimeout(500)
      }
      before = await reads()
      assert.ok(before.length > 0)
      const idle = await state()
      assert.equal(idle.current, s.current)
      assert.ok(!idle.error && !idle.playing && idle.startedSession !== session)
      assert.equal(idle.history.length, 0)
      assert.ok(Math.abs(idle.time - 6.5) < 0.05, String(idle.time))
      await app.evaluate(() => {
        globalThis.offline = false
      })
      await w.evaluate(() => window.light.send({ type: 'toggle' }))
    }
    const until = Date.now() + 9000
    let clock = 0
    let playing
    do {
      await w.waitForTimeout(75)
      playing = await state()
      clock = Number(await w.locator('#audio-system').getAttribute('data-clock'))
      if (playing.error || (playing.startedSession === session && clock > 6.8)) break
    } while (Date.now() < until)
    assert.equal(playing.error, '', JSON.stringify({ error: playing.error, requests: await reads() }))
    assert.ok(playing.playing && playing.current === s.current && playing.session === session)
    assert.ok(playing.startedSession === session && clock > 6.8 && clock < 10, String(clock))
    const after = await reads()
    assert.ok(after.length && after.every(([name]) => name === '/720.wav'))
    if (mode === 'resume') assert.deepEqual(after, before)
    if (mode === 'retry') assert.ok(after.length > before.length)
    console.log('PASS', mode, 'reads', before?.length, after.length, 'clock', clock)
  } finally {
    await app.close()
    profile.remove()
  }
}
