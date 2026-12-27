import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Local } from '../../shared/model'
import { firstParty } from '../../shared/sources'
import { remoteTrack } from '../media/remote'
import { providers, sourceNames, sameOnlineSong } from './foliaIdentity'

// File data is never a playback descriptor. Reuse the actual library object or
// reconstruct a minimal provider reference. Paths below are lookup keys only.
export const playlistLimit = 8 * 1024 * 1024
const maxEntries = 20000
const envelope = z.object({
  format: z.literal('folia-playlist'), version: z.literal(1),
  playlist: z.object({
    name: z.string().default(''), favorite: z.boolean().default(false),
    entries: z.array(z.unknown()).max(maxEntries)
  })
})
const identifier = z.string().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.:-]{0,511}$/)
const providerId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/)
const reference = z.object({
  kind: z.literal('online'), providerId, mediaId: identifier,
  variant: z.string().regex(/^[a-zA-Z0-9_.:-]{0,64}$/).optional(),
  providerData: z.unknown().optional()
})
const hint = z.object({
  path: z.string().max(1024).optional(), fileName: z.string().max(512).optional(),
  fileSize: z.number().int().positive().optional(), durationMs: z.number().positive().optional()
})
type Hint = z.infer<typeof hint>
const entry = z.object({
  source: z.enum(['local', 'online', 'navidrome']),
  local: hint.optional(), navidrome: z.object({ id: identifier }).optional(),
  song: z.object({
    name: z.string().max(2000).default(''),
    id: z.union([z.string().min(1).max(512), z.number().int().nonnegative()]).optional(),
    artists: z.array(z.object({ name: z.string() })).max(64).optional(),
    album: z.object({ name: z.string().optional() }).optional(),
    durationMs: z.number().min(0).max(604800000).optional(),
    isVideo: z.boolean().optional(), sourceRef: reference.optional()
  })
})

function clean(text = '', max = 500) {
  if (/(?:\b(?:https?|blob|data|file):|[a-z]:[\\/]|^[/\\]{2}|[?&](?:token|key|api_key|signature)=)/i.test(text)) return ''
  return text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').trim().slice(0, max)
}
function pathParts(raw = '') {
  const path = raw.replace(/\\/g, '/').replace(/^\/?[a-z]:\//i, '')
  if (path.startsWith('//') || /[\p{Cc}:?#]/u.test(path)) return []
  const parts = path.split('/').filter(p => p && p !== '.')
  return parts.includes('..') ? [] : parts
}
function portable(t: Local) {
  const parts = pathParts(t.path)
  const folder = pathParts(t.folder)
  // Only use a library-relative folder when it is a real suffix of this path.
  const tail = folder.length && parts.slice(-1 - folder.length, -1).join('/') === folder.join('/')
    ? folder.length + 1 : 2
  return parts.slice(-tail).join('/')
}

// Folia 0.8.6 lxCounterparts uses wy:<id>, tx:<songmid> and kg:<hash>.
// These keys can link to existing catalogue entries, never create a stream.
function lxCounterpart(t: Local, platforms: readonly string[]) {
  if (!t.source || !firstParty.includes(t.source) || t.programId || t.remote?.programId) return
  const r = t.remote
  if (!r?.id || typeof r.id !== 'string' && !Number.isSafeInteger(r.id)) return
  const id = String(r.id)
  if (t.source === 'NC' && platforms.includes('wy') && /^[1-9]\d{0,19}$/.test(id)) return 'wy:' + id
  if (t.source === 'KG' && platforms.includes('kg')) {
    const hash = r.hash ?? id
    if (typeof hash === 'string' && /^[a-f\d]{32}$/i.test(hash)) return 'kg:' + hash.toLowerCase()
  }
  if (t.source === 'QQ' && platforms.includes('tx')) {
    const mid = r.mid ?? r.songmid ?? id
    if (typeof mid === 'string' && /^[a-z\d]{8,32}$/i.test(mid) &&
      (/[a-z]/i.test(mid) || (mid !== id && /^[1-9]\d{0,19}$/.test(id)) ||
        (typeof r.songId === 'string' || Number.isSafeInteger(r.songId)) &&
        String(r.songId) !== mid && /^[1-9]\d{0,19}$/.test(String(r.songId)))) return 'tx:' + mid
  }
}

function indexLibrary(library: Local[], platforms: readonly string[]) {
  const paths = new Map<string, Set<Local>>()
  const online = new Map<string, Local | null>()
  const counterparts = new Map<string, Local | null>()
  const ids = new Map<string, Local>()
  function add(key: string, t: Local) {
    let group = paths.get(key)
    if (!group) paths.set(key, (group = new Set()))
    group.add(t)
  }
  for (const t of library) {
    ids.set(t.id, t)
    if (t.video || t.missing) continue
    if (t.path) {
      const full = pathParts(t.path.toLowerCase())
      if (!full.length) continue
      add('file:' + full.at(-1), t)
      for (const names of [full, portable(t).toLowerCase().split('/')]) {
        if (names.length > 1) add('exact:' + names.join('/'), t)
        if (names.length > 2) add('rest:' + names.slice(1).join('/'), t)
      }
    } else if (t.source && t.remote?.id) {
      const key = t.source + ':' + t.remote.id
      online.set(key, online.has(key) ? null : t)
      const lx = platforms.length && lxCounterpart(t, platforms)
      if (lx) counterparts.set(lx, counterparts.has(lx) ? null : t)
    }
  }
  return { paths, online, ids, counterparts }
}

function localMatch(local: Hint, index: ReturnType<typeof indexLibrary>) {
  const parts = pathParts(local.path?.toLowerCase())
  if (local.path && !parts.length) return
  const fileName = local.fileName?.toLowerCase() || parts.at(-1)
  if (!fileName || (parts.length && fileName !== parts.at(-1))) return
  const candidates =
    (parts.length > 1 && index.paths.get('exact:' + parts.join('/'))) ||
    (parts.length > 2 && index.paths.get('rest:' + parts.slice(1).join('/')))
  const files = candidates || index.paths.get('file:' + fileName)
  if (!files) return
  let best: Local | undefined, score = 0, ambiguous = false
  for (const t of files) {
    const size = !!local.fileSize && local.fileSize === t.bytes
    const duration = !!local.durationMs && t.duration > 0 && Math.abs(t.duration * 1000 - local.durationMs) <= 1500
    if (files.size === 1 && candidates && !(local.durationMs && local.fileSize && !size && !duration)) return t
    const rank = Number(size) + Number(duration)
    if (rank > score) {
      score = rank
      best = t
      ambiguous = false
    } else if (rank === score) ambiguous = true
  }
  return ambiguous ? undefined : best
}

function resolve(row: z.infer<typeof entry>, index: ReturnType<typeof indexLibrary>) {
  if (row.song.isVideo) return
  if (row.source === 'local') return row.local && localMatch(row.local, index)
  const title = clean(row.song.name)
  if (!title) return
  const artist = (row.song.artists ?? []).map(a => clean(a.name, 300)).filter(Boolean).join(' / ').slice(0, 512)
  const album = clean(row.song.album?.name)
  const duration = (row.song.durationMs || 0) / 1000
  const ref = row.song.sourceRef
  const identity = row.source === 'online' && ref && sameOnlineSong(row.song)
    ? { providerId: ref.providerId, mediaId: ref.mediaId, variant: ref.variant || undefined }
    : row.source === 'navidrome' && row.navidrome ? { mediaId: row.navidrome.id } : undefined
  if (!identity) return
  if (identity.providerId && !identity.variant) {
    if (identity.providerId === 'lxmusic' && (row.song.id == null || row.song.id === identity.mediaId)) {
      const key = identity.mediaId
      const actual = index.counterparts.get(key.startsWith('kg:') ? key.toLowerCase() : key)
      if (actual) return actual
    }
    const source = providers.get(identity.providerId)
    if (source) {
      const id = identity.mediaId
      const existing = index.online.get(source + ':' + id)
      if (existing === null) return
      if (existing) return existing
      // IDs alone are sufficient on these providers. Never invent the hash or
      // asset descriptor required by other providers. The normal source adapter
      // must authorize playback, and imports never grant download rights.
      const supported = (['NC', 'KW'].includes(source) && /^[1-9]\d{0,17}$/.test(id)) ||
        (source === 'QQ' && /^[a-zA-Z0-9]{1,64}$/.test(id))
      if (supported && firstParty.includes(source)) {
        const fresh = remoteTrack(source, id, title, artist, album, duration)[0]
        if (fresh && !index.ids.has(fresh.id)) return { ...fresh, noDownload: true }
      }
    }
  }
  // A snapshot has no path, network descriptor or authority to request media.
  // Its private identity allows another export without attaching it to a server.
  const id = 'folia-' + createHash('sha256').update(JSON.stringify(identity)).digest('hex')
  const known = index.ids.get(id)
  if (known) return known.foliaRef ? known : undefined
  return {
    id, title, artist, album, duration, source: 'Folia', format: 'Folia',
    restricted: true, noDownload: true, foliaRef: identity
  } satisfies Local
}

function parse(content: string) {
  if (!content || Buffer.byteLength(content) > playlistLimit) throw Error('Invalid playlist size')
  const text = content.replace(/^\uFEFF/, '').trim()
  if (text.startsWith('{')) return envelope.parse(JSON.parse(text)).playlist
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const paths = lines.filter(line => !line.startsWith('#'))
  if (!paths.length || paths.length > maxEntries || !lines.some(line => /^#EXTM3U/i.test(line)) &&
    !paths.every(path => /\.[a-z0-9]{1,8}$/i.test(path))) throw Error('Invalid playlist')
  const name = lines.find(line => /^#PLAYLIST:/i.test(line))?.slice(10) ?? ''
  return { name, favorite: false, entries: paths.map(path => ({ source: 'local', local: { path }, song: {} })) }
}

export function previewPlaylist(content: string, library: Local[], platforms: readonly string[] = []) {
  const { entries, favorite, name } = parse(content)
  const index = indexLibrary(library, platforms)
  const tracks: Local[] = []
  const names: string[] = []
  const seen = new Set<string>()
  let skipped = 0, duplicates = 0, snapshots = 0, linked = 0
  for (const [i, raw] of entries.entries()) {
    const row = entry.safeParse(raw).data
    const t = row && resolve(row, index)
    if (!t) {
      skipped++
      if (names.length < 12) names.push(clean(row?.song.name, 100) || '#' + (i + 1))
    } else if (seen.has(t.id)) duplicates++
    else {
      tracks.push(t)
      if (t.foliaRef) snapshots++
      else if (row?.source === 'online' && row.song.sourceRef?.providerId === 'lxmusic') linked++
      seen.add(t.id)
    }
  }
  return { name: clean(name, 100), favorite, tracks, skipped, names, duplicates, snapshots, linked }
}

function serialize(t: Local) {
  if (t.video || t.missing || !clean(t.title)) return
  const durationMs = Math.round(t.duration * 1000)
  const song = {
    name: clean(t.title), artists: clean(t.artist) ? [{ name: clean(t.artist, 300) }] : [],
    album: { name: clean(t.album) }, durationMs
  }
  if (t.path) {
    const path = portable(t)
    if (!path || path.length > 1024) return
    return { source: 'local', song, local: { path, fileName: path.split('/').at(-1), fileSize: t.bytes || undefined, durationMs: durationMs || undefined } }
  }
  const ref = t.foliaRef
  const mediaId = ref?.mediaId ?? String(t.remote?.id ?? '')
  if (!identifier.safeParse(mediaId).success) return
  if (ref && !ref.providerId)
    return { source: 'navidrome', song: { ...song, id: mediaId }, navidrome: { id: mediaId } }
  const provider = ref?.providerId ?? (t.source && sourceNames.get(t.source))
  if (!provider) return
  const sourceRef = { kind: 'online', providerId: provider, mediaId, variant: ref?.variant }
  return { source: 'online', song: { ...song, id: mediaId, sourceRef } }
}

export function playlistContents(title: string, favorite: boolean, tracks: (Local | undefined)[]) {
  if (tracks.length > maxEntries) throw Error('Too many songs')
  const entries = [], lines = ['#EXTM3U']
  for (const t of tracks) {
    if (!t) continue
    const item = serialize(t)
    if (item && entry.safeParse(item).success) entries.push(item)
    if (t.path && !t.missing && !t.video && !/[\r\n\0]/.test(t.path)) {
      const label = [clean(t.artist), clean(t.title)].filter(Boolean).join(' - ')
      lines.push('#EXTINF:' + Math.round(t.duration) + ',' + label, t.path)
    }
  }
  const local = (lines.length - 1) / 2
  const m3u = lines.join('\n') + '\n'
  const json = JSON.stringify({
    format: 'folia-playlist', version: 1, exportedAt: Date.now(),
    playlist: { name: clean(title, 100), ...(favorite ? { favorite: true } : {}), entries }
  })
  return {
    preferJson: local !== tracks.length,
    folia: { count: entries.length, data: json, extension: '.folia-playlist.json' },
    m3u: { count: local, data: m3u, extension: '.m3u8' }
  }
}
