import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { DOMParser } from '@xmldom/xmldom'
import type { HomeAudio } from '../../shared/home'

export function subsonicPath(
  method: string,
  username: string,
  secret: string,
  params: Record<string, string>,
  apiKey = false,
  version = '1.16.1'
) {
  const query = new URLSearchParams({ v: version, c: 'LightMusic', f: 'json', ...params })
  if (apiKey) query.set('apiKey', secret)
  else {
    const salt = randomBytes(16).toString('hex')
    query.set('u', username)
    query.set('s', salt)
    query.set(
      't',
      createHash('md5')
        .update(secret + salt)
        .digest('hex')
    )
  }
  return 'rest/' + method + '.view?' + query
}

type Row = Record<string, unknown>
export const text = (s: unknown) => (typeof s === 'string' ? s.slice(0, 240) : '')
export const list = (v: unknown): Row[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : []
export const positive = (v: unknown) => /^[1-9]\d{0,19}$/.test(String(v))
export type PageEntry = HomeAudio & { path?: string }
export function plexTracks(raw: unknown) {
  return list(raw).flatMap<PageEntry>((item) => {
    if (item.type !== 'track' || !positive(item.ratingKey)) return []
    const parts = list(list(item.Media)[0]?.Part)
    const key = text(parts[0]?.key)
    // A Plex part is the only accepted download route. Never follow a provider URL.
    const path =
      parts.length === 1 && /^\/library\/parts\/\d+\/\d+\/[\w.-]+\.[a-z0-9]+$/i.test(key)
        ? key.slice(1) + '?download=1'
        : undefined
    return [
      {
        id: String(item.ratingKey),
        title: text(item.title),
        artist: text(item.grandparentTitle),
        album: text(item.parentTitle),
        path,
        download: !!path && item.allowDownload !== false
      }
    ]
  })
}
export function sonicTracks(raw: unknown, download: boolean) {
  if (!Array.isArray(raw)) throw Error('Invalid page')
  return list(raw).flatMap<HomeAudio>((item) => {
    const id = String(item.id ?? '')
    if (!id || id.length > 240 || /[\x00-\x1f]/.test(id) || item.isDir || item.isVideo || !text(item.title))
      return []
    return [
      {
        id,
        title: text(item.title),
        album: text(item.album),
        artist: text(item.artist),
        download: download && item.downloadable !== false
      }
    ]
  })
}

export type DavFolder = { name: string; path: string; id: string }
export function webDavFiles(xml: string, directory: URL) {
  const invalid = () => {
    throw Error('Invalid WebDAV listing')
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) invalid()
  const doc = new DOMParser({ onError: invalid }).parseFromString(xml, 'application/xml')
  if (doc.documentElement?.namespaceURI !== 'DAV:' || doc.documentElement.localName !== 'multistatus')
    invalid()
  const folders: DavFolder[] = []
  const tracks: PageEntry[] = []
  const seen = new Set<string>()
  for (const row of Array.from(doc.getElementsByTagNameNS('DAV:', 'response'))) {
    const href = row.getElementsByTagNameNS('DAV:', 'href')[0]?.textContent
    if (!href || href.length > 4096) continue
    const target = URL.parse(href, directory)
    if (
      !target ||
      target.origin !== directory.origin ||
      target.search ||
      target.hash ||
      target.username ||
      target.password ||
      !target.pathname.startsWith(directory.pathname)
    )
      continue
    const segment = target.pathname.slice(directory.pathname.length).replace(/\/$/, '')
    if (!segment) continue
    let name: string
    try {
      name = decodeURIComponent(segment)
    } catch {
      continue
    }
    if (name === '.' || name === '..' || /[\\/\x00-\x1f]|%[a-f0-9]{2}/i.test(name) || seen.has(name))
      continue
    const prop = Array.from(row.getElementsByTagNameNS('DAV:', 'propstat')).find((part) =>
      /\s200(?:\s|$)/.test(part.getElementsByTagNameNS('DAV:', 'status')[0]?.textContent ?? '')
    )
    if (!prop) continue
    seen.add(name)
    const path = encodeURIComponent(name)
    if (prop.getElementsByTagNameNS('DAV:', 'collection').length)
      folders.push({ id: randomUUID(), name: text(name), path: path + '/' })
    else if (/\.(?:mp3|flac|aiff?|wav|ogg|oga|opus|m4a|aac)$/i.test(name))
      tracks.push({ id: randomUUID(), title: text(name), artist: '', album: '', download: true, path })
  }
  return { tracks, folders }
}
