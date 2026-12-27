// Serve the verification page and only its four named clips. No uploads or directory listing.
import { randomUUID } from 'node:crypto'
import { constants, existsSync, lstatSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const self = fileURLToPath(import.meta.url)
const here = dirname(self)
const html = 'lyrics-preview.html'
const files = new Set(['line.mp4', 'duet.mp4', 'words.mp4', 'sync.mp4'])

export function byteRange(range, size) {
  if (range === undefined) return { start: 0, end: size - 1 }
  const m = /^bytes=(\d*)-(\d*)$/i.exec(range)
  if (!m || (!m[1] && !m[2])) return null
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  return start <= end && start < size ? { start, end } : null
}

function checkHost(host) {
  if (host === '127.0.0.1') return
  const addresses = Object.values(networkInterfaces()).flat()
  if (
    !/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host) ||
    !addresses.some((a) => a.family === 'IPv4' && !a.internal && a.address === host)
  )
    throw new Error('请指定这台电脑的局域网 IPv4 地址，或省略 --host 仅限本机访问。')
}

export function createPreview({ host = '127.0.0.1', clips, page } = {}) {
  checkHost(host)
  const entry =
    page || (existsSync(join(here, html)) ? join(here, html) : join(here, '../docs/guides', html))
  const folder = clips || join(dirname(entry), 'clips')
  const prefix = '/' + randomUUID() + '/'
  const server = createServer(async (req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    )
    const fail = (status) => {
      res.writeHead(status)
      res.end()
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD')
      return fail(405)
    }
    const url = req.url.split('?')[0]
    if (!url.startsWith(prefix)) return fail(404)
    const key = url.slice(prefix.length)
    const name = key.startsWith('clips/') ? key.slice(6) : ''
    if (key && !files.has(name)) return fail(404)
    const path = name ? join(folder, name) : entry
    let file
    try {
      if (!lstatSync(path).isFile()) return fail(404)
      file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
      const stat = await file.stat()
      if (!stat.isFile() || !stat.size) return fail(404)
      const range = req.headers.range
      const span = byteRange(range, stat.size)
      res.setHeader('Accept-Ranges', 'bytes')
      if (!span) {
        res.setHeader('Content-Range', 'bytes */' + stat.size)
        return fail(416)
      }
      const { start, end } = span
      if (range) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + stat.size)
      res.setHeader('Content-Type', name ? 'video/mp4' : 'text/html; charset=utf-8')
      res.setHeader('Content-Length', end - start + 1)
      res.writeHead(range ? 206 : 200)
      if (req.method === 'HEAD') return res.end()
      await pipeline(file.createReadStream({ start, end, autoClose: false }), res)
    } catch {
      if (!res.headersSent) fail(404)
      else res.destroy()
    } finally {
      await file?.close()
    }
  })
  return { server, prefix, host }
}

if (process.argv[1] && resolve(process.argv[1]) === self) {
  const { values } = parseArgs({ options: { host: { type: 'string' }, clips: { type: 'string' } } })
  const { server, host, prefix } = createPreview(values)
  server.on('error', (err) => {
    console.error('无法启动预览服务，请检查本机地址和端口。', err.code)
    process.exitCode = 1
  })
  server.listen(0, host, () => {
    console.log('请在浏览器中打开 http://' + host + ':' + server.address().port + prefix)
    console.log(host === '127.0.0.1' ? '仅限本机。' : '仅在可信局域网使用，请勿分享临时地址。')
    console.log('按 Ctrl+C 停止服务。')
  })
}
