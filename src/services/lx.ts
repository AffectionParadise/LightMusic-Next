import { request } from 'node:https'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { Readable } from 'node:stream'
import { z } from 'zod'
import type { Local } from '../shared/model'
import type { AudioLevel } from '../shared/quality'
import { checkAccess, validatedUrl } from './mediaSources'

export const providers: Record<string, string> = { NC: 'wy', QQ: 'tx', KG: 'kg', KW: 'kw', MG: 'mg' }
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
  const raw = supported.parse(value)
  const sources: Record<string, string[]> = {}
  for (const key of Object.values(providers)) {
    const source = raw[key]
    if (!source?.actions.includes('musicUrl')) continue
    const choices = tiers.filter((q) => source.qualitys.includes(q))
    if (choices.length) sources[key] = choices
  }
  if (!Object.keys(sources).length) throw Error('No musicUrl provider')
  return sources
}

export function musicQuery(track: Local, quality: AudioLevel, sources: Record<string, string[]>) {
  const source = providers[track.source || ''],
    r = track.remote
  if (
    !source ||
    !sources[source] ||
    !r?.id ||
    track.path ||
    track.video ||
    track.restricted ||
    Number(r.payType) > 0 ||
    [1, 4].includes(Number(r.fee))
  )
    return
  checkAccess(r, 'play')
  const rank =
    quality === 128000 || quality === 192000 ? 0 : quality === 320000 ? 1 : quality === 999000 ? 2 : 3
  const type =
    tiers
      .slice(0, rank + 1)
      .reverse()
      .find((q) => sources[source].includes(q)) || sources[source][0]
  const hash =
    ({ flac24bit: r.hrHash, flac: r.sqHash, '320k': r.hqHash } as Record<string, unknown>)[type] || r.hash
  const id = String(r.id)
  const musicInfo = {
    source,
    songmid: String(r.mid || r.songmid || id),
    songId: id,
    hash: hash ? String(hash) : undefined,
    name: track.title,
    singer: track.artist,
    albumName: track.album,
    albumId: String(r.releaseId || track.releaseId || ''),
    copyrightId: source === 'mg' ? id : undefined,
    interval:
      Math.floor(track.duration / 60) + ':' + String(Math.floor(track.duration % 60)).padStart(2, '0'),
    types: sources[source].map((type) => ({ type }))
  }
  return { source, action: 'musicUrl', info: { type, musicInfo } }
}

// Restrict every hop to an ordinary public HTTPS origin, including the actual
// socket address. Pin the lookup result while keeping TLS verification and SNI.
export function publicAddress(address: string) {
  if (isIP(address) !== 4) return false
  const [a, b, c] = address.split('.').map(Number)
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
}
export function publicUrl(raw: string) {
  const u = new URL(raw)
  if (
    u.protocol !== 'https:' ||
    u.port ||
    u.username ||
    u.password ||
    !u.hostname.includes('.') ||
    isIP(u.hostname) ||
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
async function open(
  raw: string,
  signal: AbortSignal,
  method: string,
  headers: Record<string, string>,
  body?: string
) {
  const u = publicUrl(raw)
  const { address } = await lookup(u.hostname, { family: 4 })
  if (!publicAddress(address)) throw Error('Blocked LX network')
  signal.throwIfAborted()
  const req = request(u, {
    agent: false,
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

export async function lxRequest(raw: string, options: unknown, signal: AbortSignal) {
  const opts = optionsSchema.parse(options)
  const method = opts.method.toUpperCase()
  if (!['GET', 'POST', 'HEAD'].includes(method)) throw Error('Invalid method')
  const headers: Record<string, string> = {}
  for (const [k, v] of Object.entries(opts.headers))
    if (/^(accept|content-type|user-agent|referer|authorization|x-[a-z0-9-]+)$/i.test(k))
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
  const res = await open(raw, signal, method, headers, body)
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of res) {
    size += chunk.length
    if (size > 1048576) throw Error('Large response')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  let value: unknown = text
  try {
    value = JSON.parse(text)
  } catch {
    /* text response */
  }
  return { statusCode: res.statusCode, statusMessage: res.statusMessage, headers: res.headers, body: value }
}

export async function lxAudio(url: string, range: string | null, signal: AbortSignal) {
  for (let hop = 0; hop < 4; hop++) {
    const res = await open(validatedUrl(url), signal, 'GET', range ? { Range: range } : {})
    const status = res.statusCode || 0
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy()
      url = new URL(res.headers.location, url).href
      continue
    }
    const type = res.headers['content-type'] || ''
    if (
      ![200, 206].includes(status) ||
      !/^audio\/(flac|x-flac|mpeg|mp3|mp4|aac|ogg|wav)(;|$)/i.test(type)
    ) {
      res.destroy()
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
