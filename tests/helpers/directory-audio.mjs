// 在构建后的主入口之前导入，让首个渲染进程也使用样本处理器。禁止将 light: 请求传给生产解析器。
import { app, protocol, session } from 'electron'
import { guideWave } from './guide-wave.mjs'

if (!process.env.LIGHTMUSIC_PROFILE || process.env.LIGHTMUSIC_TEST_WINDOWS !== 'hidden')
  throw Error('Missing isolation')
app.setAppPath(process.cwd())
const sample = guideWave(4)
const cors = { 'Access-Control-Allow-Origin': '*' }
const fixture = (globalThis.directoryAudio = { installed: false, served: [], durations: new Map() })

function handle(req) {
  const u = new URL(req.url)
  if (u.host === 'hls') return new Response(null, { status: 415, headers: cors })
  if (u.host !== 'media') return new Response(null, { status: 404 })
  const id = u.pathname.slice(1)
  const token = u.searchParams.get('session')
  if (id === 'fixture-probe' && token === 'test')
    return new Response(sample, { headers: { ...cors, 'Content-Type': 'audio/wav' } })
  if (!fixture.durations.has(id) || !/^\d+$/.test(token)) return new Response(null, { status: 403 })
  const failure = fixture.reject === id
  fixture.served.push({ id, session: token, failure })
  if (failure) return new Response(null, { status: 403, headers: cors })
  // 保留真实时长检查。用静音延长现有测试音，即使是长播客也分块限量传输。
  const seconds = Math.max(4, Math.ceil(fixture.durations.get(id) || 0))
  if (seconds > 43200) return new Response(null, { status: 413 })
  const length = 44 + seconds * 88200
  const wave = Buffer.from(sample)
  wave.writeUInt32LE(length - 8, 4)
  wave.writeUInt32LE(length - 44, 40)
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('Range') || '')
  let at = Number(range?.[1] || 0)
  const end = Math.min(Number(range?.[2] || length - 1), length - 1)
  if (at > end) return new Response(null, { status: 416 })
  const headers = {
    ...cors,
    'Content-Type': 'audio/wav',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - at + 1),
    'Cache-Control': 'no-store'
  }
  if (range) headers['Content-Range'] = 'bytes ' + at + '-' + end + '/' + length
  const stream = new ReadableStream({
    pull(controller) {
      const bytes = Buffer.alloc(Math.min(65536, end - at + 1))
      if (at < wave.length) wave.copy(bytes, 0, at)
      at += bytes.length
      controller.enqueue(bytes)
      if (at > end) controller.close()
    }
  })
  return new Response(stream, { status: range ? 206 : 200, headers })
}

app.once('ready', () => {
  const register = protocol.handle.bind(protocol)
  protocol.handle = (scheme, callback) => {
    if (scheme !== 'light') return register(scheme, callback)
    register(scheme, handle)
    fixture.installed = true
  }
})
app.on('web-contents-created', (_, wc) => {
  if (
    wc.session === session.fromPartition('xm-player') ||
    wc.session === session.fromPartition('me-player')
  )
    wc.session.webRequest.onBeforeRequest((_, done) => done({ cancel: true }))
})
