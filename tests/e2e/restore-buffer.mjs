// 首次请求早于 firstWindow()。加载原主进程包之前先装入样本，不访问用户资料或网络。
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

function fixture(duration) {
  const wav = Buffer.alloc(44 + duration * 16000)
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
        data: { rid, duration, url: 'https://cdn.kuwo.cn/' + rid + '.wav' }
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
    if (duration > 24 && to > 1023) {
      // 只交付每次请求的前 16 秒，让反向定位真的需要新的 Range。
      if (from > 0 || u.pathname === '/721.wav') await globalThis.hold
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(wav.subarray(from, Math.min(from + 256000, to + 1)))
          if (to < from + 256000) controller.close()
        }
      })
      return new Response(stream, { status: match ? 206 : 200, headers })
    }
    return new Response(wav.subarray(from, to + 1), { status: match ? 206 : 200, headers })
  }
}

async function checkSeeks(app, w, session) {
  const bar = w.locator('footer .seek-rail')
  const input = bar.locator('input')
  const segments = bar.locator('.seek-buffer > i')
  const hold = () => app.evaluate(() => {
    globalThis.hold = new Promise((done) => { globalThis.resumeRange = done })
  })
  const release = () => app.evaluate(() => globalThis.resumeRange())
  await segments.first().waitFor()
  await hold()
  for (const time of [432, 72, 378, 156]) {
    await w.evaluate((cmd) => window.light.send(cmd), { type: 'seek', session, time })
    await w.waitForTimeout(60)
  }
  // 即使定位耗时超过拖动预览期，也不能显示首次跳转的位置。
  await w.waitForTimeout(1200)
  assert.equal(Number(await input.inputValue()), 156)
  assert.equal(await segments.count(), 1)
  const requests = await app.evaluate(() => globalThis.reads)
  const requested = (seconds) => requests.some(([, from]) => {
    const offset = 44 + seconds * 16000 - from
    return offset >= 0 && offset < 256000
  })
  assert.ok(requested(432) && requested(156), JSON.stringify(requests))
  assert.ok(!requested(72) && !requested(378), JSON.stringify(requests))
  await release()
  await w.waitForFunction(() => [...document.querySelectorAll('footer .seek-buffer > i')].some((el) => {
    const left = parseFloat(el.style.left)
    return left <= 26 && left + parseFloat(el.style.width) > 26
  }))
  assert.equal(Number(await input.inputValue()), 156)
  assert.ok(!(await w.evaluate(() => window.light.initial())).playing)
  await hold()
  await w.evaluate(() => window.light.send({ type: 'play', ids: ['KW-720', 'KW-721'], index: 1 }))
  await segments.first().waitFor({ state: 'detached' })
  await release()
  await segments.first().waitFor()
  assert.equal(await segments.count(), 1)
  assert.equal(await segments.first().evaluate((el) => parseFloat(el.style.left)), 0)
}

for (const mode of ['resume', 'retry', 'automatic', 'live', 'video', 'seek']) {
  const duration = mode === 'seek' ? 600 : 24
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
    duration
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
      ')(' + duration + ')\n'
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
      if (mode === 'seek') {
        await checkSeeks(app, w, session)
        console.log('PASS pending seeks and buffer reset on track change')
        continue
      }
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
