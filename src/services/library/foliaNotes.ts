import { createHash } from 'node:crypto'
import { z } from 'zod'
import { providers, sourceNames, validId, sameOnlineSong } from './foliaIdentity'
import type { Local } from '../../shared/model'
import { markText, type Mark, type Moment } from '../../shared/playbackTools'
import type { ImportNotesReport } from '../../shared/home'

// Folia songNotesFile.ts and foliaPlaylistFile.ts. Match only library entries.
// Never open paths, fetch URLs, restore providerData or trust an imported mark ID.
export const maxSongs = 20000
const list = z.array(z.unknown())
const envelope = z.object({
  format: z.literal('folia-song-notes'),
  version: z.literal(1),
  tags: list.default([]),
  songs: list.max(maxSongs)
})
const song = z.object({
  source: z.enum(['online', 'local']),
  song: z.object({
    id: z.union([z.string().min(1).max(512), z.number().int().nonnegative()]).optional(),
    sourceRef: z.object({
      kind: z.literal('online'),
      providerId: z.string().max(128),
      mediaId: z.string().trim().min(1).max(512),
      providerData: z.unknown().optional(),
      variant: z.literal('').optional()
    }).optional()
  }),
  local: z.object({
    path: z.string().max(1024),
    fileSize: z.number().int().positive().optional(),
    durationMs: z.number().positive().optional()
  }).optional(),
  tags: list.default([]),
  comments: list.default([]),
  updatedAt: z.unknown().optional()
})
const tag = z.object({ name: z.string(), addedAt: z.unknown().optional(), createdAt: z.unknown().optional() })
const comment = z.object({
  text: z.string().trim().max(20000).default(''),
  at: z.number().min(0).max(604800).optional(),
  createdAt: z.unknown().optional(),
  editedAt: z.unknown().optional()
})
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const date = (x: unknown) => typeof x === 'number' && x > 0 && Number.isFinite(x)
  ? Math.min(Math.floor(x), Date.now()) : undefined
const normalizedTag = (name: string) => name.replace(/^[#＃\s]+/u, '').replace(/\s+/gu, ' ').trim()
const tagKey = (name: string) => normalizedTag(name).toLowerCase()

export function markKey(m: Mark) {
  const kind = m.moment?.kind ?? 'comment'
  const text = markText(m)
  return kind === 'tag' ? 'tag:' + tagKey(text) : JSON.stringify([kind, m.time, text])
}

function makeMark(time: number, text: string, fields: Omit<Moment, 'id'>): Mark {
  const label = text.length <= 160 ? text : Array.from(text.slice(0, 160)).slice(0, 78).join('') + '…'
  const moment = { ...fields, id: '', ...(text.length > 160 ? { text } : {}) }
  const mark = { time, label, moment }
  moment.id = digest(markKey(mark))
  return mark
}

// An optional extension to LightMusic-Progress-1. Only known fields survive a round trip.
export const progressMark = z.object({
  time: z.number().min(0).max(604800),
  label: z.string().max(160),
  moment: z.object({
    kind: z.enum(['tag', 'untimed', 'comment', 'pin']),
    text: z.string().max(20000).optional(),
    order: z.number().int().nonnegative().max(1e7).optional(),
    createdAt: z.number().optional(),
    updatedAt: z.number().optional(),
    editedAt: z.number().optional(),
    addedAt: z.number().optional()
  }).optional()
}).transform(({ time, label, moment }, ctx): Mark => {
  if (!moment) return { time, label }
  const text = moment.text ?? label
  if (!text.trim() || Array.from(text).length > 10000 ||
      (moment.kind === 'tag' && (!text.startsWith('#') || !tagKey(text) || Array.from(text).length > 65)) ||
      (moment.kind === 'pin' && text !== 'Folia') ||
      ((moment.kind === 'tag' || moment.kind === 'untimed') && time !== 0)) {
    ctx.addIssue({ code: 'custom', message: 'Invalid moment' })
    return z.NEVER
  }
  return makeMark(time, text, {
    kind: moment.kind, order: moment.order, createdAt: date(moment.createdAt),
    editedAt: date(moment.editedAt), addedAt: date(moment.addedAt), updatedAt: date(moment.updatedAt)
  })
})

function filePath(path: string) {
  const parts = path.replace(/\\/g, '/').replace(/^\/?[a-z]:\//i, '').split('/')
    .map(part => part.trim()).filter(part => part && part !== '.')
  if (parts.length < 2 || parts.includes('..') || parts.some(p => /[:\p{Cc}]/u.test(p))) return ''
  return parts.join('/')
}
const localKey = (path: string) => process.platform === 'win32' ? path.toLowerCase() : path
function titleOf(value: unknown) {
  const song = (value as { song?: { name?: unknown; title?: unknown } } | null)?.song
  const name = song?.name ?? song?.title
  return typeof name === 'string' && !/[\\/]|:\/\/|[\r\n]/.test(name) ? name.trim().slice(0, 120) : ''
}

const mod = z.object({
  format: z.literal('music-notes'), version: z.union([z.literal(1), z.literal(2)]),
  notes: list.max(maxSongs), tagOrder: list.optional()
})
const oldRow = z.object({
  song: z.object({ source: z.string().max(512), id: z.string().trim().min(1).max(512), title: z.string().trim().min(1).max(2000) }),
  tags: list.default([]), bookmarks: list.default([]), note: z.string().default(''),
  createdAt: z.unknown().optional(), updatedAt: z.unknown().optional()
})
const bookmark = z.object({ positionSeconds: z.number().nonnegative(), text: z.string().default('') })

// music-notes v2 indexes tags by their first appearance, before any sorting or matching.
function legacy(data: unknown) {
  const { notes, version, tagOrder } = mod.parse(data)
  const info = new Map<string, { name: string; createdAt?: number; count: number }>()
  const songs = notes.map(raw => {
    const row = oldRow.safeParse(raw).data
    if (!row) return null
    const { id, title: name, source } = row.song
    const createdAt = date(row.createdAt)
    const updatedAt = date(row.updatedAt) ?? createdAt
    const tags = row.tags.map(t => {
      if (typeof t !== 'string') return null
      const key = t.trim().toLowerCase()
      if (!key) return null
      const entry = info.get(key) ?? { name: t.trim(), count: 0, createdAt }
      entry.count++
      if (createdAt && (!entry.createdAt || createdAt < entry.createdAt)) entry.createdAt = createdAt
      info.set(key, entry)
      return { name: t, addedAt: createdAt }
    })
    const comments: unknown[] = []
    const text = row.note.trim()
    let step = 0
    const stamp = () => updatedAt == null ? undefined : updatedAt + step++
    // Count Unicode characters, never split a surrogate pair.
    let part = '', length = 0
    for (const ch of text) {
      part += ch
      if (++length === 10000) {
        comments.push({ text: part, createdAt: stamp() })
        part = ''
        length = 0
      }
    }
    if (part) comments.push({ text: part, createdAt: stamp() })
    for (const b of row.bookmarks) {
      const m = bookmark.safeParse(b).data
      comments.push(m ? { text: m.text, at: m.positionSeconds, createdAt: stamp() } : null)
    }
    const sourceRef = source.startsWith('online:') ?
      { kind: 'online', providerId: source.slice(7), mediaId: id } : undefined
    return { source: sourceRef ? 'online' : source === 'local' ? 'local' : '', song: { id, name, sourceRef }, tags, comments, updatedAt }
  })
  const entries = [...info.values()]
  if (version === 2 && tagOrder && tagOrder.every(i => typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < entries.length)) {
    const indices = new Set(tagOrder as number[])
    entries.forEach((_, i) => indices.add(i))
    return { songs, tags: [...indices].map(i => entries[i]) }
  }
  return { songs, tags: entries.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) }
}

function songIndex(library: Local[]) {
  const index = new Map<string, Local | null>()
  const add = (key: string, item: Local) => index.set(key, index.has(key) ? null : item)
  for (const t of library) {
    if (t.video || t.missing) continue
    if (t.path) {
      add('local:' + t.id, t)
      const path = localKey(filePath(t.path))
      if (path) {
        add('path:' + path, t)
        if (t.bytes) add('suffix:' + t.bytes + ':' + path.split('/').slice(-2).join('/'), t)
      }
    } else if (t.source && t.remote?.id) add(t.source + ':' + t.remote.id, t)
  }
  return index
}

function match(row: z.infer<typeof song>, index: ReturnType<typeof songIndex>, old: boolean) {
  if (row.source === 'online') {
    const ref = row.song.sourceRef
    const provider = ref && providers.get(ref.providerId)
    return ref && provider && sameOnlineSong(row.song) ? index.get(provider + ':' + ref.mediaId) : undefined
  }
  if (old) return index.get('local:' + row.song.id)
  const file = row.local
  if (!file) return
  const path = localKey(filePath(file.path))
  const exact = index.get('path:' + path)
  // Exporting only the immediate folder avoids leaking an absolute path. Require size
  // and a unique folder+filename for this shorter form, never fall back on title alone.
  const item = exact === undefined && path.split('/').length === 2 && file.fileSize
    ? index.get('suffix:' + file.fileSize + ':' + path) : exact
  if (!item || (file.fileSize && item.bytes && file.fileSize !== item.bytes) ||
    (file.durationMs && item.duration && Math.abs(file.durationMs / 1000 - item.duration) > 2)) return
  return item
}

export function readFoliaNotes(value: unknown, library: Local[], report: ImportNotesReport) {
  const old = (value as { format?: string })?.format === 'music-notes'
  const { songs, tags } = old ? legacy(value) : envelope.parse(value)
  const definitions = new Map<string, { order: number; createdAt?: number; name: string }>()
  for (const raw of tags) {
    const t = tag.safeParse(raw).data
    const name = t && normalizedTag(t.name)
    if (!t || !name || Array.from(name).length > 64) continue
    const key = tagKey(name)
    if (!definitions.has(key)) definitions.set(key, { order: definitions.size, name, createdAt: date(t.createdAt) })
  }
  const index = songIndex(library)
  const matched = new Map<Local, Mark[]>()
  report.folia = true
  for (const [i, raw] of songs.entries()) {
    const row = song.safeParse(raw).data
    const item = row && match(row, index, old)
    if (!item || !row) {
      report.unmatched++
      if (report.names.length < 100) report.names.push(titleOf(raw) || '#' + (i + 1))
      continue
    }
    const marks = matched.get(item) ?? []
    matched.set(item, marks)
    const updatedAt = date(row.updatedAt)
    for (const rawTag of row.tags) {
      const t = tag.safeParse(rawTag).data
      const name = t && normalizedTag(t.name)
      if (!t || !name || Array.from(name).length > 64) {
        report.skipped++
        continue
      }
      const key = tagKey(name)
      const def = definitions.get(key) ?? { order: definitions.size, name }
      definitions.set(key, def)
      marks.push(makeMark(0, '#' + def.name, {
        kind: 'tag', order: def.order, createdAt: def.createdAt, updatedAt, addedAt: date(t.addedAt) ?? updatedAt
      }))
    }
    for (const rawComment of row.comments) {
      const m = comment.safeParse(rawComment).data
      if (!m || (!m.text && m.at == null) || Array.from(m.text).length > 10000) {
        report.skipped++
        continue
      }
      marks.push(makeMark(m.at ?? 0, m.text || 'Folia', {
        kind: m.at == null ? 'untimed' : m.text ? 'comment' : 'pin',
        createdAt: date(m.createdAt) ?? updatedAt, editedAt: date(m.editedAt), updatedAt, order: marks.length
      }))
    }
  }
  return Array.from(matched, ([item, marks]) => ({
    key: digest('folia:' + item.id), item, marks, position: undefined
  }))
}

function snapshot(t: Local) {
  if (t.video || t.missing) return
  const durationMs = Math.round(t.duration * 1000)
  const name = titleOf({ song: { name: t.title } })
  if (!name) return
  const fields = { name, durationMs, artists: t.artist ? [{ name: t.artist.slice(0, 300) }] : [], album: { name: t.album.slice(0, 500) } }
  if (t.path) {
    const path = filePath(t.path).split('/').slice(-2).join('/')
    if (!path || !t.bytes || path.length > 1024) return
    return { source: 'local', song: fields, local: { path, fileSize: t.bytes, ...(durationMs ? { durationMs } : {}) } }
  }
  const providerId = t.source && sourceNames.get(t.source)
  const id = t.remote?.id
  if (!providerId || (typeof id !== 'string' && typeof id !== 'number') || !validId(String(id))) return
  return { source: 'online', song: { ...fields, id, sourceRef: { kind: 'online', providerId, mediaId: String(id) } } }
}

export function foliaFile(library: Local[]) {
  const index = songIndex(library)
  const definitions = new Map<string, { order: number; name: string; createdAt?: number }>()
  const songs = []
  let skipped = 0
  for (const t of library) {
    const marks = t.playbackNotes?.marks
    if (!marks?.length) continue
    const ref = snapshot(t)
    const row = ref && song.safeParse(ref).data
    if (!row || match(row, index, false) !== t) {
      skipped++
      continue
    }
    const tags = [], comments = []
    let updatedAt = 0
    for (const m of marks) {
      const meta = m.moment
      updatedAt = Math.max(updatedAt, meta?.updatedAt ?? meta?.editedAt ?? meta?.createdAt ?? meta?.addedAt ?? 0)
      if (meta?.kind === 'tag') {
        const name = normalizedTag(m.label)
        const key = tagKey(name)
        if (!definitions.has(key))
          definitions.set(key, { order: meta.order ?? definitions.size, name, createdAt: meta.createdAt })
        tags.push({ name, addedAt: meta.addedAt })
      } else {
        comments.push({
          order: meta?.order ?? Number.MAX_SAFE_INTEGER, text: meta?.kind === 'pin' ? '' : markText(m),
          at: meta?.kind === 'untimed' ? undefined : m.time,
          createdAt: meta?.createdAt, editedAt: meta?.editedAt
        })
      }
    }
    comments.sort((a, b) => a.order - b.order)
    songs.push({ ...ref, tags, comments: comments.map(({ text, at, createdAt, editedAt }) => ({ text, at, createdAt, editedAt })), updatedAt })
  }
  const tags = [...definitions.values()].sort((a, b) => a.order - b.order).map(({ name, createdAt }) => ({ name, createdAt }))
  return { file: { format: 'folia-song-notes', version: 1, exportedAt: Date.now(), tags, songs }, skipped }
}
