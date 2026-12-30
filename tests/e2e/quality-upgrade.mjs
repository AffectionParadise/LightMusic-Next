import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { parseFile } from 'music-metadata'
import { completedDownload } from './completed-download.mjs'
import { writeTone } from '../helpers/library-wave.mjs'
import { repeatFixture } from '../helpers/repeat-fixture.mjs'

// 只重放目录字段，两个档位均用本地生成的测试音。网络请求在主进程中截断，媒体只读回环端口。
const records = process.argv.slice(2).find(arg => !arg.startsWith('--'))
const duringWarmup = process.argv.includes('--seek-warm')
const expireLink = process.argv.includes('--expired')
const weak = process.argv.includes('--weak')
const peers = weak || process.argv.includes('--peers')
const competing = peers || process.argv.includes('--competing')
const retry = process.argv.includes('--retry')
const origin = process.argv.find(arg => arg.startsWith('--from='))?.slice(7) ?? 'KG'
assert.ok(['KG', 'KW', 'QQ'].includes(origin))
const [originalSong, nc] = records
  ? JSON.parse(readFileSync(records, 'utf8'))
  : [
      { id: '720', title: '测试，换源', album: '测试,换源', artist: '甲 / 乙', duration: 152 },
      { id: '721', title: '测试，换源', album: '测试，换源', artist: '甲 / 乙', duration: 152.354 }
    ]
const temp = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-quality-'))
const dir = temp.path
const folder = join(dir, '验证下载')
mkdirSync(folder)
const id = origin + '-' + 'a'.repeat(64)
const hash = 'a'.repeat(32)
const track = {
  id, source: origin, format: origin,
  remote: origin === 'QQ' ? { id: 'sample720', mediaMid: 'fixture' } : { id: originalSong.id, hash },
  title: originalSong.title, album: originalSong.album, artist: originalSong.artist, duration: originalSong.duration
}
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_TEST_OUTPUT: '1' }
delete env.ELECTRON_RUN_AS_NODE
const clips = {}
let app
try {
  for (const rate of [128, 320]) {
    const sub = join(dir, String(rate))
    mkdirSync(sub)
    const path = join(sub, 'tone.wav')
    writeTone(path, rate === 128 ? 440 : 880, rate === 128 ? 152 : 152.35)
    clips[rate] = await repeatFixture(sub, path, 44100, { mp3: rate })
  }
  writeFileSync(join(dir, 'library.json'), JSON.stringify({
    version: 1, folder, data: { [id]: track }, queue: [{ id, key: 'song-0' }],
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    prefs: {
      output: 'browser', autoResume: false, transition: 'normal', smoothPause: false,
      playQuality: 999000, preferLossless: false, autoUpgrade: true, autoSwitch: false,
      downloadQuality: 999000, downloadSwitch: true, downloadLyrics: false,
      javaResolvers: competing, connectionRetries: 1, skipFailed: false, memoryReplay: false, diskCache: false, bufferSeconds: 1,
      preload: false, hotSearch: false, suggest: false, onlineLyrics: false, reduce: true
    }
  }))
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  await app.evaluate((_, { low, high, hash, nc, origin, expireLink, competing, retry, peers, weak }) => {
    const request = globalThis.fetch.bind(globalThis)
    const reads = globalThis.qualityReads = []
    globalThis.fetch = async (input, options) => {
      const u = new URL(input.url || input)
      if (competing && u.pathname === '/Song_V1') {
        if (weak && u.hostname === 'ncm.kangqiovo.com') {
          await new Promise(resolve => setTimeout(resolve, 2400))
          options?.signal?.throwIfAborted()
        }
        return Response.json({ status: 200, data: {
          id: Number(nc.id), duration: nc.duration, canDownload: 1,
          url: peers && u.hostname === 'ncm.kangqiovo.com'
            ? 'https://cdn.music.126.net/high.mp3' : 'https://cdn.music.126.net/low.mp3'
        } })
      }
      if (origin === 'KW' && u.hostname === 'mobi.kuwo.cn')
        return Response.json({ code: 200, data: {
          rid: u.searchParams.get('rid'), duration: 152, url: 'https://cdn.kuwo.cn/low.mp3'
        } })
      if (origin === 'QQ' && u.hostname === 'u.y.qq.com')
        return Response.json({ code: 0, req: { code: 0, data: {
          sip: ['https://isure.stream.qqmusic.qq.com/'], midurlinfo: [{ songmid: 'sample720', result: 0, purl: 'low.mp3' }]
        } } })
      if (origin === 'KG' && (u.hostname === 'trackercdn.kugou.com' ||
          (u.hostname === 'gateway.kugou.com' && u.pathname === '/v5/url')))
        return Response.json({
          status: 1, priv_status: 1, time_length: 152, hash, url: ['https://cdn.kugou.com/low.mp3']
        })
      if (u.pathname.endsWith('/cloudsearch/pc'))
        return Response.json({ code: 200, result: { songCount: 1, songs: [{
          id: Number(nc.id), name: nc.title, dt: Math.round(nc.duration * 1000),
          al: { id: 1, name: nc.album }, ar: nc.artist.split(' / ').map((name, i) => ({ id: i + 1, name }))
        }] } })
      if (u.pathname.endsWith('/song/enhance/player/url/v1'))
        return Response.json({ code: 200, data: [{
          code: 200, id: Number(nc.id), type: 'mp3', level: 'exhigh',
          url: peers ? 'https://cdn.music.126.net/low.mp3' : 'https://cdn.music.126.net/high.mp3'
        }] })
      if (!['cdn.kugou.com', 'cdn.kuwo.cn', 'isure.stream.qqmusic.qq.com', 'cdn.music.126.net'].includes(u.hostname))
        return new Response(null, { status: 404 })
      const hq = u.pathname === '/high.mp3'
      const range = new Headers(options?.headers).get('range')
      reads.push([hq ? 320 : 128, range])
      if (retry && hq && !globalThis.failedRange && /^bytes=[1-9]/.test(range)) {
        globalThis.failedRange = range
        return new Response(null, { status: 503 })
      }
      const r = await request(hq ? high : low, { headers: range ? { range } : {}, signal: options?.signal })
      // 让向后半段跳转实际触发非零范围请求，避免整首已缓冲导致假通过。
      if (!hq || !range || Number(r.headers.get('content-length')) < 200000) return r
      const reader = r.body.getReader()
      const stream = new ReadableStream({
        async pull(controller) {
          const { done, value } = await reader.read()
          if (done) return controller.close()
          await new Promise(resolve => setTimeout(resolve, expireLink ? 1000 : 100))
          controller.enqueue(value)
        },
        cancel: () => reader.cancel()
      })
      return new Response(stream, { status: r.status, headers: r.headers })
    }
  }, { low: clips[128].url, high: clips[320].url, hash, nc, origin, expireLink, competing, retry, peers, weak })
  const w = await app.firstWindow()
  const send = c => w.evaluate(c => window.light.send(c), c)
  await w.evaluate(duringWarmup => {
    window.warmIds = []
    window.light.onWarmAudio(({ id, session, cancel }) => {
      if (cancel) return
      window.warmIds.push(id)
      if (duringWarmup && window.warmIds.length === 1)
        for (const time of [17, 4, 9]) window.light.send({ type: 'seek', time, session })
    })
    const play = HTMLMediaElement.prototype.play
    window.qualityPlayers = new Set()
    HTMLMediaElement.prototype.play = function () {
      window.qualityPlayers.add(this)
      return play.call(this)
    }
  }, duringWarmup)
  const read = () => w.evaluate(async () => {
    const s = await window.light.initial()
    return {
      session: s.session, playing: s.playing, source: s.actualSource, quality: s.actualQuality, error: s.error,
      handoff: s.handoff, recording: s.actualRecording?.id,
      players: [...window.qualityPlayers].filter(p => p.currentSrc).map(p => ({
        src: p.currentSrc, paused: p.paused, time: p.currentTime, ready: p.readyState, seeking: p.seeking
      }))
    }
  })
  const wait = async test => {
    const end = Date.now() + 17000
    let s
    do {
      s = await read()
      if (s.error) throw Error(JSON.stringify(s))
      if (test(s)) return s
      await w.waitForTimeout(50)
    } while (Date.now() < end)
    throw Error(JSON.stringify(s))
  }
  const requests = () => app.evaluate(() => globalThis.qualityReads)
  try {
    await send({ type: 'play', ids: [id], index: 0 })
    const original = await wait(s => /128 kbps/.test(s.quality) && s.players.some(p => p.time > 0 && !p.paused))
    console.log('原轨播放', original)
    const current = s => s.players.find(p => p.src === 'light://media/' + s.handoff)
    const upgraded = await wait(s => s.source === 'NC' && current(s)?.time > 0.25)
    console.log('接管', upgraded)
    const warms = await w.evaluate(() => window.warmIds)
    assert.equal(warms.length, duringWarmup ? 2 : 1)
    assert.equal(warms.at(-1), upgraded.handoff)
    if (duringWarmup) {
      assert.ok(current(upgraded).time >= 8.9 && current(upgraded).time < 15)
      assert.equal((await requests()).filter(([rate, range]) => rate === 320 && range === 'bytes=0-1023').length, 1)
    }
    const offset = (await requests()).length
    if (competing) assert.ok((await requests()).some(([rate, range]) => rate === 128 && range === 'bytes=0-1023'))
    const verify = async (paused, from, to) => {
      const s = await wait(s => {
        const p = current(s)
        return p && p.paused === paused && s.playing !== paused && !p.seeking && p.ready >= 2 && p.time >= from && p.time < to
      })
      assert.equal(s.session, original.session)
      assert.equal(s.handoff, upgraded.handoff)
      assert.equal(s.source, 'NC')
      assert.equal(s.recording, upgraded.recording)
      if (from > 0) assert.ok(s.players.every(p => p.paused || p.src === current(s).src))
      assert.match(s.quality, /320 kbps/)
      console.log(paused ? '暂停' : '播放', current(s).time, s.quality, s.handoff)
      return current(s).time
    }
    await verify(false, 0, 30)
    if (expireLink) {
      await send({ type: 'toggle' })
      const stopped = await verify(true, 0, 30)
      await w.waitForTimeout(61000)
      await verify(true, stopped - 0.02, stopped + 0.02)
      await send({ type: 'toggle' })
      await verify(false, stopped + 0.2, stopped + 3)
    }
    for (const time of [108, 21, 132]) {
      await send({ type: 'seek', time, session: original.session })
      const at = await verify(false, time + 0.15, time + 4)
      await send({ type: 'toggle' })
      const stopped = await verify(true, at - 0.1, at + 2)
      await w.waitForTimeout(250)
      await verify(true, stopped - 0.02, stopped + 0.02)
      await send({ type: 'toggle' })
      await verify(false, stopped + 0.2, stopped + 3)
    }
    const ranges = (await requests()).slice(offset)
    assert.ok(ranges.some(([, range]) => /^bytes=[1-9]/.test(range)), '缺少拖动后的实际范围请求')
    assert.ok(ranges.every(([rate]) => rate === 320), '拖动或恢复后请求了原轨')
    if (retry) {
      const failed = await app.evaluate(() => globalThis.failedRange)
      assert.ok(failed)
      // 预热阶段连续拖动也会触发首个非零范围。故障和重试必须是同一个 HQ 偏移，接管后另查所有范围。
      const retried = (await requests()).filter(([, range]) => range === failed)
      assert.deepEqual(retried, [[320, failed], [320, failed]])
    }
    if (weak) {
      assert.equal(await w.evaluate(async () => (await window.light.initial()).downloadDestination), '验证下载')
      await send({ type: 'download', id })
      const job = await completedDownload(w, 20000)
      assert.equal(job.actualSource, 'NC')
      assert.match(job.actualQuality, /320 kbps/)
      const saved = readdirSync(folder, { recursive: true }).filter(file => /\.mp3$/i.test(file))
      assert.equal(saved.length, 1)
      const { format } = await parseFile(join(folder, saved[0]), { duration: true })
      assert.ok(Math.abs(format.duration - nc.duration) < 0.3)
      assert.ok(Math.abs(format.bitrate - 320000) < 2000)
      console.log('独立下载核验', job.actualSource, job.actualQuality, format.duration, format.bitrate)
    }
    await send({ type: 'stop' })
  } finally {
    console.log('媒体请求', await requests())
  }
} finally {
  try {
    await app?.close()
  } finally {
    for (const clip of Object.values(clips)) clip.close()
    temp.remove()
  }
}
