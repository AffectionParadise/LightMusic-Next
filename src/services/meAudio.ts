import { randomUUID } from 'node:crypto'
import type { Local } from '../shared/model'
import { playbackRestricted } from '../shared/access'
import { body, field, json, obj, responseBytes } from './remote'
import { checkAccess, checkMediaPath, mediaHost, NotAvailable, type Purpose } from './mediaSources'

type Kind = 'aac' | 'mp3' | 'ts' | 'init' | 'm4s'
type Part = { url: string; kind: Kind; duration: number }
export type AudioList = { parts: Part[]; sequence: number; target: number }
type Choice = { url: string; format: string; playlist?: AudioList }
const mime = { mp3: 'audio/mpeg', aac: 'audio/aac', ts: 'video/mp2t', init: 'audio/mp4', m4s: 'audio/mp4' }
const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }

function address(raw: string, base: string) {
  const u = URL.parse(raw, base)
  if (!u || u.href.length > 4096 || u.hash || !mediaHost('ME', u)) throw new NotAvailable()
  checkMediaPath(u)
  return u
}

// Rebuild only finite on-demand audio lists. Never forward a remote directive,
// key, host, signed query or user-supplied URL to the renderer.
export function audioList(text: string, base: string, seconds: number): AudioList {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (lines.shift() !== '#EXTM3U') throw new NotAvailable('playlist')
  if (
    lines.some(
      (line) => /^#EXT-X-(?:SESSION-)?KEY:/i.test(line) && line.toUpperCase() !== '#EXT-X-KEY:METHOD=NONE'
    )
  )
    throw new NotAvailable('protected')
  if (lines.pop() !== '#EXT-X-ENDLIST') throw new NotAvailable('playlist')
  const parts: Part[] = []
  let sequence = 0,
    target = 0,
    pending = 0,
    duration = 0
  for (const line of lines) {
    if (
      line === '#EXT-X-KEY:METHOD=NONE' ||
      /^#EXT-X-(VERSION:\d{1,3}|PLAYLIST-TYPE:VOD|INDEPENDENT-SEGMENTS)$/.test(line)
    )
      continue
    if (/^#EXT-X-MEDIA-SEQUENCE:\d{1,12}$/.test(line) && !parts.length && !pending) {
      sequence = Number(line.split(':')[1])
      continue
    }
    if (/^#EXT-X-TARGETDURATION:\d{1,5}$/.test(line) && !parts.length && !pending) {
      target = Number(line.split(':')[1])
      continue
    }
    const map = /^#EXT-X-MAP:URI="([^"]+)"$/.exec(line)
    if (map && !parts.length && !pending) {
      const u = address(map[1], base)
      if (!/\.(mp4|m4a|m4s)$/i.test(u.pathname)) throw new NotAvailable('playlist')
      parts.push({ url: u.href, kind: 'init', duration: 0 })
      continue
    }
    const d = /^#EXTINF:(\d{1,4}(?:\.\d{1,12})?),.*$/.exec(line)
    if (d && !pending) {
      pending = Number(d[1])
      continue
    }
    if (!pending || line.startsWith('#') || parts.length >= 3000) throw new NotAvailable('playlist')
    const u = address(line, base)
    const kind = u.pathname.toLowerCase().match(/\.(aac|mp3|ts|m4s)$/)?.[1] as Kind | undefined
    if (
      !kind ||
      (kind === 'm4s') !== (parts[0]?.kind === 'init') ||
      (parts.length && kind !== 'm4s' && parts[0].kind !== kind)
    )
      throw new NotAvailable('playlist')
    parts.push({ url: u.href, kind, duration: pending })
    duration += pending
    target = Math.max(target, Math.ceil(pending))
    pending = 0
  }
  if (pending || !duration || !target || duration < seconds - Math.max(3, seconds * 0.02))
    throw new NotAvailable('playlist')
  return { parts, sequence, target }
}

let prepared = new WeakMap<Local, { quality: number; choice: Choice; until: number }>()
export async function meAudio(
  t: Local,
  quality: number,
  purpose: Purpose,
  signal: AbortSignal
): Promise<Choice> {
  signal.throwIfAborted()
  const id = String(t.remote?.id || '')
  const download = purpose === 'download'
  if (
    t.source !== 'ME' ||
    t.video ||
    !/^[1-9]\d{0,23}$/.test(id) ||
    playbackRestricted(t) ||
    (download && Number(t.remote?.download) === 0)
  )
    throw new NotAvailable()
  checkAccess(t.remote || {}, purpose)
  // Consume a direct URL once when hls.js hands playback back to HTMLMediaElement.
  const cached = prepared.get(t)
  prepared.delete(t)
  if (!download && cached && cached.quality === quality && cached.until > Date.now()) return cached.choice
  const reply = obj(json(await body('https://www.missevan.com/sound/getsound?soundid=' + id, signal)))
  const data = obj(field(reply, 'info', 'sound'))
  if (
    reply.success === false ||
    (data.id != null && String(data.id) !== id) ||
    (data.sound_id != null && String(data.sound_id) !== id) ||
    [data.is_paid, data.episode_vip, data.need_pay, data.pay_type, data.vip].some(
      (v) => Number(v || 0) !== 0
    ) ||
    (download && Number(data.download) !== 1)
  )
    throw new NotAvailable()
  checkAccess(data, purpose)
  const options = quality > 128000 ? [data.soundurl, data.soundurl_128] : [data.soundurl_128, data.soundurl]
  let failure: unknown
  for (const raw of new Set(options)) {
    if (!raw || typeof raw !== 'string') continue
    try {
      const u = address(raw.replace(/^http:/i, 'https:'), 'https://static.missevan.com/')
      if (!/\.m3u8$/i.test(u.pathname))
        return { url: u.href, format: u.pathname.match(/\.(mp3|m4a|flac|aac)$/i)?.[1].toLowerCase() || '' }
      const r = await fetch(u.href, { signal, redirect: 'error' })
      const text = (await responseBytes(r, 1024 * 1024)).toString('utf8')
      const playlist = audioList(text, u.href, t.duration)
      if (download && playlist.parts[0].kind === 'ts') throw new NotAvailable('playlist')
      return { url: u.href, format: 'm3u8', playlist }
    } catch (e) {
      signal.throwIfAborted()
      if (e instanceof Error && /^HTTP (401|402|403|429|451)$/.test(e.message)) throw e
      if (!(failure instanceof NotAvailable && failure.detail === 'protected')) failure = e
    }
  }
  throw failure || new NotAvailable()
}

async function readPart(part: Part, signal: AbortSignal) {
  signal.throwIfAborted()
  const r = await fetch(part.url, { signal, redirect: 'error' })
  if (r.status !== 200 || r.headers.has('content-range')) {
    await r.body?.cancel()
    throw Error(r.ok ? 'incomplete' : 'HTTP ' + r.status)
  }
  const bytes = await responseBytes(r, 16 * 1024 * 1024)
  const length = Number(r.headers.get('content-length'))
  if (!bytes.length || (length && !r.headers.has('content-encoding') && length !== bytes.length))
    throw Error('incomplete')
  const box = bytes.toString('ascii', 4, 8)
  const ok =
    part.kind === 'ts'
      ? bytes.length >= 188 && bytes.length % 188 === 0 && bytes[0] === 0x47
      : part.kind === 'init'
        ? box === 'ftyp' && bytes.includes('moov')
        : part.kind === 'm4s'
          ? ['styp', 'sidx', 'moof', 'emsg'].includes(box) &&
            bytes.includes('moof') &&
            bytes.includes('mdat')
          : bytes.length >= 4 &&
            (bytes.toString('ascii', 0, 3) === 'ID3' ||
              (bytes[0] === 255 &&
                (part.kind === 'aac' ? (bytes[1] & 0xf6) === 0xf0 : (bytes[1] & 0xe0) === 0xe0)))
  if (!ok) throw new NotAvailable('playlist')
  if (
    (part.kind === 'init' || part.kind === 'm4s') &&
    ['pssh', 'senc', 'encv', 'enca'].some((tag) => bytes.includes(tag))
  )
    throw new NotAvailable('protected')
  return bytes
}

// Only byte-concatenable audio containers can be saved as a single local file.
// MPEG-TS playback stays with the HLS decoder and never becomes a fake MP3.
export async function audioFile(
  list: AudioList,
  range: string | null,
  signal: AbortSignal,
  download: boolean
) {
  const first = list.parts[0]
  if (first.kind === 'ts' || (download && range)) throw new NotAvailable('playlist')
  const controller = new AbortController()
  const task = AbortSignal.any([signal, controller.signal])
  const bytes = await readPart(first, task)
  let index = 0
  const stream = new ReadableStream<Uint8Array>(
    {
      async pull(c) {
        const part = list.parts[index]
        c.enqueue(index === 0 ? bytes : await readPart(part, task))
        if (++index === list.parts.length) c.close()
      },
      cancel() {
        controller.abort()
      }
    },
    { highWaterMark: 0 }
  )
  // Segment lengths are unknown before transfer. A server may ignore Range
  // and send 200. Seeking during playback uses the separate manifest route.
  return new Response(stream, { headers: { ...headers, 'Content-Type': mime[first.kind] } })
}

const parts = new Map<string, { owner: Local; part: Part }>()
let generation = 0
export function releaseAudioLists() {
  generation++
  prepared = new WeakMap()
  parts.clear()
}
export async function meHls(t: Local, token: string, quality: number, signal: AbortSignal) {
  const session = generation
  if (token !== 'index.m3u8') {
    const ref = parts.get(token)
    if (!ref || ref.owner !== t) throw new NotAvailable()
    const data = await readPart(ref.part, signal)
    if (session !== generation) throw new NotAvailable()
    return new Response(new Uint8Array(data), {
      headers: { ...headers, 'Content-Type': mime[ref.part.kind] }
    })
  }
  const choice = await meAudio(t, quality, 'play', signal)
  signal.throwIfAborted()
  if (session !== generation) throw new NotAvailable()
  const list = choice.playlist
  if (!list) {
    prepared.set(t, { choice, quality, until: Date.now() + 10000 })
    return new Response(null, { status: 415, headers })
  }
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    '#EXT-X-TARGETDURATION:' + list.target,
    '#EXT-X-MEDIA-SEQUENCE:' + list.sequence
  ]
  for (const part of list.parts) {
    if (parts.size >= 6000) parts.delete(parts.keys().next().value!)
    const key = randomUUID()
    parts.set(key, { owner: t, part })
    const url = 'light://hls/' + t.id + '/' + key
    if (part.kind === 'init') lines.push('#EXT-X-MAP:URI="' + url + '"')
    else lines.push('#EXTINF:' + part.duration + ',', url)
  }
  return new Response([...lines, '#EXT-X-ENDLIST', ''].join('\n'), {
    headers: { ...headers, 'Content-Type': 'application/vnd.apple.mpegurl' }
  })
}
