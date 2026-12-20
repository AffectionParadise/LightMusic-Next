import { randomUUID, createHash } from 'node:crypto'
import { resolveMedia, NotAvailable } from './mediaSources'
import { responseBytes } from './remote'
import type { Local } from '../../shared/model'

const segments = new Map<string, { id: string; url: string }>()
export function releaseVideos() {
  segments.clear()
}
const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
function checkURL(url: URL, host: string, extension: string) {
  if (
    url.protocol !== 'https:' ||
    url.hostname !== host ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !url.pathname.endsWith(extension) ||
    url.href.length > 4096
  )
    throw new NotAvailable()
}
// Only public on-demand MPEG-TS playlists. Rebuild allowed tags so keys,
// nested playlists, adverts and signed remote links never reach hls.js.
function parseManifest(id: string, raw: string) {
  let duration = 0
  if (raw.length > 1048576) throw new NotAvailable()
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (lines.shift() !== '#EXTM3U' || lines.pop() !== '#EXT-X-ENDLIST') throw new NotAvailable()
  const pending = new Map<string, { id: string; url: string }>()
  const safe = ['#EXTM3U']
  let awaiting = false
  for (const line of lines) {
    if (!awaiting && /^#EXT-X-(?:VERSION|TARGETDURATION|MEDIA-SEQUENCE):\d{1,10}$/.test(line)) {
      safe.push(line)
    } else if (!awaiting && /^#EXTINF:\d{1,4}(?:\.\d+)?,\s*$/.test(line)) {
      safe.push(line)
      duration += Number(line.slice(8, line.indexOf(',')))
      awaiting = true
    } else {
      if (!awaiting || pending.size >= 2000) throw new NotAvailable()
      const u = URL.parse(line)
      if (!u) throw new NotAvailable()
      checkURL(u, 'video01.dmhmusic.com', '.ts')
      const key = randomUUID()
      pending.set(key, { id, url: u.href })
      safe.push('light://hls/' + id + '/' + key)
      awaiting = false
    }
  }
  if (awaiting || !pending.size) throw new NotAvailable()
  return { safe, pending, duration }
}

export async function qiParts(t: Local, url: URL, signal: AbortSignal) {
  checkURL(url, 'api-m3u8.dmhmusic.com', '.m3u8')
  const raw = await responseBytes(await fetch(url, { signal, redirect: 'error' }), 1048576)
  const { pending, duration } = parseManifest(t.id, raw.toString('utf8'))
  if (!duration || (t.duration > 0 && Math.abs(t.duration - duration) > Math.max(3, t.duration * 0.02)))
    throw new NotAvailable()
  const parts = Array.from(pending.values(), (ref) => async (task: AbortSignal) => {
    const r = await requestPart(ref.url, null, task)
    const b = await responseBytes(r, 32 * 1024 * 1024)
    if (
      !b.length ||
      b.length % 188 !== 0 ||
      b[0] !== 0x47 ||
      (r.headers.has('content-length') && b.length !== Number(r.headers.get('content-length')))
    )
      throw Error('incomplete')
    for (let i = 188; i < b.length; i += 188) if (b[i] !== 0x47) throw Error('incomplete')
    return b
  })
  // Bind offline checkpoints to the ordered, validated playlist, including
  // segment names and times. Never persist the signed manifest itself.
  // xcode rotates on every request. Ignore only this transport token in
  // the comparison, retaining every path, order, timing and other query.
  // Fetch each remaining segment with the new, unmodified provider URL.
  const stable = raw
    .toString('utf8')
    .split(/\r?\n/)
    .map((line) => {
      if (!line.trim().startsWith('https://')) return line.trim()
      const url = new URL(line.trim())
      url.searchParams.delete('xcode')
      return url.href
    })
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([t.id, stable]))
    .digest('hex')
  return { duration, parts, fingerprint }
}
export function qiManifest(id: string, raw: string) {
  const { safe, pending } = parseManifest(id, raw)
  for (const [key, value] of pending) {
    if (segments.size >= 6000) segments.delete(segments.keys().next().value!)
    segments.set(key, value)
  }
  return [...safe, '#EXT-X-ENDLIST', ''].join('\n')
}

export async function qiVideo(
  t: Local,
  token: string,
  quality: number,
  signal: AbortSignal,
  range: string | null = null
) {
  signal.throwIfAborted()
  if (t.source !== 'QI' || !t.video || t.path || !/^QI-MV-[a-f0-9]{64}$/.test(t.id))
    throw new NotAvailable()
  if (token === 'index.m3u8') {
    const url = new URL(await resolveMedia(t, signal, quality, 'play'))
    if (url.pathname.endsWith('.mp4')) return new Response(null, { status: 415, headers })
    checkURL(url, 'api-m3u8.dmhmusic.com', '.m3u8')
    const response = await fetch(url, { signal, redirect: 'error' })
    const raw = (await responseBytes(response)).toString('utf8')
    signal.throwIfAborted()
    return new Response(qiManifest(t.id, raw), {
      headers: { ...headers, 'Content-Type': 'application/vnd.apple.mpegurl' }
    })
  }
  const ref = segments.get(token)
  if (!ref || ref.id !== t.id) throw new NotAvailable()
  if (range && !/^bytes=\d+-\d*$/.test(range)) throw new NotAvailable()
  return requestPart(ref.url, range, signal)
}
async function requestPart(url: string, range: string | null, signal: AbortSignal) {
  const response = await fetch(url, {
    signal,
    redirect: 'error',
    headers: range ? { Range: range } : {}
  })
  if (
    (response.status !== 200 && !(range && response.status === 206)) ||
    !response.body ||
    !/^(video\/mp2t|application\/octet-stream)(;|$)/i.test(response.headers.get('content-type') || '')
  ) {
    await response.body?.cancel()
    throw new NotAvailable()
  }
  const result = new Headers({ ...headers, 'Content-Type': 'video/mp2t' })
  for (const key of ['content-range', 'content-length', 'accept-ranges'])
    if (response.headers.has(key)) result.set(key, response.headers.get(key)!)
  return new Response(response.body, { status: response.status, headers: result })
}
