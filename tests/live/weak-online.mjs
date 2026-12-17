// Opt-in live run. Throttle only media delivered to this isolated instance.
import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lightmusic-link-')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  await w.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    window.loudBlocks = 0
    window.fadeEvents = []
    const linear = AudioParam.prototype.linearRampToValueAtTime
    AudioParam.prototype.linearRampToValueAtTime = function (value, time) {
      window.fadeEvents.push([value, time])
      return linear.call(this, value, time)
    }
    AudioNode.prototype.connect = function (to, ...args) {
      if (to instanceof AudioDestinationNode && this instanceof GainNode) {
        const probe = this.context.createScriptProcessor(512, 1, 1)
        window.probe = probe
        probe.onaudioprocess = (e) => {
          if (e.inputBuffer.getChannelData(0).some((v) => Math.abs(v) > 0.0001)) window.loudBlocks++
        }
        connect.call(this, probe)
        connect.call(probe, to)
      }
      return connect.call(this, to, ...args)
    }
  })
  await w.reload()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const snapshot = () =>
    w.evaluate(async () => {
      const s = await window.light.initial()
      return {
        session: s.session,
        first: s.current === s.queue[0]?.key,
        playing: s.playing,
        time: s.time,
        duration: s.duration,
        from: s.transitionFrom,
        error: s.error,
        blocks: window.loudBlocks
      }
    })
  await send({
    type: 'settings',
    patch: {
      mode: 102,
      playQuality: 128000,
      javaResolvers: false,
      skipFailed: false,
      autoSwitch: false,
      autoUpgrade: false,
      preload: false,
      hotSearch: false,
      bufferSeconds: 8,
      fadeStop: false,
      diskCache: false
    }
  })
  const hls = process.argv.includes('--hls')
  if (hls)
    await app.evaluate(() => {
      // Use the real Apple Bip Bop AAC presentation with isolated fixture metadata.
      // Only the fixed manifest and its first two fragments reach the public test host.
      const raw = globalThis.fetch
      const base =
        'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_ts/a1/'
      globalThis.fetch = async (input, options) => {
        const u = new URL(input.url || input)
        if (u.host !== 'www.missevan.com') return new Response(null, { status: 404 })
        if (u.pathname === '/sound/getsearch')
          return Response.json({
            success: true,
            info: {
              Datas: [1, 2].map((id) => ({
                id,
                soundstr: 'Bip Bop ' + id,
                username: 'Fixture',
                duration: 12000
              }))
            }
          })
        if (u.pathname === '/sound/getsound') {
          const id = u.searchParams.get('soundid')
          return Response.json({
            success: true,
            info: { sound: { id, soundurl: u.origin + '/' + id + '.m3u8' } }
          })
        }
        if (/^\/[12]\.m3u8$/.test(u.pathname)) {
          const r = await raw(base + 'prog_index.m3u8', { signal: options.signal, redirect: 'error' })
          if (!r.ok) throw Error('test manifest ' + r.status)
          const m = await r.text()
          if (m.includes('#EXT-X-KEY') || !m.trimEnd().endsWith('#EXT-X-ENDLIST'))
            throw Error('unexpected manifest')
          const stop = m.indexOf('fileSequence1.aac')
          if (stop < 0) throw Error('unexpected test media')
          return new Response(m.slice(0, stop + 'fileSequence1.aac'.length) + '\n#EXT-X-ENDLIST')
        }
        if (/^\/fileSequence[01]\.aac$/.test(u.pathname)) {
          return raw(base + u.pathname.slice(1), { signal: options.signal, redirect: 'error' })
        }
        return new Response(null, { status: 404 })
      }
    })
  const ids = await w.evaluate(async (hls) => {
    if (hls) return (await window.light.search('Bip Bop', 'ME', 1)).map((t) => t.id)
    const { items } = await window.light.discover('newAlbum', '', 1, 'LZ')
    for (const album of items.slice(0, 3)) {
      const { songs } = await window.light.discover('albumId', album.id, 1, 'LZ')
      const rows = songs.filter((t) => !t.video && !t.restricted)
      if (rows.length >= 2) return rows.slice(0, 2).map((t) => t.id)
    }
  }, hls)
  assert.equal(ids?.length, 2, 'no public album')
  await app.evaluate((_, hls) => {
    const original = globalThis.fetch
    globalThis.link = { requests: 0, bytes: 0 }
    globalThis.fetch = async (input, options) => {
      const r = await original(input, options)
      if (
        !r.ok ||
        !r.body ||
        !(
          /^(audio|video)\//.test(r.headers.get('content-type') || '') ||
          (r.url && ['media.tinglizhi.com', 'devstreaming-cdn.apple.com'].includes(new URL(r.url).hostname))
        )
      )
        return r
      const reader = r.body.getReader(),
        wait = (ms) => new Promise((done) => setTimeout(done, ms))
      globalThis.link.requests++
      await wait(240)
      let rest
      const body = new ReadableStream({
        async pull(c) {
          if (!rest?.length) {
            const { value, done } = await reader.read()
            if (done) {
              c.close()
              return
            }
            rest = value
          }
          const part = rest.subarray(0, 8192)
          rest = rest.subarray(part.length)
          await wait(part.length / (hls ? 48 : 96) + (globalThis.link.bytes % 3) * 7)
          globalThis.link.bytes += part.length
          c.enqueue(part)
        },
        cancel() {
          return reader.cancel()
        }
      })
      const result = new Response(body, { headers: r.headers, status: r.status })
      Object.defineProperty(result, 'url', { value: r.url })
      return result
    }
  }, hls)
  const link = () => app.evaluate(() => ({ ...globalThis.link }))
  async function wait(test) {
    const until = Date.now() + 35000
    let last
    do {
      last = await snapshot()
      if (last.error) break
      if (test(last)) return last
      await w.waitForTimeout(40)
    } while (Date.now() < until)
    throw Error(JSON.stringify([last, await link()]))
  }
  for (const transition of ['gapless', 'crossfade']) {
    await send({ type: 'settings', patch: { transition, crossfadeSeconds: 1 } })
    const before = await link()
    await w.evaluate(() => {
      window.fadeEvents = []
      window.loudBlocks = 0
    })
    const begin = Date.now()
    await send({ type: 'play', ids, index: 0 })
    const first = await wait((s) => s.first && s.duration > 8 && s.time > 0.35 && s.playing)
    const startMs = Date.now() - begin
    const sought = Date.now()
    await send({ type: 'seek', session: first.session, time: first.duration - 7 })
    await wait((s) => s.first && s.time > first.duration - 6.7)
    const seekMs = Date.now() - sought
    let lastTime = 0,
      progress = Date.now(),
      maxStall = 0,
      end,
      baseBlocks = 0,
      lostAt = 0
    const next = await wait((s) => {
      if (lastTime !== s.time) {
        if (Date.now() - progress > maxStall) {
          maxStall = Date.now() - progress
          lostAt = lastTime
        }
        progress = Date.now()
        lastTime = s.time
      }
      if (s.first) {
        end = s.time
        baseBlocks = s.blocks
      }
      return !s.first && s.time > 3.5
    })
    const result = await link()
    const remaining = first.duration - end
    const heard = next.blocks - baseBlocks
    const ramp = await w.evaluate(() => {
      const ramps = window.fadeEvents
      for (let i = 0; i + 63 < ramps.length; i++) {
        if (ramps[i][1] === ramps[i + 1][1] && ramps[i + 63][0] === 1 && ramps[i + 62][0] < 1e-6)
          return Math.round(((ramps[i + 63][1] - ramps[i][1]) * 1000 * 32) / 31)
      }
    })
    console.log(hls ? 'Apple AAC HLS' : 'LZ', transition, {
      requests: result.requests - before.requests,
      bytes: result.bytes - before.bytes,
      startMs,
      seekMs,
      remaining,
      maxStall,
      lostAt,
      heard,
      ramp,
      promoted: next.from === first.session
    })
    assert.ok(result.bytes > before.bytes && result.requests - before.requests >= 2)
    assert.equal(next.from, first.session)
    assert.ok(heard > 0 && maxStall < 450)
    if (transition === 'crossfade') assert.ok(ramp > 900 && ramp <= 1001)
    assert.ok(Math.abs(remaining - (transition === 'gapless' ? 0 : 1)) < 0.3)
    await send({ type: 'stop' })
    await w.waitForTimeout(350)
  }
} finally {
  await app.close()
}
