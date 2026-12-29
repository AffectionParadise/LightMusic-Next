import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { connect as secureSocket } from 'node:tls'
import { Readable } from 'node:stream'
import { z } from 'zod'
import { validProxy } from '../../shared/keys'
import type { Local } from '../../shared/model'
import type { AudioLevel } from '../../shared/quality'
import { mediaHost } from '../media/mediaPolicy'
import { checkCatalogue, checkMediaPath } from '../media/mediaSources'

export const providers: Record<string, string> = { NC: 'wy', QQ: 'tx', KG: 'kg', KW: 'kw', MG: 'mg', QS: 'qs' }
const tiers = ['128k', '320k', 'flac', 'flac24bit']
export const supported = z.record(
  z.string(),
  z.object({
    type: z.literal('music'),
    actions: z.array(z.string()),
    qualitys: z.array(z.string())
  })
)
export function capabilities(value: unknown) {
  // 无关扩展（如本地歌词提供方）结构可能不同，仅校验可请求的来源。
  const raw = z.record(z.string(), z.unknown()).parse(value)
  const sources: Record<string, string[]> = {}
  for (const key of Object.values(providers)) {
    const source = supported.valueType.safeParse(raw[key]).data
    if (!source?.actions.includes('musicUrl')) continue
    const choices = tiers.filter((q) => source.qualitys.includes(q))
    if (choices.length) sources[key] = choices
  }
  if (!Object.keys(sources).length) throw new LxImportError('providers')
  return sources
}

export function musicQuery(track: Local, quality: AudioLevel, sources: Record<string, string[]>) {
  const source = providers[track.source || ''],
    r = track.remote
  if (!source || !sources[source] || !r?.id || track.path || track.video) return
  checkCatalogue(track, 'play')
  const rank =
    quality === 128000 || quality === 192000 ? 0 : quality === 320000 ? 1 : quality === 999000 ? 2 : 3
  const available = sources[source]
  const candidates = tiers.slice(0, rank + 1).reverse().filter((q) => available.includes(q))
  const hashes: Record<string, unknown> = { flac24bit: r.hrHash, flac: r.sqHash, '320k': r.hqHash }
  // 有分档哈希时优先传递可对应的最高版本，避免把原始哈希当作高解析版本交给脚本。
  const matched = source === 'kg' && candidates.find((q) => hashes[q])
  const type = matched || candidates[0] || available[0]
  if (!type) return
  const hash = hashes[type] || r.hash
  const id = String(r.id)
  const musicInfo = {
    source,
    songmid: String(r.mid || r.songmid || id),
    ...(source === 'tx' && r.mediaMid
      ? { strMediaMid: String(r.mediaMid), mediaMid: String(r.mediaMid) }
      : {}),
    ...(source === 'mg' && r.contentId ? { contentId: String(r.contentId) } : {}),
    duration: track.duration,
    ...(source === 'kg' ? {
      baseHash: r.hash ? String(r.hash) : undefined,
      hash320: r.hqHash ? String(r.hqHash) : undefined,
      hashSq: r.sqHash ? String(r.sqHash) : undefined,
      mixsongid: /^\d+$/.test(id) ? id : undefined
    } : {}),
    ...(source === 'mg' && r.songId ? { miguSongId: String(r.songId) } : {}),
    songId: source === 'tx' && r.songId ? String(r.songId) : id,
    hash: hash ? String(hash) : undefined,
    name: track.title,
    singer: track.artist,
    albumName: track.album,
    albumId: String(r.releaseId || track.releaseId || ''),
    copyrightId: source === 'mg' ? id : undefined,
    interval:
      Math.floor(track.duration / 60) + ':' + String(Math.floor(track.duration % 60)).padStart(2, '0'),
    types: available.map((type) => ({ type })),
    _types: Object.fromEntries(
      available.map((t) => [
        t,
        { type: t, ...(source === 'kg' && hash && t === type ? { hash: String(hash) } : {}) }
      ])
    )
  }
  return { source, action: 'musicUrl', info: { type, musicInfo } }
}

// 公网 IP 字面量和固定的 DNS 结果须通过相同的网络限制检查。
export function publicAddress(address: string) {
  if (isIP(address) !== 4) return false
  const [a, b, c] = address.split('.').map(Number)
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    address === '168.63.129.16' ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
}
type NetworkScope = 'script' | 'playback'
export function publicUrl(raw: string, scope: NetworkScope = 'script') {
  const u = new URL(raw)
  const playback = scope === 'playback'
  const ip = isIP(u.hostname)
  if (
    (u.protocol !== 'https:' && !(playback && u.protocol === 'http:')) ||
    u.port ||
    u.username ||
    u.password ||
    !u.hostname.includes('.') ||
    u.hostname.includes(':') ||
    (ip && (!playback || !publicAddress(u.hostname))) ||
    /\.(local|localhost|internal|home|lan)\.?$/i.test(u.hostname)
  )
    throw Error('Blocked LX address')
  return u
}

const optionsSchema = z.object({
  method: z.string().default('GET'),
  headers: z.record(z.string(), z.string().max(4096)).default({}),
  body: z.unknown().optional(),
  form: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional()
})
// CONNECT 仅连接已检查的地址，禁止代理再次解析 DNS。TLS 验证、SNI 和 Host 头仍用原主机名。
function proxySocket(proxy: string, address: string, signal: AbortSignal) {
  const failed = () => Object.assign(new Error('Proxy unavailable'), { code: 'EPROXY' })
  if (!validProxy(proxy)) throw failed()
  const url = new URL(proxy)
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest
  const target = address + ':443'
  return new Promise<import('node:stream').Duplex>((resolve, reject) => {
    const tunnel = request(url, {
      method: 'CONNECT',
      path: target,
      headers: { Host: target },
      agent: false,
      signal
    })
    tunnel.once('error', () => reject(signal.aborted ? signal.reason : failed()))
    tunnel.once('connect', (response, socket, head) => {
      if (signal.aborted || response.statusCode !== 200 || head.length) {
        socket.destroy()
        reject(signal.aborted ? signal.reason : failed())
      } else resolve(socket)
    })
    tunnel.end()
  })
}

async function open(
  u: URL,
  signal: AbortSignal,
  method: string,
  headers: Record<string, string>,
  body?: string,
  proxy = ''
) {
  signal.throwIfAborted()
  // DNS 查询原生不支持 AbortSignal。
  const address =
    isIP(u.hostname) === 4
      ? u.hostname
      : await new Promise<string>((resolve, reject) => {
          const stop = () => reject(signal.reason)
          signal.addEventListener('abort', stop, { once: true })
          lookup(u.hostname, { family: 4 })
            .then((result) => resolve(result.address), reject)
            .finally(() => signal.removeEventListener('abort', stop))
        })
  if (!publicAddress(address)) throw new LxImportError('address')
  signal.throwIfAborted()
  const request = u.protocol === 'http:' ? httpRequest : httpsRequest
  const tunnel = proxy ? await proxySocket(proxy, address, signal) : undefined
  if (signal.aborted) {
    tunnel?.destroy()
    throw signal.reason
  }
  const req = request(u, {
    ...(tunnel
      ? {
          // 缺少 Agent 时 ClientRequest 会给 HTTPS 的 Host 头追加 :80。
          defaultPort: 443,
          createConnection: () => secureSocket({ socket: tunnel, servername: u.hostname })
        }
      : { agent: false as const }),
    method,
    headers,
    signal,
    family: 4,
    lookup: (_host, _options, cb) => cb(null, address, 4)
  })
  const response = new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
    req.once('response', resolve)
    req.once('error', reject)
  })
  req.end(body)
  return response
}

// 其他调用方与 LX 共用固定的公网 DNS 结果和 HTTPS 检查。
export function publicGet(raw: string, signal: AbortSignal, proxy = '') {
  const headers = { 'User-Agent': 'LightMusic', 'Accept-Encoding': 'identity' }
  return open(publicUrl(raw), signal, 'GET', headers, undefined, proxy)
}
export const lxMaxBytes = 1024 * 1024
export class LxImportError extends Error {
  constructor(
    readonly code:
      | 'network'
      | 'address'
      | 'download'
      | 'size'
      | 'html'
      | 'format'
      | 'script'
      | 'timeout'
      | 'providers'
      | 'storage'
      | 'checksum'
      | 'subscription',
    readonly status?: number
  ) {
    super(code)
  }
}

async function readLimited(res: import('node:http').IncomingMessage, method = 'GET', max = lxMaxBytes) {
  if (method !== 'HEAD' && Number(res.headers['content-length']) > max) {
    res.destroy()
    throw new LxImportError('size')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of res) {
    size += chunk.length
    if (size > max) throw new LxImportError('size')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

// 兼容复制 GitHub 原始文件链接时常带的 Markdown 转义。
export function lxScriptUrl(input: string) {
  const raw = input.trim().replace(/\\([:.])/g, '$1')
  try {
    if (raw.length > 8192 || !/^https:\/\/[^/]/i.test(raw) || /[\s\\]/.test(raw)) throw Error()
    return publicUrl(raw)
  } catch {
    throw new LxImportError('address')
  }
}

export async function downloadLxScript(input: string, signal: AbortSignal, max = lxMaxBytes) {
  let url = lxScriptUrl(input)
  for (let hop = 0; hop < 4; hop++) {
    const res = await open(url, signal, 'GET', {
      Accept: url.hostname === 'api.github.com' && url.pathname.includes('/contents/')
        ? 'application/vnd.github.raw+json'
        : 'application/javascript, text/javascript, text/plain, */*',
      'Accept-Encoding': 'identity',
      'User-Agent': 'LightMusic'
    })
    const status = res.statusCode || 0
    if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
      res.destroy()
      url = lxScriptUrl(new URL(res.headers.location, url).href)
      continue
    }
    if (status !== 200) {
      res.destroy()
      throw new LxImportError('download', status)
    }
    if (/^(text\/html|application\/xhtml\+xml)\b/i.test(res.headers['content-type'] || '')) {
      res.destroy()
      throw new LxImportError('html')
    }
    return { bytes: await readLimited(res, 'GET', max), name: url.pathname.split('/').pop() || 'source.js' }
  }
  throw new LxImportError('download')
}

export async function lxRequest(
  raw: string,
  options: unknown,
  signal: AbortSignal,
  scope: NetworkScope = 'playback'
) {
  const url = publicUrl(raw, scope)
  const opts = optionsSchema.parse(options)
  const method = opts.method.toUpperCase()
  if (!['GET', 'POST', 'HEAD'].includes(method)) throw Error('Invalid method')
  const headers: Record<string, string> = {}
  for (const [k, v] of Object.entries(opts.headers))
    if (/^(accept|content-type|user-agent|referer|authorization|ver|source-ver|tag|x-[a-z0-9-]+)$/i.test(k))
      headers[k.toLowerCase()] = v
  let body: string | undefined
  if (method === 'POST') {
    if (opts.form) {
      body = new URLSearchParams(Object.entries(opts.form).map(([k, v]) => [k, String(v)])).toString()
      headers['content-type'] = 'application/x-www-form-urlencoded'
    } else if (typeof opts.body === 'string') body = opts.body
    else if (opts.body !== undefined) {
      body = JSON.stringify(opts.body)
      headers['content-type'] ||= 'application/json'
    }
  }
  if (body && Buffer.byteLength(body) > 262144) throw Error('Large body')
  headers.accept ||= '*/*'
  if (url.protocol === 'http:') delete headers.authorization
  const res = await open(url, signal, method, headers, body)
  const text = (await readLimited(res, method)).toString('utf8')
  let value: unknown = text
  try {
    value = JSON.parse(text)
  } catch {
    /* 文本响应。 */
  }
  return { statusCode: res.statusCode, statusMessage: res.statusMessage, headers: res.headers, body: value }
}

export async function lxAudio(url: string, range: string | null, signal: AbortSignal, source?: string) {
  for (let hop = 0; hop < 4; hop++) {
    const target = publicUrl(url, 'playback')
    checkMediaPath(target)
    const res = await open(target, signal, 'GET', range ? { Range: range } : {})
    const status = res.statusCode || 0
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy()
      url = new URL(res.headers.location, url).href
      continue
    }
    const type = res.headers['content-type'] || ''
    // 酷狗同一完整文件的两个节点可分别返回音频类型和通用二进制类型。
    // 后者仅允许官方 HTTPS 主机，调用方仍须验证文件头或已确认版本。
    const binary =
      source === 'KG' &&
      mediaHost('KG', target) &&
      /^application\/octet-stream(?:\s*;|$)/i.test(type) &&
      !res.headers['content-encoding']
    if (
      ![200, 206].includes(status) ||
      (!binary && !/^audio\/(flac|x-flac|mpeg|mp3|mp4|aac|ogg|wav)(;|$)/i.test(type))
    ) {
      res.destroy()
      if (status === 404 || status === 410) throw Error('HTTP ' + status)
      throw Error('Invalid audio response')
    }
    const headers = new Headers({ 'Content-Type': type })
    for (const key of ['content-length', 'content-range', 'accept-ranges']) {
      const value = res.headers[key]
      if (typeof value === 'string') headers.set(key, value)
    }
    return new Response(Readable.toWeb(res) as ReadableStream, { status, headers })
  }
  throw Error('Too many redirects')
}
