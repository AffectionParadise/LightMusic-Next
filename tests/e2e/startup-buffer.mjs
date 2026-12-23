import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-stream-')),
  LIGHTMUSIC_TEST_WINDOWS: 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  await app.evaluate(() => {
    globalThis.slowRequests = 0
    globalThis.fetch = async (input, options) => {
      const u = new URL(input.url || input)
      if (u.hostname !== 'www.chatcyf.com') return new Response(null, { status: 404 })
      if (u.pathname === '/radio/')
        return new Response(
          '<audio src="https://www.chatcyf.com/slow.mp3"></audio><audio src="https://www.chatcyf.com/stuck.mp3"></audio><audio src="https://www.chatcyf.com/trickle.mp3"></audio><audio src="https://www.chatcyf.com/intro.mp3"></audio>'
        )
      // Valid silent MP3 frames after a padded ID3v2 tag. Slow response takes
      // longer than one idle interval, but each individual chunk arrives on time.
      const frame = Buffer.alloc(417)
      frame.set([255, 251, 144, 100])
      if (u.pathname === '/intro.mp3') {
        const body = Buffer.concat(Array(95).fill(frame))
        return new Response(body, {
          headers: { 'content-type': 'audio/mpeg', 'content-length': String(body.length) }
        })
      }
      const padding = Buffer.alloc(u.pathname === '/trickle.mp3' ? 2097152 : 262144)
      const n = padding.length
      const tag = Buffer.from([73, 68, 51, 4, 0, 0, n >> 21, (n >> 14) & 127, (n >> 7) & 127, n & 127])
      const bytes = Buffer.concat([tag, padding, ...Array(300).fill(frame)])
      const start = Number(new Headers(options?.headers).get('range')?.match(/bytes=(\d+)/)?.[1] || 0)
      const end = Number(
        new Headers(options?.headers).get('range')?.match(/bytes=\d+-(\d+)/)?.[1] || bytes.length - 1
      )
      if (end < bytes.length - 1)
        return new Response(bytes.subarray(start, end + 1), {
          status: 206,
          headers: {
            'content-type': 'audio/mpeg',
            'accept-ranges': 'bytes',
            'content-length': String(end - start + 1),
            'content-range': 'bytes ' + start + '-' + end + '/' + bytes.length
          }
        })
      if (u.pathname === '/slow.mp3' && !start) globalThis.slowRequests++
      let cursor = start
      const stream = new ReadableStream({
        async pull(controller) {
          if (cursor > start)
            await new Promise((resolve) => setTimeout(resolve, u.pathname === '/stuck.mp3' ? 8000 : 550))
          controller.enqueue(bytes.subarray(cursor, cursor + 32768))
          cursor += 32768
          if (cursor >= bytes.length) controller.close()
        }
      })
      return new Response(stream, {
        status: 206,
        headers: {
          'content-type': 'audio/mpeg',
          'accept-ranges': 'bytes',
          'content-length': String(bytes.length - start),
          'content-range': 'bytes ' + start + '-' + (bytes.length - 1) + '/' + bytes.length
        }
      })
    }
  })
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await send({
    type: 'settings',
    patch: {
      mediaTimeout: 3,
      connectionRetries: 0,
      skipFailed: false,
      autoSwitch: false,
      autoUpgrade: false,
      // This test measures network reuse across the handoff. Replaying the
      // completed first sample from memory would suppress the request entirely.
      memoryReplay: false,
      diskCache: false,
      hotSearch: false,
      preload: false,
      onlineLyrics: false
    }
  })
  const ids = await w.evaluate(async () => (await window.light.search('slow', 'FA', 1)).map((t) => t.id))
  assert.equal(ids.length, 4)
  for (const [i, id] of ids.slice(0, 3).entries()) {
    const start = Date.now()
    await send({ type: 'play', ids: [id], index: 0 })
    let state
    do {
      await w.waitForTimeout(100)
      state = await w.evaluate(async () => {
        const s = await window.light.initial()
        return {
          playing: s.playing,
          error: s.error,
          clock: +document.querySelector('#audio-system').dataset.clock
        }
      })
    } while (!state.error && !(i === 0 && state.clock > 0.2) && Date.now() - start < 15500)
    const elapsed = Date.now() - start
    console.log(['slow', 'stuck', 'trickle'][i], elapsed, state)
    if (!i) assert.ok(state.playing && !state.error && state.clock > 0.2 && elapsed > 3000)
    else {
      assert.ok(state.error && !state.playing)
      assert.ok(i === 1 ? elapsed >= 2850 && elapsed < 5500 : elapsed >= 11500 && elapsed < 14500)
    }
  }
  const calls = () => app.evaluate(() => globalThis.slowRequests)
  const previous = await calls()
  await send({ type: 'settings', patch: { transition: 'gapless', mode: 102, mediaTimeout: 10 } })
  await send({ type: 'play', ids: [ids[3], ids[0]], index: 0 })
  const session = await w.evaluate(async () => (await window.light.initial()).session)
  let next
  const deadline = Date.now() + 16000
  do {
    await w.waitForTimeout(100)
    next = await w.evaluate(() => window.light.initial())
    if (next.error || (next.current === next.queue[1]?.key && next.time > 0.25)) break
  } while (Date.now() < deadline)
  assert.ok(next.time > 0.25 && next.current === next.queue[1]?.key)
  assert.equal(next.error, '')
  assert.equal(next.transitionFrom, session)
  assert.equal(next.playing, true)
  assert.equal((await calls()) - previous, 1)
  console.log('PASS late track reused the active request after the first track ended', next.time)
} finally {
  await app.close()
}
