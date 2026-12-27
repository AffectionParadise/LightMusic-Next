import { createHash } from 'node:crypto'
import { sourceIndex } from '../../shared/sources'
import { displayText } from '../../shared/displayText'
import type { Local } from '../../shared/model'
type Data = Record<string, unknown>
export function obj(d: unknown): Data {
  return d && typeof d === 'object' && !Array.isArray(d) ? (d as Data) : {}
}
export const rowsOf = (v: unknown): Data[] => (Array.isArray(v) ? v.map(obj) : [])
// Detail endpoints sometimes return a single object in place of a one-item list.
// Catalogue lists intentionally keep the stricter rowsOf() contract.
export function mediaRows(value: unknown) {
  return (Array.isArray(value) ? value : [value]).filter(
    (v): v is Data => !!v && typeof v === 'object' && !Array.isArray(v)
  )
}
export function mediaItem(value: unknown, id: string, key = 'id') {
  const rows = mediaRows(value)
  return (
    rows.find((r) => String(r[key]) === id) ??
    (rows.length === 1 && rows[0][key] == null ? rows[0] : undefined)
  )
}
export function field(v: unknown, ...keys: string[]): unknown {
  return keys.reduce<unknown>((r, key) => obj(r)[key], v)
}
export const clean = (v: unknown) =>
  String(v ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .trim()
    .slice(0, 512)
export function names(v: unknown) {
  if (!Array.isArray(v)) return displayText(v)
  return v.map(item => {
    const row = obj(item)
    return displayText(typeof item === 'string' ? item : row.name || row.artistName || row.singerName)
  }).filter(Boolean).join(' / ')
}
// Preserve artist order. A missing ID leaves that credit as text.
export function credits(artists: unknown, field = 'id') {
  return rowsOf(artists)
    .slice(0, 30)
    .map((a) => ({ id: clean(a[field]), name: displayText(a.name || a.singerName || a.artistName) }))
    .filter((a) => a.name)
}
export function kugouAuthors(value: unknown) {
  return rowsOf(value)
    .slice(0, 30)
    .map((a) => ({
      name: displayText(a.author_name || a.singername || a.name || a.Name),
      id: clean(a.author_id || a.singerid || a.id || a.ID)
    }))
    .filter((a) => a.name)
}
export function remoteTrack(
  source: string,
  id: unknown,
  title: unknown,
  artist: unknown,
  album: unknown = '',
  duration: unknown = 0,
  video = false
): Local[] {
  const key = clean(id),
    name = displayText(title)
  if (!key || !name || key.length > 120 || sourceIndex(source) < 0) return []
  const sec = Number(duration)
  const remote = {
    id: key,
    name,
    artist: names(artist),
    albumName: displayText(album),
    duration: sec > 0 && Number.isFinite(sec) ? sec : 0,
    source: sourceIndex(source)
  }
  return [
    {
      id: source + '-' + (video ? 'MV-' : '') + createHash('sha256').update(key).digest('hex'),
      source,
      format: video ? 'MV' : source,
      video,
      title: name,
      artist: remote.artist,
      album: remote.albumName,
      duration: remote.duration,
      remote
    }
  ]
}
export async function body(url: string, signal: AbortSignal, post?: unknown) {
  return (await bodyBytes(url, signal, post)).toString('utf8')
}
export async function bodyBytes(url: string, signal: AbortSignal, post?: unknown) {
  let r = await fetch(url, {
    signal,
    redirect: 'manual',
    ...(post === null
      ? { method: 'POST' }
      : post
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(post) }
        : {})
  })
  // Some catalogues canonicalize search URLs. Only same-origin GETs may follow.
  for (
    let hop = 0;
    hop < 3 && post === undefined && r.status >= 300 && r.status < 400 && r.headers.has('location');
    hop++
  ) {
    await r.body?.cancel()
    const target = new URL(r.headers.get('location')!, url)
    if (
      target.origin !== new URL(url).origin ||
      target.protocol !== 'https:' ||
      target.username ||
      target.password ||
      /\/login(?:[./]|$)/i.test(target.pathname)
    )
      throw Error('restricted')
    url = target.href
    r = await fetch(url, { signal, redirect: 'manual' })
  }
  return responseBytes(r)
}
export async function responseBytes(r: Response, limit = 8388608) {
  if (!r.ok || !r.body) {
    await r.body?.cancel()
    if (r.status === 429) {
      const hint = r.headers.get('retry-after')?.trim()
      const until = hint && /^\d+$/.test(hint) ? Date.now() + Number(hint) * 1000 : Date.parse(hint || '')
      throw Object.assign(Error('HTTP 429'), { retryAt: Number.isSafeInteger(until) ? until : undefined })
    }
    throw Error('HTTP ' + r.status)
  }
  const reader = r.body.getReader(),
    chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > limit) throw Error('size')
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  return Buffer.concat(chunks)
}
export function json(raw: string): unknown {
  const parse = JSON.parse as (
    s: string,
    f: (k: string, v: unknown, ctx?: { source: string }) => unknown
  ) => unknown
  return parse(raw, (_, v, ctx) =>
    typeof v === 'number' && Number.isInteger(v) && !Number.isSafeInteger(v)
      ? (ctx?.source ?? String(v))
      : v
  )
}
