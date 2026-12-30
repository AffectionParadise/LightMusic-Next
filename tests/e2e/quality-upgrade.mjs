import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { parseFile } from 'music-metadata'
import { completedDownload } from './completed-download.mjs'
import { writeTone } from '../helpers/library-wave.mjs'
import { repeatFixture } from '../helpers/repeat-fixture.mjs'
import { decoderFixture } from '../helpers/decoder-fixture.mjs'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'

// 只重放目录字段，两个档位均用本地生成的测试音。网络请求在主进程中截断，媒体只读回环端口。
const records = process.argv.slice(2).find(arg => !arg.startsWith('--'))
const duringWarmup = process.argv.includes('--seek-warm')
const expireLink = process.argv.includes('--expired')
const weak = process.argv.includes('--weak')
const peers = weak || process.argv.includes('--peers')
const competing = peers || process.argv.includes('--competing')
const retry = process.argv.includes('--retry')
const origin = process.argv.find(arg => arg.startsWith('--from='))?.slice(7) ?? 'KG'
const qqDownload = process.argv.includes('--qq-download')
const resume = process.argv.includes('--resume')
const output = process.argv.find(arg => arg.startsWith('--output='))?.slice(9) ?? 'browser'
const queue = process.argv.find(arg => arg.startsWith('--queue='))?.slice(8)
const level = key => {
  const raw = process.argv.find(arg => arg.startsWith('--' + key + '='))?.split('=')[1] ?? '999000'
  assert.ok(['128000', '192000', '320000', '999000', 'hires', 'atmosphere', 'master'].includes(raw))
  return Number(raw) || raw
}
const playQuality = level('play'), downloadQuality = level('download')
assert.ok(['browser', 'shared', 'exclusive'].includes(output))
assert.ok(!queue || ['wav', 'pcm', 'hls'].includes(queue))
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
const localId = 'b'.repeat(64)
const data = { [id]: track }
let app
let releaseOutput
try {
  if (queue) {
    const duration = 12
    writeTone(join(dir, 'tone.wav'), 220, duration)
    const filename = decoderFixture(dir, queue, duration, 44100)
    data[localId] = {
      id: localId, filename, path: join(dir, filename), format: filename.split('.')[1].toUpperCase(),
      title: '预载测试音', artist: '测试', duration: queue === 'hls' ? 0 : duration, qualityChecked: true
    }
  }
  for (const rate of [128, 320]) {
    const sub = join(dir, String(rate))
    mkdirSync(sub)
    const path = join(sub, 'tone.wav')
    writeTone(path, rate === 128 ? 440 : 880, rate === 128 ? 152 : 152.35)
    clips[rate] = await repeatFixture(sub, path, 44100, { mp3: rate })
  }
  writeFileSync(join(dir, 'library.json'), JSON.stringify({
    version: 1, folder, data, queue: [{ id, key: 'song-0' }],
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: Object.keys(data) },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    prefs: {
      output, mode: 102, autoResume: false, transition: 'normal', smoothPause: false, autoCheckUpdates: false,
      playQuality, preferLossless: false, autoUpgrade: true, autoSwitch: false,
      downloadQuality, downloadSwitch: true, downloadLyrics: false,
      javaResolvers: competing, connectionRetries: 1, skipFailed: false, memoryReplay: false, diskCache: false, bufferSeconds: 1,
      preload: !!queue, transcodeFallback: true, hotSearch: false, suggest: false, onlineLyrics: false, reduce: true
    }
  }))
  releaseOutput = await reserveAudioOutput()
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  if (output !== 'browser') await app.evaluate(({ ipcMain }) => {
    // 截取测试音过零频率供核验，真正提交给 WASAPI 的数据一律静音。
    globalThis.frequencies = []
    ipcMain.prependListener('pcm', (_, __, rate, bytes) => {
      const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
      let cycles = 0
      for (let i = 2; i < samples.length; i += 2)
        if (samples[i - 2] <= 0 && samples[i] > 0) cycles++
      bytes.fill(0)
      const list = globalThis.frequencies
      list.push(cycles * rate * 2 / samples.length)
      if (list.length > 80) list.shift()
    })
  })
  await app.evaluate((_, { low, high, hash, nc, origin, qqDownload, resume, expireLink, competing, retry, peers, weak }) => {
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
          sip: ['https://isure.stream.qqmusic.qq.com/'], midurlinfo: [{
            songmid: 'sample720', result: 0, purl: 'low.mp3', ...(qqDownload ? { canDownload: 1 } : {})
          }]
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
      const headers = new Headers(options?.headers)
      const range = headers.get('range')
      if (headers.has('if-range')) (globalThis.resumed ??= []).push([hq ? 320 : 128, range, headers.get('if-range')])
      reads.push([hq ? 320 : 128, range])
      if (retry && hq && !globalThis.failedRange && /^bytes=[1-9]/.test(range)) {
        globalThis.failedRange = range
        return new Response(null, { status: 503 })
      }
      const r = await request(hq ? high : low, { headers: range ? { range } : {}, signal: options?.signal })
      if (!range) globalThis.downloadSize = Number(r.headers.get('content-length'))
      const responseHeaders = new Headers(r.headers)
      if (resume) responseHeaders.set('etag', hq ? '"high"' : '"low"')
      if (resume && headers.has('if-range')) return new Response(r.body, { status: r.status, headers: responseHeaders })
      // 让向后半段跳转实际触发非零范围请求，避免整首已缓冲导致假通过。
      if (!hq || (!range && !resume) || Number(r.headers.get('content-length')) < 200000) return r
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
      return new Response(stream, { status: r.status, headers: responseHeaders })
    }
  }, { low: clips[128].url, high: clips[320].url, hash, nc, origin, qqDownload, resume, expireLink, competing, retry, peers, weak })
  const w = await app.firstWindow()
  if (duringWarmup) {
    // 在主进程发送预热通知前记录探测边界，不延迟渲染端收到通知后的连续拖动。
    const main = await app.browserWindow(w)
    await main.evaluate(win => {
      const web = win.webContents
      const send = web.send.bind(web)
      const starts = globalThis.warmProbeStarts = []
      web.send = (channel, ...args) => {
        if (channel === 'warm-audio' && !args[0].cancel)
          starts.push({ id: args[0].id, offset: globalThis.qualityReads.length })
        return send(channel, ...args)
      }
    })
  }
  if (queue === 'pcm') await w.evaluate(localId => {
    // 部分 Chromium 可直接解码 AIFF，只让本地媒体直读失败，验证真实转换后的 PCM 路径。
    const proto = HTMLMediaElement.prototype
    const src = Object.getOwnPropertyDescriptor(proto, 'src')
    Object.defineProperty(proto, 'src', { ...src, set(value) {
      src.set.call(this, String(value).startsWith('light://media/' + localId) ? 'data:audio/wav,invalid' : value)
    } })
  }, localId)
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
      output: s.prefs.output, route: s.outputInfo, fallback: s.outputFallback, previous: s.transitionFrom,
      track: s.queue.find(e => e.key === s.current)?.id, next: s.next,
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
      if (s.error || s.fallback || s.output !== output) throw Error(JSON.stringify(s))
      if (test(s)) return s
      await w.waitForTimeout(50)
    } while (Date.now() < end)
    throw Error(JSON.stringify(s))
  }
  const requests = () => app.evaluate(() => globalThis.qualityReads)
  const verifyOutput = async () => {
    const current = await wait(s => output === 'browser' || /WASAPI/.test(s.route))
    if (output !== 'browser') {
      const hz = await app.evaluate(() => [...globalThis.frequencies].filter(Boolean).sort((a, b) => a - b))
      const median = hz[Math.floor(hz.length / 2)]
      assert.ok(Math.abs(median - 880) < 100, JSON.stringify({ output, median }))
      console.log('输出频率', median)
    }
    console.log('输出模式', output, current.route || 'Web Audio', playQuality, downloadQuality)
  }
  async function verifyDownload() {
    assert.equal(await w.evaluate(async () => (await window.light.initial()).downloadDestination), '验证下载')
    await send({ type: 'download', id })
    let prefix
    if (resume) {
      // 在测试进程检查 IPC 返回的任务，不能用尚未兑现的 Promise 作为条件。
      const until = async (ready, timeout) => {
        const end = Date.now() + timeout
        let job
        do {
          job = await w.evaluate(async () => (await window.light.initial()).jobs[0])
          if (job && ready(job)) return job
          if (job?.state === '失败' || job?.state === '已完成') break
          await w.waitForTimeout(50)
        } while (Date.now() < end)
        throw Error(JSON.stringify([job?.state, job?.reason, job?.bytes, job?.actualQuality]))
      }
      const start = await until(job => job.state === '下载中' && job.bytes > 0 &&
        job.total > job.bytes && job.actualSource === 'NC' && /320 kbps/.test(job.actualQuality), 20000)
      await send({ type: 'downloadCenter', operation: 'pause', jobIds: [start.id] })
      const paused = await until(job => job.state === '已暂停' && job.checkpointBytes > 0, 5000)
      prefix = paused.checkpointBytes
      await send({ type: 'downloadCenter', operation: 'resume', jobIds: [start.id] })
    }
    const job = await completedDownload(w, 20000)
    const low = downloadQuality === 128000
    // 未提供下载许可的 QQ 播放链接不能作下载使用，转由已授权的同版录音交付所选档位。
    const originalAllowed = origin !== 'QQ' || qqDownload
    assert.equal(job.actualSource, low && originalAllowed ? origin : 'NC')
    // 目录时长相差 354 毫秒，按字节估算的 128 kbps 样本在较长目录下显示约 127，编码码率另读文件断言。
    const size = await app.evaluate(() => globalThis.downloadSize)
    const seconds = job.actualSource === 'NC' ? nc.duration : originalSong.duration
    assert.equal(job.actualQuality, 'MP3 · ≈' + Math.round(size * 8 / seconds / 1000) + ' kbps')
    if (resume) {
      const requests = await app.evaluate(() => globalThis.resumed)
      console.log('断点核验', prefix, job.resumedBytes, requests)
      assert.equal(job.resumedBytes, prefix)
      assert.deepEqual(requests, [[320, 'bytes=' + prefix + '-', '"high"']])
    }
    const saved = readdirSync(folder, { recursive: true }).filter(file => /\.mp3$/i.test(file))
    assert.equal(saved.length, 1)
    const { format } = await parseFile(join(folder, saved[0]), { duration: true })
    assert.ok(Math.abs(format.duration - (low ? originalSong.duration : nc.duration)) < 0.3)
    assert.ok(Math.abs(format.bitrate - (low ? 128000 : 320000)) < 2000)
    console.log('独立下载核验', job.actualSource, job.actualQuality, format.duration, format.bitrate)
  }
  async function verifyPlayback() {
    await send({ type: 'play', ids: [id], index: 0 })
    const original = await wait(s => /128 kbps/.test(s.quality) && s.players.some(p => p.time > 0 && !p.paused))
    console.log('原轨播放', original)
    if (playQuality === 128000) {
      assert.ok(weak && !queue && !retry && !duringWarmup)
      await verifyDownload()
      const state = await read()
      assert.equal(state.session, original.session)
      assert.equal(state.source, undefined)
      assert.ok(!state.handoff && state.playing)
      assert.match(state.quality, /128 kbps/)
      assert.equal(await w.evaluate(() => window.warmIds.length), 0)
      console.log('低播放偏好独立验证通过', state.quality, downloadQuality)
      return
    }
    const current = s => s.players.find(p => p.src === 'light://media/' + s.handoff)
    const upgraded = await wait(s => s.source === 'NC' && current(s)?.time > 0.25)
    console.log('接管', upgraded)
    const warms = await w.evaluate(() => window.warmIds)
    assert.equal(warms.length, duringWarmup ? 2 : 1)
    assert.equal(warms.at(-1), upgraded.handoff)
    if (duringWarmup) {
      assert.ok(current(upgraded).time >= 8.9 && current(upgraded).time < 15)
      const starts = await app.evaluate(() => globalThis.warmProbeStarts)
      assert.deepEqual(starts.map(row => row.id), warms)
      const reads = await requests()
      const probes = reads.slice(0, starts[0].offset).filter(([rate, range]) => rate === 320 && range === 'bytes=0-1023')
      assert.ok(probes.length > 0)
      // 同一个 HQ 样本对各档位返回相同内容。目标 HQ 时首档即命中，目标无损时还要核验三个增强档。
      if (!competing && playQuality === 320000) assert.equal(probes.length, 1)
      if (!competing && playQuality === 999000) assert.equal(probes.length, 4)
      const repeated = reads.slice(starts[0].offset).filter(([, range]) => range === 'bytes=0-1023')
      assert.deepEqual(repeated, [], '拖动后重复探测已核验的录音')
      console.log('预热前 HQ 探测与拖动后新增探测', probes.length, repeated.length, starts)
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
    await verifyOutput()
    assert.ok(ranges.some(([, range]) => /^bytes=[1-9]/.test(range)), '缺少拖动后的实际范围请求')
    assert.ok(ranges.every(([rate]) => rate === 320), '拖动或恢复后请求了原轨')
    if (retry) {
      const failed = await app.evaluate(() => globalThis.failedRange)
      assert.ok(failed)
      // 预热阶段连续拖动也会触发首个非零范围。故障和重试必须是同一个 HQ 偏移，接管后另查所有范围。
      const retried = (await requests()).filter(([, range]) => range === failed)
      assert.deepEqual(retried, [[320, failed], [320, failed]])
    }
    if (weak) await verifyDownload()
    if (queue) {
      const pair = { type: 'play', ids: [localId, id], index: 0 }
      await send(pair)
      const interrupted = await wait(s => s.track === localId && s.players.some(p => !p.paused && p.time > 0.25))
      await send({ type: 'next' })
      await wait(s => s.session > interrupted.session && s.track === id)
      await send(pair)
      const before = await wait(s => s.session > interrupted.session + 1 && s.track === localId &&
        s.next === id && s.players.some(p => !p.paused && p.time > 1))
      const src = before.players.find(p => !p.paused).src
      assert.ok(src.startsWith(queue === 'pcm' ? 'light://pcm/' : queue === 'hls' ? 'blob:' : 'light://media/'), src)
      assert.ok(!before.source && !before.handoff && !before.recording, '上首的接管状态泄漏到新会话')
      const after = await wait(s => s.track === id && s.session > before.session &&
        s.players.some(p => !p.paused && p.time > 0.8))
      assert.equal(after.previous, before.session, JSON.stringify(after))
      assert.equal(after.source, 'NC')
      assert.equal(after.recording, upgraded.recording)
      assert.match(after.quality, /320 kbps/)
      assert.ok(after.players.some(p => !p.paused && p.src.includes('session=next-' + before.session)))
      const offset = (await requests()).length
      await send({ type: 'seek', time: 112, session: after.session })
      const seek = await wait(s => s.players.some(p => !p.paused && !p.seeking && p.time > 112.8))
      assert.equal(seek.session, after.session)
      assert.equal(seek.source, 'NC')
      assert.match(seek.quality, /320 kbps/)
      const ranges = (await requests()).slice(offset)
      assert.ok(ranges.some(([, range]) => /^bytes=[1-9]/.test(range)) && ranges.every(([rate]) => rate === 320))
      await verifyOutput()
      console.log('预载接管和切歌通过', queue, output, before.session, after.session, seek.quality)
    }
  }
  try {
    await verifyPlayback()
    await send({ type: 'stop' })
  } finally {
    console.log('媒体请求', await requests())
  }
} finally {
  try {
    await app?.close()
  } finally {
    releaseOutput?.()
    for (const clip of Object.values(clips)) clip.close()
    temp.remove()
  }
}
