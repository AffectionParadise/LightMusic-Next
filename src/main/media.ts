import { preferredAudio } from '../shared/quality'
import { join, extname, basename, dirname } from 'node:path'
import { manifest, segment } from '../services/hls'
import { Worker } from 'node:worker_threads'
import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'
import { stat, readFile, rename, unlink } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { net, protocol } from 'electron'
import type { Local, Prefs } from '../shared/model'
import { deliveredSource, qualityLabel, stream } from '../services/online'
import catalog from '../shared/catalog.json'
export function scan(roots: string[], prefs: Prefs, dir: string): Promise<Local[]> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./scan.js', import.meta.url), {
      workerData: { roots, recursive: prefs.recursive, minimum: prefs.minimum, dir }
    })
    w.once('message', resolve)
    w.once('error', reject)
    w.once('exit', (code) => {
      if (code) reject(Error('导入失败'))
    })
  })
}
export async function sidecar(path: string) {
  const stem = join(dirname(path), basename(path, extname(path)))
  for (const ext of ['.lml', '.lrc']) {
    try {
      const file = stem + ext
      if ((await stat(file)).size > 4000000) continue
      const buf = await readFile(file)
      if (buf[0] === 255 && buf[1] === 254) return new TextDecoder('utf-16le').decode(buf)
      if (buf[0] === 254 && buf[1] === 255) return new TextDecoder('utf-16be').decode(buf)
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buf)
      } catch {
        return new TextDecoder('gb18030').decode(buf)
      }
    } catch {
      continue
    }
  }
}
export function setupProtocol(
  root: string,
  cache: string,
  get: (id: string) => Local | undefined,
  art: (id: string) => string | undefined,
  prefs: () => Prefs,
  quality: (id: string, track: Local, label: string, via?: string) => void,
  watch?: (id: string, track: Local) => (e?: unknown, timeout?: boolean) => void
) {
  protocol.handle('light', async (req) => {
    const u = new URL(req.url),
      id = u.pathname.slice(1).split('/')[0]
    const headers = new Headers()
    const range = req.headers.get('range')
    if (range && /^bytes=\d*-\d*$/.test(range)) headers.set('Range', range)
    try {
      let file = ''
      // A separate local origin keeps Pixi and community scripts away from the
      // preload bridge. Only files emitted by the visualizer build are served.
      if (u.host === 'folia') {
        if (
          req.method !== 'GET' ||
          !/^\/(?:index\.html|nebbia-strokes\.json|assets\/[\w.-]+\.(?:js|css|woff2?|png|jpg|svg|webp|wasm))$/.test(
            u.pathname
          )
        )
          return new Response(null, { status: 404 })
        const dist = fileURLToPath(new URL('../folia/', import.meta.url))
        const response = await net.fetch(pathToFileURL(join(dist, u.pathname)).href)
        if (u.pathname !== '/index.html') return response
        const policy = new Headers(response.headers)
        policy.set(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: light://cover light://art; font-src 'self' data: blob:; connect-src 'self' data: blob: light://cover light://art; frame-src 'self' blob:; worker-src 'self' blob:; base-uri 'self' about:"
        )
        return new Response(response.body, { headers: policy })
      }
      if (u.host === 'art') {
        const url = art(id)
        if (!url) throw Error()
        const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(6000) })
        const mime = (r.headers.get('content-type') || '')
          .split(';')[0]
          .toLowerCase()
          .replace('image/jpg', 'image/jpeg')
        if (
          !r.ok ||
          !/^image\/(jpeg|png|webp|avif)$/.test(mime) ||
          Number(r.headers.get('content-length')) > 8388608
        ) {
          await r.body?.cancel()
          throw Error()
        }
        return new Response(r.body, {
          headers: { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*' }
        })
      }
      if (u.host === 'theme' && catalog.themes.some((t) => t.image === id))
        file = join(root, 'theme/images', id)
      if (u.host === 'theme' && /^[a-f0-9-]{36}\.png$/.test(id)) file = join(cache, '../themes', id)
      if (u.host === 'cover' && /^[a-f0-9]{64}\.(png|jpeg|webp|bmp|gif|avif)$/.test(id))
        file = join(cache, id)
      const t = get(id)
      if (u.host === 'hls' && t?.path && t.format === 'M3U8') {
        const token = u.pathname.split('/')[2]
        file = token === 'index.m3u8' ? t.path : segment(id, token) || ''
        if (!file) throw Error()
        if (extname(file).toLowerCase() === '.m3u8')
          return new Response(await manifest(id, file), {
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl', 'Access-Control-Allow-Origin': '*' }
          })
      }
      if (u.host === 'media' && t) {
        if (t.path) file = t.path
        else {
          const report = watch?.(id, t)
          const deadline = new AbortController()
          const timer = setTimeout(() => deadline.abort(), prefs().mediaTimeout * 1000)
          // Stop timing after the first response. A healthy stream can last hours.
          const r = await stream(
            t,
            headers.get('range'),
            AbortSignal.any([req.signal, deadline.signal]),
            t.video ? prefs().mvQuality : preferredAudio(prefs()),
            'play',
            true
          )
            .catch((e) => {
              if (!req.signal.aborted) report?.(e, deadline.signal.aborted)
              throw e
            })
            .finally(() => clearTimeout(timer))
          report?.()
          const source = deliveredSource(t, r)
          quality(id, t, qualityLabel(t, r), source === t.source ? undefined : source)
          const h = new Headers({
            'Access-Control-Allow-Origin': '*',
            'Content-Type': r.headers.get('content-type') || (t.video ? 'video/mp4' : 'audio/mpeg')
          })
          for (const k of ['content-range', 'content-length', 'accept-ranges'])
            if (r.headers.has(k)) h.set(k, r.headers.get(k)!)
          return new Response(r.body, { headers: h, status: r.status })
        }
      }
      if (u.host === 'pcm' && t?.path && /^[a-f0-9]{64}$/.test(id)) file = join(cache, id + '.wav')
      if (file) {
        if (u.host === 'media' || u.host === 'pcm' || u.host === 'hls') {
          const { size } = await stat(file)
          const m = headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/)
          const start = m ? (m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))) : 0
          const end = m?.[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1
          if (start > end || end >= size)
            return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
          const mime: Record<string, string> = {
            wav: 'audio/wav',
            mp3: 'audio/mpeg',
            flac: 'audio/flac',
            ogg: 'audio/ogg',
            opus: 'audio/ogg',
            m4a: 'audio/mp4',
            aac: 'audio/aac',
            mp4: 'video/mp4',
            m4v: 'video/mp4',
            webm: 'video/webm',
            ts: 'video/mp2t',
            m4s: 'video/mp4',
            vtt: 'text/vtt',
            mov: 'video/quicktime',
            mkv: 'video/x-matroska'
          }
          const h = new Headers({
            'Accept-Ranges': 'bytes',
            'Content-Length': String(end - start + 1),
            'Content-Type': mime[extname(file).slice(1).toLowerCase()] || 'application/octet-stream',
            'Access-Control-Allow-Origin': '*'
          })
          if (m) h.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
          return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
            headers: h,
            status: m ? 206 : 200
          })
        }
        const r = await net.fetch(pathToFileURL(file).href, { headers })
        const h = new Headers(r.headers)
        h.set('Access-Control-Allow-Origin', '*')
        return new Response(r.body, { status: r.status, headers: h })
      }
    } catch {
      return new Response(null, { status: 502 })
    }
    return new Response(null, { status: 404 })
  })
}
export async function convert(root: string, cache: string, t: Local) {
  if (!t?.path || t.format === 'M3U8' || !/^[a-f0-9]{64}$/.test(t.id) || process.platform !== 'win32')
    throw Error('格式不可用')
  const file = join(cache, t.id + '.wav'),
    tmp = join(cache, crypto.randomUUID() + '.wav')
  const gst = join(root, 'gstreamer'),
    bin = join(gst, 'bin')
  const uri = pathToFileURL(t.path).href
  const proc = spawn(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-q',
      'uridecodebin',
      'uri=' + uri,
      '!',
      'audioconvert',
      '!',
      'audioresample',
      '!',
      'audio/x-raw,format=S16LE,channels=2,rate=44100',
      '!',
      'wavenc',
      '!',
      'filesink',
      'location=' + basename(tmp)
    ],
    {
      cwd: cache,
      windowsHide: true,
      stdio: 'ignore',
      timeout: 60000,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_PLUGIN_PATH: '',
        GST_REGISTRY_FORK: 'no',
        GST_REGISTRY: join(cache, 'registry.bin'),
        GST_PLUGIN_SCANNER: join(gst, 'libexec/gstreamer-1.0/gst-plugin-scanner.exe')
      }
    }
  )
  const stop = () => proc.kill()
  process.once('exit', stop)
  try {
    await new Promise<void>((ok, fail) => {
      proc.on('error', fail)
      proc.on('exit', (code) => (code === 0 ? ok() : fail(Error('GStreamer 解码失败'))))
    })
    if ((await stat(tmp)).size < 45) throw Error('音频为空')
    await rename(tmp, file)
  } finally {
    process.removeListener('exit', stop)
    await unlink(tmp).catch(() => {})
  }
}
