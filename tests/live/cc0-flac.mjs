// 联网只读核验固定的 CC0 录音。页面或文件被替换时停止。
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { basename, join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import { _electron as electron } from 'playwright'
import { createServer } from 'vite'
import { bundledMediaEnv } from '../../src/main/playback/mediaRuntime.ts'
import { commonsSignal } from '../fixtures/commons.ts'
import { ownApplication } from '../helpers/electron-session.mjs'
import { payloadHash } from '../reference/download-reference.mjs'

const noise = process.argv.includes('--noise')
const no4 = process.argv.includes('--no4')
assert.ok(!noise || !no4, '一次只能指定一个样本')
const { pageId, sha1, size, label } = noise
  ? {
      pageId: Number(commonsSignal.id),
      sha1: commonsSignal.hash,
      size: commonsSignal.size,
      label: commonsSignal.term
    }
  : no4
  ? {
      pageId: 28518560,
      sha1: '9ca753dc968dcfb10b009d1b44c00dc06a6b68f1',
      size: 19961973,
      label: 'Goldberg Variations BWV 988 05 Variatio 4 a 1 Clav.flac'
    }
  : {
      pageId: 28537907,
      sha1: 'eb05683f305e4670b7c55ac821ae4c9648729d7d',
      size: 37382085,
      label: 'Goldberg Variations BWV 988 30 Variatio 29 a 1 ovvero 2 Clav.flac'
    }
const root = resolve('.scratch')
mkdirSync(root, { recursive: true })
const profile = mkdtempSync(join(root, 'cc0-live-'))
let path
const played = join(profile, 'played.flac')
const stopRanges = new AbortController()
const signal = AbortSignal.any([AbortSignal.timeout(240000), stopRanges.signal])
let server, app
const request = globalThis.fetch
const started = performance.now()
const online = process.argv.includes('--online')
const downloadOnly = process.argv.includes('--download-only')
const ranges = process.argv.includes('--ranges')
const isolatedOutput = process.argv.includes('--isolated-output')
assert.ok([online, downloadOnly, ranges].filter(Boolean).length <= 1)
async function player() {
  const entry = join(profile, 'player.cjs')
  writeFileSync(
    entry,
    [
      "const { app, BrowserWindow } = require('electron')",
      'let win',
      'app.whenReady().then(() => {',
      '  win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } })',
      "  win.loadFile(require('node:path').join(__dirname, 'test.html'))",
      '})'
    ].join('\n')
  )
  // 静音仍可能打开系统输出设备。单独复测取流时隔离硬件，仍须经过原速播放和自然结束断言。
  const args = [entry, '--mute-audio', '--user-data-dir=' + profile]
  if (isolatedOutput) args.push('--disable-audio-output')
  console.log('Electron 输出', isolatedOutput ? '隔离设备' : '静音')
  app = ownApplication(await electron.launch({
    args,
    env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
  }))
  const window = await app.firstWindow()
  await window.locator('audio').waitFor({ state: 'attached' })
  return window
}

// 同一个真实响应一边送给 Electron，一边记录供完整性核对。回环服务只提供本次随机路径，无文件访问能力。
async function listen(response, seconds) {
  const token = '/' + randomUUID()
  const stop = new AbortController()
  const active = AbortSignal.any([signal, stop.signal])
  // 解码器可能关闭连接后从已收到的区间重读。缓冲上限取自固定样本，尚未接收的字节绝不交付。
  const received = Buffer.alloc(size)
  let count = 0,
    requests = 0
  let ready = Promise.withResolvers()
  async function capture() {
    let nextLog = 0
    for await (const part of response.body) {
      active.throwIfAborted()
      assert.ok(count + part.byteLength <= size)
      received.set(part, count)
      count += part.byteLength
      ready.resolve()
      ready = Promise.withResolvers()
      if (count >= nextLog) {
        console.log('取流进度', count, Math.round(performance.now() - started), 'ms')
        nextLog = count + 4 * 1024 * 1024
      }
    }
    assert.equal(count, size)
    assert.equal(createHash('sha1').update(received).digest('hex'), sha1)
    console.log('播放流已收齐，摘要一致', count, Math.round(performance.now() - started), 'ms')
    writeFileSync(played, received)
  }
  async function* bytes(offset, end) {
    while (offset <= end) {
      active.throwIfAborted()
      if (offset >= count) {
        await ready.promise
        continue
      }
      const next = Math.min(count, end + 1, offset + 65536)
      yield received.subarray(offset, next)
      offset = next
    }
  }
  const relay = createHttpServer((req, res) => {
    if (req.method !== 'GET' || req.url !== token) {
      res.writeHead(404).end()
      return
    }
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    const from = Number(range?.[1] ?? 0)
    const to = Math.min(size - 1, Number(range?.[2] || size - 1))
    if ((req.headers.range && !range) || from > to || ++requests > 24) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
      return
    }
    console.log('播放器请求', from, to, '已接收', count)
    res.writeHead(range ? 206 : 200, {
      ...(range ? { 'Content-Range': 'bytes ' + from + '-' + to + '/' + size } : {}),
      'Accept-Ranges': 'bytes',
      'Content-Type': 'audio/flac',
      'Content-Length': to - from + 1,
      'Cache-Control': 'no-store'
    })
    pipeline(bytes(from, to), res, { signal: active }).catch(() => res.destroy())
  })
  try {
    relay.listen(0, '127.0.0.1')
    await once(relay, 'listening')
    writeFileSync(join(profile, 'test.html'), '<audio preload="none"></audio>')
    const window = await player()
    const address = 'http://127.0.0.1:' + relay.address().port + token
    const play = window.evaluate(
      async ({ address, remaining }) => {
        const element = document.querySelector('audio')
        const start = performance.now()
        let began,
          stalls = 0
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('在线播放超时')), remaining)
          element.onplaying = () => {
            began ??= performance.now() - start
          }
          element.onwaiting = () => {
            if (began != null) stalls++
          }
          element.onerror = () => {
            const reason = element.error?.message.match(/\b[A-Z][A-Z0-9_]{4,}\b/)?.[0] || ''
            reject(Error('播放器错误 ' + element.error?.code + ' ' + reason + '，位置 ' + element.currentTime))
          }
          element.onended = () => {
            clearTimeout(timer)
            resolve()
          }
          element.src = address
          element.play().catch(reject)
        })
        return {
          ended: element.ended,
          position: element.currentTime,
          firstMs: began,
          stalls,
          elapsed: (performance.now() - start) / 1000
        }
      },
      { address, remaining: Math.max(1, 240000 - (performance.now() - started)) }
    )
    const [result] = await Promise.all([play, capture()])
    console.log('Electron 在线播放', result)
    assert.ok(
      requests &&
        result.ended &&
        Math.abs(result.position - seconds) < 0.25 &&
        result.elapsed >= seconds - 0.5
    )
  } finally {
    stop.abort()
    ready.resolve()
    relay.close()
    relay.closeAllConnections()
  }
}
try {
  globalThis.fetch = async (input, init) => {
    const u = new URL(input)
    assert.ok(['commons.wikimedia.org', 'upload.wikimedia.org'].includes(u.hostname))
    const headers = new Headers(init?.headers)
    assert.ok(!headers.has('Cookie') && !headers.has('Authorization'))
    const start = performance.now()
    const response = await request(input, init)
    console.log(
      u.hostname,
      response.status,
      headers.get('range') ?? '',
      Math.round(performance.now() - start),
      'ms'
    )
    return response
  }
  const electronStub = join(profile, 'unused-electron.mjs')
  writeFileSync(electronStub, 'export const app = undefined')
  server = await createServer({
    configFile: false,
    resolve: { alias: { electron: electronStub } },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  const load = (name) => server.ssrLoadModule('/src/' + name + '.ts')
  const { search, stream, qualityLabel } = await load('services/online')
  const { transfer } = await load('main/downloads/downloadTransfer')
  const { TransferCheckpoint } = await load('main/downloads/transferCheckpoint')
  const { Bandwidth } = await load('main/downloads/transferPolicy')
  const { LivePauses } = await load('main/downloads/livePauses')
  const { defaults } = await load('shared/model')
  let songs
  for (let attempt = 0; ; attempt++) {
    let transient = false
    try {
      songs = await search(label, 'WM', 1, signal, (key, reason) => {
        console.error('检索失败', key, reason)
        transient = ['network', 'timeout'].includes(reason)
      })
      break
    } catch (e) {
      if (!transient || attempt >= 2 || signal.aborted) throw e
    }
  }
  const track = songs.find((t) => t.remote?.id === pageId + '_' + sha1)
  assert.ok(track, '未找到目标 CC0 原件')
  console.log('CC0', track.title, track.artist, track.duration, track.remote.fileSize)
  const job = { id: 'cc0', originalSource: 'WM' }
  const download = async () => {
    const save = () =>
      transfer(track, {
        job,
        prefs: { ...defaults, downloadQuality: 'hires', javaResolvers: false },
        signal,
        file: { path, claim() {} },
        checkpoint: new TransferCheckpoint(join(profile, 'resume'), job.id),
        refresh() {},
        bandwidth: new Bandwidth(() => 0),
        live: new LivePauses(
          () => {},
          () => {}
        )
      })
    for (let attempt = 0; ; attempt++) {
      path = join(profile, 'original-' + attempt + '.flac')
      try {
        const { ext } = await save()
        assert.equal(ext, '.flac')
        break
      } catch (e) {
        console.log('传输中断', job.phase, job.bytes, job.checkpointBytes, e.name, e.cause?.code)
        if (signal.aborted || attempt >= 2 || !['TimeoutError', 'TypeError'].includes(e.name)) throw e
      }
    }
  }
  const playback = async (start, end, progressive = false) => {
    const range = start == null ? null : 'bytes=' + start + '-' + end
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await stream(
          track,
          progressive ? 'bytes=0-' : range,
          signal,
          'hires',
          'play',
          false,
          false
        )
        const delivered = qualityLabel(track, response)
        if (progressive) return { response, delivered }
        if (range) {
          assert.equal(response.status, 206)
          assert.equal(response.headers.get('content-range'), 'bytes ' + start + '-' + end + '/' + size)
          const part = Buffer.from(await response.arrayBuffer())
          assert.equal(part.length, end - start + 1)
          return { delivered, part }
        }
        await pipeline(response.body, createWriteStream(played), { signal })
        return { delivered }
      } catch (e) {
        console.log('播放取流失败', e.name, e.cause?.code)
        if (signal.aborted || attempt >= 2 || !['TimeoutError', 'TypeError'].includes(e.name)) throw e
      }
    }
  }
  // 分段模式单独复测播放，不把两条播放请求算作一次下载。两种模式都要与发布者的完整摘要比对。
  let quality
  if (online) {
    path = played
    const { response, delivered } = await playback(null, null, true)
    assert.equal(response.status, 206)
    assert.equal(response.headers.get('content-range'), 'bytes 0-' + (size - 1) + '/' + size)
    quality = delivered
    await listen(response, track.duration)
  } else if (downloadOnly) {
    await download()
    assert.equal(job.bytes, size)
    quality = job.actualQuality
    console.log('实际下载耗时', (performance.now() - started) / 1000)
  } else if (ranges) {
    const middle = Math.floor(size / 2)
    // 任一区间用尽原有重试次数后无法再拼出原件，取消另一区间，保留首次失败。
    const [first, last] = await Promise.all([playback(0, middle - 1), playback(middle, size - 1)]).catch(
      (error) => {
        stopRanges.abort()
        throw error
      }
    )
    path = played
    writeFileSync(played, Buffer.concat([first.part, last.part]))
    quality = first.delivered
  } else {
    const [saved, streamed] = await Promise.allSettled([download(), playback()])
    if (saved.status === 'rejected') throw saved.reason
    if (streamed.status === 'rejected') throw streamed.reason
    assert.equal(streamed.value.delivered, job.actualQuality)
    assert.equal(job.bytes, size)
    quality = job.actualQuality
  }
  const original = readFileSync(path)
  assert.equal(original.length, size)
  assert.equal(createHash('sha1').update(original).digest('hex'), sha1)
  if (noise) assert.equal(payloadHash(original), commonsSignal.frames)
  const { format } = await parseFile(path)
  assert.equal(format.lossless, true)
  assert.equal(format.container, 'FLAC')
  assert.ok(Math.abs(format.duration - track.duration) < 0.1)
  console.log(
    online ? '在线播放' : ranges ? '分段播放' : '下载',
    quality,
    original.length,
    format.bitsPerSample,
    format.sampleRate,
    format.numberOfChannels,
    format.duration
  )
  // STREAMINFO 内是解码前的原始采样摘要。解码时只重排位宽，禁止加抖动或更改采样率。
  const packed = 'S' + format.bitsPerSample + 'LE'
  execFileSync(
    resolve('resources/gstreamer/bin/gst-launch-1.0.exe'),
    [
      '-q',
      'filesrc',
      'location=' + basename(path),
      '!',
      'flacparse',
      '!',
      'flacdec',
      '!',
      'audioconvert',
      'dithering=0',
      'noise-shaping=0',
      '!',
      'audio/x-raw,format=' + packed,
      '!',
      'filesink',
      'location=decoded.pcm'
    ],
    { cwd: profile, env: bundledMediaEnv(resolve('resources'), profile), timeout: 30000, windowsHide: true }
  )
  const pcm = readFileSync(join(profile, 'decoded.pcm'))
  assert.equal(original.toString('ascii', 0, 4), 'fLaC')
  const samples = original.readUIntBE(21, 5) % 2 ** 36
  assert.ok(samples > 0)
  assert.equal(pcm.length, (samples * format.numberOfChannels * format.bitsPerSample) / 8)
  assert.equal(createHash('md5').update(pcm).digest('hex'), original.subarray(26, 42).toString('hex'))
  console.log('解码 PCM 与 STREAMINFO 一致', samples)
  if (!ranges && !online && !downloadOnly) {
    assert.ok(readFileSync(played).equals(original))
    console.log('独立播放请求与下载逐字节一致')
  }
  if (!online && !downloadOnly) {
    writeFileSync(join(profile, 'test.html'), '<audio src="./played.flac" preload="metadata"></audio>')
    const window = await player()
    const end = await window.evaluate(async (seconds) => {
      const audio = document.querySelector('audio')
      const start = performance.now()
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('未播放至结束')), (seconds + 15) * 1000)
        audio.onended = () => {
          clearTimeout(timer)
          resolve()
        }
        audio.onerror = () => {
          const reason = audio.error?.message.match(/\b[A-Z][A-Z0-9_]{4,}\b/)?.[0] || ''
          reject(Error('播放器错误 ' + audio.error?.code + ' ' + reason + '，位置 ' + audio.currentTime))
        }
        audio.play().catch(reject)
      })
      return [audio.ended, audio.currentTime, (performance.now() - start) / 1000]
    }, format.duration)
    assert.ok(end[0] && Math.abs(end[1] - format.duration) < 0.25 && end[2] >= format.duration - 0.5)
    console.log('Electron ended', ...end)
  }
} finally {
  globalThis.fetch = request
  // 等待本次播放器及网络子进程退出，再释放资料目录。退出未确认时保留现场。
  try {
    await app?.close()
  } finally {
    await server?.close()
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
