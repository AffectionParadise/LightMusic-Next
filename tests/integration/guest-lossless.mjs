// 隔离验证匿名解析、实际交付格式、整段播放与下载。仅替换远端 HTTP 响应，全程禁止访问媒体站点。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseBuffer } from 'music-metadata'
import { _electron as electron } from 'playwright'
import { createServer } from 'vite'
import { bundledMediaEnv } from '../../src/main/playback/mediaRuntime.ts'

const scratch = resolve('.scratch')
mkdirSync(scratch, { recursive: true })
const profile = mkdtempSync(join(scratch, 'guest-lossless-'))
const originalFetch = globalThis.fetch
const run = (...args) =>
  execFileSync(resolve('resources/gstreamer/bin/gst-launch-1.0.exe'), ['-q', ...args], {
    cwd: profile,
    windowsHide: true,
    timeout: 20000,
    env: bundledMediaEnv(resolve('resources'), profile)
  })

function tone(bits, rate) {
  // 同一批采样分两路保存，避免用待验证的 FLAC 反推参考 PCM。
  run(
    'audiotestsrc',
    'wave=sine',
    'freq=440',
    'samplesperbuffer=' + rate / 10,
    'num-buffers=60',
    '!',
    'audio/x-raw,channels=2,format=S' + bits + 'LE,rate=' + rate,
    '!',
    'tee',
    'name=t',
    '!',
    'queue',
    '!',
    'filesink',
    'location=original.pcm',
    't.',
    '!',
    'queue',
    '!',
    'flacenc',
    '!',
    'filesink',
    'location=tone.flac'
  )
  const pcm = readFileSync(join(profile, 'original.pcm'))
  assert.equal(pcm.length, (6 * rate * 2 * bits) / 8)
  assert.ok(pcm.some(Boolean))
  return { pcm, bits, rate, bytes: readFileSync(join(profile, 'tone.flac')) }
}

function guestResponses(route, sample, seconds, hash) {
  const url = {
    NC: 'https://a.music.126.net/test.flac',
    QQ: 'https://dl.stream.qqmusic.qq.com/F000test.flac',
    KG: 'https://cdn.kugou.com/test.flac',
    KW: 'https://car-bj.kuwo.cn/test.flac'
  }[route.slice(0, 2)]
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    const u = new URL(input)
    const headers = new Headers(init.headers)
    assert.ok(!headers.has('Cookie') && !headers.has('Authorization'))
    if (u.href === url) {
      calls.push('media')
      // 故意颠倒 MIME，验证播放器与写入器按收到的字节判定格式。
      return new Response(sample.bytes, {
        headers: {
          'content-type': sample.pcm ? 'audio/mpeg' : 'audio/flac',
          'content-length': String(sample.bytes.length)
        }
      })
    }
    const data = { url, duration: seconds, canDownload: true }
    if (u.hostname === 'dm.jfjt.cc') {
      if (route === 'NC-form' && !(init.body instanceof URLSearchParams))
        return new Response(null, { status: 415 })
      calls.push(init.body instanceof URLSearchParams ? 'NC-form' : 'NC-json')
      return Response.json({ status: 200, data: { ...data, id: 42, duration: seconds * 1000 } })
    }
    if (u.hostname === 'api.vkeys.cn') {
      const v2 = u.pathname === '/v2/music/tencent'
      if (!v2 && route === 'QQ-v2') return Response.json({ code: 110001 })
      calls.push(v2 ? 'QQ-v2' : 'QQ-v3')
      return Response.json({
        code: v2 ? 200 : 0,
        data: {
          ...data,
          mid: u.searchParams.get('mid'),
          pay: '免费',
          interval: '0分6秒',
          quality: 'SQ无损音质'
        }
      })
    }
    if (u.hostname === 'u.y.qq.com') {
      const item = { songmid: '000abcdef12345', result: 0, purl: '', canDownload: true }
      return Response.json({ code: 0, req: { code: 0, data: { midurlinfo: [item] } } })
    }
    if (u.hostname === 'gateway.kugou.com') {
      if (route === 'KG-v2') return Response.json({ status: 1, priv_status: 1, url: [] })
      calls.push('KG')
      return Response.json({ ...data, status: 1, hash, timeLength: seconds, priv_status: 1, url: [url] })
    }
    if (u.hostname === 'm.kugou.com') return Response.json({ status: 1, url: '' })
    if (u.hostname === 'trackercdn.kugou.com') {
      assert.equal(u.searchParams.get('hash'), hash)
      calls.push('KG-v2')
      return Response.json({ ...data, status: 1, hash, timeLength: seconds, priv_status: 1, url: [url] })
    }
    if (u.hostname === 'mobi.kuwo.cn') {
      calls.push('KW')
      return Response.json({ code: 200, data: { ...data, rid: '42' } })
    }
    calls.push('unexpected')
    throw Error('意外的外部请求')
  }
  return calls
}

async function play(page, bytes, mime, seconds) {
  const result = await page.evaluate(
    async ({ base64, mime, seconds }) => {
      const blob = new Blob([Uint8Array.fromBase64(base64)], { type: mime })
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      const start = performance.now()
      let timer
      try {
        await new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(Error('未播至结尾')), (seconds + 10) * 1000)
          audio.onended = resolve
          audio.onerror = () => reject(Error('解码失败'))
          audio.play().catch(reject)
        })
        return {
          ended: audio.ended,
          seconds: audio.currentTime,
          elapsed: (performance.now() - start) / 1000
        }
      } finally {
        clearTimeout(timer)
        audio.pause()
        audio.removeAttribute('src')
        URL.revokeObjectURL(url)
      }
    },
    { base64: bytes.toString('base64'), mime, seconds }
  )
  assert.ok(result.ended && Math.abs(result.seconds - seconds) < 0.25 && result.elapsed >= seconds - 0.5)
  return result.seconds
}

let app, dev
try {
  // 同一下载模块静态引用了视频打包所需的 app。音频路径不应使用这个对象。
  const unusedApp = join(profile, 'video-only.mjs')
  writeFileSync(unusedApp, 'export const app = undefined')
  dev = await createServer({
    configFile: false,
    resolve: { alias: { electron: unusedApp } },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  })
  const load = (path) => dev.ssrLoadModule('/src/' + path + '.ts')
  const { stream, qualityLabel } = await load('services/online')
  const { remoteTrack } = await load('services/media/remote')
  const { transfer } = await load('main/downloads/downloadTransfer')
  const { Bandwidth } = await load('main/downloads/transferPolicy')
  const { LivePauses } = await load('main/downloads/livePauses')
  const { defaults } = await load('shared/model')
  const entry = join(profile, 'player.cjs')
  writeFileSync(
    entry,
    `const { app, BrowserWindow } = require('electron')
    app.whenReady().then(() => {
      const window = new BrowserWindow({show: false, webPreferences: {backgroundThrottling: false}})
      window.loadURL('about:blank')
    })`
  )
  app = await electron.launch({
    args: [entry, '--mute-audio', '--user-data-dir=' + profile],
    env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
  })
  const page = await app.firstWindow()
  const standard = tone(16, 44100),
    high = tone(24, 96000)
  const cases = [
    ['NC-json', standard],
    ['NC-form', high],
    ['QQ-v2', high],
    ['QQ-v3', standard],
    ['KG', high],
    ['KG-v2', standard],
    ['KW', standard]
  ]
  // 可选本地有损对照只读取原始字节，不把文件名、标签或音频发给外部接口。
  if (process.env.LIGHTMUSIC_GUEST_MP3)
    cases.push(['KW', { bytes: readFileSync(process.env.LIGHTMUSIC_GUEST_MP3) }])
  for (const [route, sample] of cases) {
    const source = route.slice(0, 2)
    const { format } = await parseBuffer(sample.bytes, undefined, { skipCovers: true })
    const seconds = format.duration
    assert.ok(seconds > 0)
    const hash = createHash('md5').update(sample.bytes).digest('hex')
    const id = source === 'QQ' ? '000abcdef12345' : source === 'KG' ? hash : '42'
    const track = remoteTrack(source, id, '测试', '本地', '', seconds)[0]
    if (source === 'QQ') track.remote.mediaMid = 'test'
    if (route === 'KG-v2') Object.assign(track.remote, { hash: 'a'.repeat(32), sqHash: hash })
    const calls = guestResponses(route, sample, seconds, hash)
    const signal = new AbortController().signal
    const r = await stream(track, null, signal, 999000, 'play', false, true)
    const label = qualityLabel(track, r)
    const played = Buffer.from(await r.arrayBuffer())
    assert.ok(played.equals(sample.bytes))
    const name = route + (sample.pcm ? '.flac' : '.mp3')
    const path = join(profile, name)
    const job = { id: name, originalSource: source }
    const { ext } = await transfer(track, {
      job,
      prefs: { ...defaults, downloadQuality: 999000, javaResolvers: true },
      signal,
      file: { path, claim() {} },
      refresh() {},
      bandwidth: new Bandwidth(() => 0),
      live: new LivePauses(
        () => {},
        () => {}
      )
    })
    assert.deepEqual(calls, [route, 'media', route, 'media'])
    assert.equal(ext, sample.pcm ? '.flac' : '.mp3')
    assert.equal(job.actualQuality, label)
    assert.ok(readFileSync(path).equals(sample.bytes))
    if (sample.pcm) {
      assert.equal(format.bitsPerSample, sample.bits)
      assert.equal(format.sampleRate, sample.rate)
      assert.equal(label.includes('Hi-Res'), sample.bits === 24)
      // flacdec 用四字节容器返回 S24_32LE，按输入位宽无抖动重排后逐字节比对。
      run(
        'filesrc',
        'location=' + name,
        '!',
        'flacparse',
        '!',
        'flacdec',
        '!',
        'audioconvert',
        'dithering=0',
        'noise-shaping=0',
        '!',
        'audio/x-raw,format=S' + sample.bits + 'LE',
        '!',
        'filesink',
        'location=decoded.pcm'
      )
      assert.ok(readFileSync(join(profile, 'decoded.pcm')).equals(sample.pcm))
    } else assert.match(label, /^MP3/)
    const end = await play(page, played, r.headers.get('content-type'), seconds)
    console.log(
      route,
      label,
      format.sampleRate,
      format.bitsPerSample ?? '-',
      job.bytes,
      'ended',
      end.toFixed(3),
      sample.pcm ? 'PCM 相同' : '有损对照'
    )
  }
} finally {
  globalThis.fetch = originalFetch
  await app?.close()
  await dev?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
