// 联网只读核验巴赫《哥德堡变奏曲》。固定公开的 CC0 录音，页面或文件被替换时停止。
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { basename, join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import { _electron as electron } from 'playwright'
import { createServer } from 'vite'
import { bundledMediaEnv } from '../../src/main/playback/mediaRuntime.ts'

const { pageId, sha1, size, label } = process.argv.includes('--no4')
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
const signal = AbortSignal.timeout(240000)
let server, app
const request = globalThis.fetch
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
        resumeDir: join(profile, 'resume'),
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
        const saved = await save()
        assert.equal(typeof saved === 'string' ? saved : saved.ext, '.flac')
        break
      } catch (e) {
        console.log('传输中断', job.phase, job.bytes, job.checkpointBytes, e.name, e.cause?.code)
        if (signal.aborted || attempt >= 2 || !['TimeoutError', 'TypeError'].includes(e.name)) throw e
      }
    }
  }
  const playback = async (start, end) => {
    const range = start == null ? null : 'bytes=' + start + '-' + end
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await stream(track, range, signal, 'hires', 'play', false, false)
        const delivered = qualityLabel(track, response)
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
  const ranges = process.argv.includes('--ranges')
  let quality
  if (ranges) {
    const middle = Math.floor(size / 2)
    const [first, last] = await Promise.allSettled([playback(0, middle - 1), playback(middle, size - 1)])
    if (first.status === 'rejected') throw first.reason
    if (last.status === 'rejected') throw last.reason
    path = played
    writeFileSync(played, Buffer.concat([first.value.part, last.value.part]))
    quality = first.value.delivered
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
  const { format } = await parseFile(path)
  assert.equal(format.lossless, true)
  assert.equal(format.container, 'FLAC')
  assert.ok(Math.abs(format.duration - track.duration) < 0.1)
  console.log(
    ranges ? '分段播放' : '下载',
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
  if (!ranges) {
    assert.ok(readFileSync(played).equals(original))
    console.log('独立播放请求与下载逐字节一致')
  }
  writeFileSync(join(profile, 'test.html'), '<audio src="./played.flac" preload="metadata"></audio>')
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
  app = await electron.launch({
    args: [entry, '--mute-audio', '--user-data-dir=' + profile],
    env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
  })
  const window = await app.firstWindow()
  await window.locator('audio').waitFor({ state: 'attached' })
  const end = await window.evaluate(async (seconds) => {
    const audio = document.querySelector('audio')
    const start = performance.now()
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('未播放至结束')), (seconds + 15) * 1000)
      audio.onended = () => {
        clearTimeout(timer)
        resolve()
      }
      audio.onerror = () => reject(Error('音频解码失败'))
      audio.play().catch(reject)
    })
    return [audio.ended, audio.currentTime, (performance.now() - start) / 1000]
  }, format.duration)
  assert.ok(end[0] && Math.abs(end[1] - format.duration) < 0.25 && end[2] >= format.duration - 0.5)
  console.log('Electron ended', ...end)
} finally {
  globalThis.fetch = request
  await app?.close()
  await server?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
