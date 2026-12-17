import { setTimeout as delay } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import type { Local } from '../../shared/model'
import { catalogueHint, offFlag, playbackRestricted } from '../../shared/access'
import { body, field, json, obj, responseBytes, rowsOf } from './remote'
import { checkDashAccess, dashHeader, dashList } from './meDash'
import {
  checkCatalogue,
  checkAccess,
  checkMediaPath,
  mediaHost,
  NotAvailable,
  type Purpose
} from './mediaSources'

type Kind = 'aac' | 'mp3' | 'ts' | 'init' | 'm4s'
type ByteRange = { start: number; end: number; total?: number }
type Part = { url: string; kind: Kind; duration: number; range?: ByteRange }
export type AudioList = { parts: Part[]; sequence: number; target: number }
type Choice = { url: string; format: string; playlist?: AudioList; backups?: string[]; dash?: boolean }
const mime = { mp3: 'audio/mpeg', aac: 'audio/aac', ts: 'video/mp2t', init: 'audio/mp4', m4s: 'audio/mp4' }
const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }

function address(raw: string, base: string) {
  const u = URL.parse(raw, base)
  if (!u || u.href.length > 4096 || u.hash || !mediaHost('ME', u)) throw new NotAvailable()
  checkMediaPath(u)
  return u
}

function partRange(value: string, url: string, previous?: Part): ByteRange {
  const match = /^(\d{1,9})(?:@(\d{1,16}))?$/.exec(value)
  if (!match) throw new NotAvailable('playlist')
  const size = Number(match[1])
  // An omitted offset only continues the previous media segment on the very same resource.
  const start =
    match[2] != null
      ? Number(match[2])
      : previous?.url === url && previous.kind !== 'init' && previous.range
        ? previous.range.end + 1
        : NaN
  const end = start + size - 1
  if (!size || size > 16 * 1024 * 1024 || !Number.isSafeInteger(start) || !Number.isSafeInteger(end))
    throw new NotAvailable('playlist')
  return { start, end }
}

function protectedDirective(line: string) {
  return /^#EXT-X-(?:SESSION-)?KEY:/i.test(line) && line.toUpperCase() !== '#EXT-X-KEY:METHOD=NONE'
}

// Long programmes can have multi-megabyte manifests. Detect protection even
// when the server ignores Range, without buffering an entire protected list.
async function manifestText(response: Response) {
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw Error('HTTP ' + response.status)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const limit = 1024 * 1024
  let text = '',
    bytes = 0,
    pending = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      const chunk = decoder.decode(value.subarray(0, limit - bytes), { stream: true })
      const lines = (pending + chunk).split('\n')
      pending = lines.pop()!
      if (lines.some((line) => protectedDirective(line.trim()))) throw new NotAvailable('protected')
      bytes += value.byteLength
      if (bytes > limit) throw Error('size')
      text += chunk
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// Rebuild only finite on-demand audio lists. Never forward a remote directive,
// key, host, signed query or user-supplied URL to the renderer.
export function audioList(text: string, base: string, seconds: number): AudioList {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((line) => line && (!line.startsWith('#') || /^#EXT/i.test(line)))
  if (lines.shift() !== '#EXTM3U') throw new NotAvailable('playlist')
  if (lines.some(protectedDirective)) throw new NotAvailable('protected')
  if (lines.pop() !== '#EXT-X-ENDLIST') throw new NotAvailable('playlist')
  const parts: Part[] = []
  let span: string | undefined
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
    const map = /^#EXT-X-MAP:URI="([^"]+)"(?:,BYTERANGE="([^"]+)")?$/.exec(line)
    if (map && !parts.length && !pending) {
      const u = address(map[1], base)
      if (!/\.(mp4|m4a|m4s)$/i.test(u.pathname)) throw new NotAvailable('playlist')
      const range = map[2] ? partRange(map[2], u.href) : undefined
      parts.push({ url: u.href, kind: 'init', duration: 0, range })
      continue
    }
    // RFC 8216bis bitrate hints describe the following media. They do not
    // change the resource URL, range, initialization or encryption state.
    if (/^#EXT-X-BITRATE:\d{1,9}$/.test(line)) continue
    const d = /^#EXTINF:(\d{1,4}(?:\.\d{1,18})?),.*$/.exec(line)
    if (d && !pending) {
      pending = Number(d[1])
      continue
    }
    if (pending && !span && line.startsWith('#EXT-X-BYTERANGE:')) {
      span = line.slice('#EXT-X-BYTERANGE:'.length)
      if (!span) throw new NotAvailable('playlist')
      continue
    }
    if (!pending || line.startsWith('#') || parts.length >= 3000) throw new NotAvailable('playlist')
    const u = address(line, base)
    const range = span ? partRange(span, u.href, parts.at(-1)) : undefined
    span = undefined
    const kind =
      range && parts[0]?.kind === 'init' && /\.(mp4|m4a)$/i.test(u.pathname)
        ? 'm4s'
        : (u.pathname.toLowerCase().match(/\.(aac|mp3|ts|m4s)$/)?.[1] as Kind | undefined)
    if (
      !kind ||
      (kind === 'm4s') !== (parts[0]?.kind === 'init') ||
      (parts.length && kind !== 'm4s' && parts[0].kind !== kind)
    )
      throw new NotAvailable('playlist')
    parts.push({ url: u.href, kind, duration: pending, range })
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
    (playbackRestricted(t) && !catalogueHint(t)) ||
    (download && Number(t.remote?.download) === 0)
  )
    throw new NotAvailable()
  checkCatalogue(t, purpose)
  // Consume a direct URL once when hls.js hands playback back to HTMLMediaElement.
  const cached = prepared.get(t)
  prepared.delete(t)
  if (!download && cached && cached.quality === quality && cached.until > Date.now()) return cached.choice
  const reply = obj(json(await body('https://www.missevan.com/sound/getsound?soundid=' + id, signal)))
  const data = obj(field(reply, 'info', 'sound'))
  const access = [data.is_paid, data.episode_vip, data.need_pay, data.pay_type, data.vip]
  if (
    reply.success === false ||
    (catalogueHint(t) && !access.some(offFlag)) ||
    (data.id != null && String(data.id) !== id) ||
    (data.sound_id != null && String(data.sound_id) !== id)
  )
    throw new NotAvailable()
  if (access.some((v) => v != null && v !== '' && !offFlag(v))) throw new NotAvailable('programme-access')
  if (download && Number(data.download) !== 1) throw new NotAvailable('audio-download')
  checkAccess(data, purpose)
  const options = quality > 128000 ? [data.soundurl, data.soundurl_128] : [data.soundurl_128, data.soundurl]
  let failure: unknown
  function failed(error: unknown) {
    signal.throwIfAborted()
    if (error instanceof Error && /^HTTP (401|402|403|429|451)$/.test(error.message)) throw error
    if (!(failure instanceof NotAvailable && failure.detail === 'protected')) failure = error
  }
  let direct: Choice | undefined
  for (const raw of new Set(options)) {
    if (!raw || typeof raw !== 'string') continue
    try {
      const u = address(raw.replace(/^http:/i, 'https:'), 'https://static.missevan.com/')
      if (!/\.m3u8$/i.test(u.pathname)) {
        if (!direct)
          direct = {
            url: u.href,
            format: u.pathname.match(/\.(mp3|m4a|flac|aac)$/i)?.[1].toLowerCase() || ''
          }
        else if (!download && u.href !== direct.url) direct.backups = [u.href]
        continue
      }
      if (direct) break
      const r = await fetch(u.href, { signal, redirect: 'error' })
      const text = await manifestText(r)
      const playlist = audioList(text, u.href, t.duration)
      if (download && playlist.parts[0].kind === 'ts') throw new NotAvailable('playlist')
      return { url: u.href, format: 'm3u8', playlist }
    } catch (e) {
      failed(e)
    }
  }
  if (direct) return direct
  // Some responses also describe standalone fMP4 renditions. Only a validated
  // clear audio track is eligible for the mixer; never use this for downloads.
  const dash = obj(data.dash)
  const tracks = rowsOf(dash.audio).slice(0, 8)
  if (!download && tracks.length && String(data.id ?? data.sound_id) === id) {
    checkDashAccess(data)
    checkDashAccess(dash)
    const prefer = quality < 128000 ? 64 : 128
    tracks.sort((a, b) => Number(Number(b.id) === prefer) - Number(Number(a.id) === prefer))
    for (const audio of tracks) {
      try {
        const header = dashHeader(audio)
        const range = { start: 0, end: header.end, total: header.size }
        const bytes = await readPart({ url: header.url, kind: 'init', range, duration: 0 }, signal)
        const playlist = dashList(
          header,
          bytes,
          data.duration == null ? t.duration : Number(data.duration) / 1000
        )
        return { url: header.url, format: 'm3u8', playlist, dash: true }
      } catch (e) {
        failed(e)
      }
    }
  }
  throw failure || new NotAvailable()
}

async function readPart(part: Part, signal: AbortSignal, limit = 16 * 1024 * 1024) {
  signal.throwIfAborted()
  const range = part.range
  const size = range && range.end - range.start + 1
  if (size && size > limit) throw Error('size')
  const r = await fetch(part.url, {
    signal,
    redirect: 'error',
    headers: range
      ? { Range: 'bytes=' + range.start + '-' + range.end, 'Accept-Encoding': 'identity' }
      : undefined
  })
  const returned = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range') || '')
  const valid = range
    ? r.status === 206 &&
      returned &&
      Number(returned[1]) === range.start &&
      Number(returned[2]) === range.end &&
      Number.isSafeInteger(Number(returned[3])) &&
      Number(returned[3]) > range.end &&
      (range.total == null || Number(returned[3]) === range.total) &&
      (!r.headers.has('content-encoding') || r.headers.get('content-encoding') === 'identity')
    : r.status === 200 && !r.headers.has('content-range')
  if (!valid) {
    await r.body?.cancel()
    throw Error(r.ok ? 'incomplete' : 'HTTP ' + r.status)
  }
  const bytes = await responseBytes(r, size || limit)
  if (size && bytes.length !== size) throw Error('incomplete')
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
    ['pssh', 'senc', 'encv', 'enca', 'tenc'].some((tag) => bytes.includes(tag))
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

const parts = new Map<string, { owner: Local; part: Part; next?: Part; first: boolean }>()
type ReadAhead = Pick<import('../../shared/model').Prefs, 'bufferMiB' | 'bufferSeconds' | 'mediaTimeout'>
type PendingPart = {
  part: Part
  cancel: AbortController
  value: Promise<{ data: Buffer } | { error: unknown }>
}
const ahead = new Map<Local, PendingPart>()
function discard(owner: Local) {
  ahead.get(owner)?.cancel.abort()
  ahead.delete(owner)
}
// HLS.js asks for whole segments serially. A seek near the end of a long
// fragment leaves less time than the next request needs. Keep one successor
// in flight per deck, bounded by the user's limit and by the media deadline.
function preparePart(owner: Local, part: Part, settings: ReadAhead) {
  if (ahead.size >= 2 || ahead.has(owner)) return
  const cancel = new AbortController()
  const signal = AbortSignal.any([cancel.signal, AbortSignal.timeout(settings.mediaTimeout * 1000)])
  const value = readPart(part, signal, Math.min(settings.bufferMiB, 16) * 1048576).then(
    (data) => ({ data }),
    (error: unknown) => ({ error })
  )
  const job = { part, cancel, value }
  ahead.set(owner, job)
  signal.addEventListener(
    'abort',
    () => {
      if (ahead.get(owner) === job) ahead.delete(owner)
    },
    { once: true }
  )
}
async function loadPart(owner: Local, part: Part, signal: AbortSignal) {
  const job = ahead.get(owner)
  if (!job || job.part !== part) return readPart(part, signal)
  ahead.delete(owner)
  const stop = () => job.cancel.abort()
  signal.addEventListener('abort', stop, { once: true })
  try {
    const result = await job.value
    signal.throwIfAborted()
    if ('data' in result) return result.data
    // A speculative transfer may have had a smaller budget or earlier deadline.
    if (
      result.error instanceof Error &&
      (result.error.message === 'size' || result.error.name === 'TimeoutError')
    )
      return readPart(part, signal)
    throw result.error
  } finally {
    signal.removeEventListener('abort', stop)
  }
}
let generation = 0
export function releaseAudioLists(keep?: ReadonlySet<string>) {
  for (const owner of ahead.keys()) if (!keep?.has(owner.id)) discard(owner)
  if (keep) {
    for (const [key, entry] of parts) if (!keep.has(entry.owner.id)) parts.delete(key)
    return
  }
  generation++
  prepared = new WeakMap()
  parts.clear()
}
// Retry the same validated resource, within the request's original deadline.
// Never retry access denials, malformed playlists or encrypted fragments.
export async function meHls(
  t: Local,
  token: string,
  quality: number,
  signal: AbortSignal,
  retries = 0,
  settings?: ReadAhead
) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    try {
      return await servePart(t, token, quality, signal, settings)
    } catch (e) {
      if (
        attempt >= retries ||
        signal.aborted ||
        !(e instanceof Error) ||
        !(
          (e instanceof TypeError && /fetch failed|terminated|network/i.test(e.message)) ||
          /^(HTTP (408|5\d\d)|incomplete)$/.test(e.message)
        )
      )
        throw e
      await delay(Math.min(1000, 150 * 2 ** attempt), undefined, { signal })
    }
  }
}
async function servePart(
  t: Local,
  token: string,
  quality: number,
  signal: AbortSignal,
  settings?: ReadAhead
) {
  const session = generation
  if (token !== 'index.m3u8') {
    const ref = parts.get(token)
    if (!ref || ref.owner !== t) throw new NotAvailable()
    const current = loadPart(t, ref.part, signal)
    if (
      ref.next &&
      settings &&
      ref.part.duration >= 2 &&
      (!settings.bufferSeconds || settings.bufferSeconds >= ref.part.duration)
    ) {
      if (ahead.get(t)?.part !== ref.next) discard(t)
      preparePart(t, ref.next, settings)
    }
    const data = await current
    const pending = ahead.get(t)
    // When the user asks for more than a full segment, give the first
    // successor a bounded head start. Never delay a running stream or seek.
    if (
      ref.first &&
      pending &&
      pending.part === ref.next &&
      settings &&
      settings.bufferSeconds > ref.part.duration
    ) {
      ref.first = false
      await Promise.race([
        pending.value,
        delay(Math.min(2500, settings.mediaTimeout * 250), undefined, { signal, ref: false })
      ])
    }
    signal.throwIfAborted()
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
  for (const [i, part] of list.parts.entries()) {
    if (parts.size >= 6000) parts.delete(parts.keys().next().value!)
    const key = randomUUID()
    parts.set(key, {
      owner: t,
      part,
      next: list.parts[i + 1],
      first: i === (list.parts[0].kind === 'init' ? 1 : 0)
    })
    const url = 'light://hls/' + t.id + '/' + key
    if (part.kind === 'init') lines.push('#EXT-X-MAP:URI="' + url + '"')
    else lines.push('#EXTINF:' + part.duration + ',', url)
  }
  return new Response([...lines, '#EXT-X-ENDLIST', ''].join('\n'), {
    headers: {
      ...headers,
      'Content-Type': 'application/vnd.apple.mpegurl',
      'X-LightMusic-Transport': choice.dash ? 'DASH' : 'HLS'
    }
  })
}
