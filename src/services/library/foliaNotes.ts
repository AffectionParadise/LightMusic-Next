import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Local } from '../../shared/model'
import type { Mark } from '../../shared/playbackTools'
import type { ImportNotesReport } from '../../shared/home'

// Folia 0.8.4 songNotesFile.ts and foliaPlaylistFile.ts. Match only local
// catalogue entries. Never open paths, fetch URLs or preserve providerData.
const envelope = z.object({
  format: z.literal('folia-song-notes'),
  version: z.literal(1),
  songs: z.array(z.unknown()).max(20000)
})
const song = z.object({
  source: z.enum(['online', 'local']),
  song: z.object({
    id: z.union([z.string().min(1).max(256), z.number().int().nonnegative()]).optional(),
    sourceRef: z.object({
      kind: z.literal('online'),
      providerId: z.string().max(64),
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
  tags: z.array(z.unknown()).default([]),
  comments: z.array(z.unknown()).default([])
})
const tag = z.object({ name: z.string().trim().min(1).max(159) })
const comment = z.object({
  text: z.string().trim().max(20000).default(''),
  at: z.number().min(0).max(604800).optional()
})
const providers = new Map([
  ['netease', 'NC'], ['qq', 'QQ'], ['qqmusic', 'QQ'], ['kuwo', 'KW'], ['kugou', 'KG'], ['migu', 'MG']
])

function sameOnlineSong({ id, sourceRef }: z.infer<typeof song>['song']) {
  if (!sourceRef) return false
  if (id == null || String(id) === sourceRef.mediaId) return true
  // Some providers publish a catalogue ID in addition to the playback ID.
  // Match only top-level ID fields, never a title or arbitrary text field.
  const data = sourceRef.providerData
  return !!data && typeof data === 'object' && !Array.isArray(data) &&
    Object.entries(data).some(([key, value]) => /^(?:public_?|song_?|audio_?|media_?)?(?:id|mid)$/i.test(key) &&
      (typeof value === 'string' || typeof value === 'number') && String(value) === String(id))
}

// Folia deliberately removes the volume and leading slash. Index complete
// normalized paths only, and reject collisions across disks and file versions.
function localKey(path: string) {
  const key = path.replace(/\\/g, '/').replace(/^\/?[a-z]:\//i, '').split('/')
    .map(part => part.trim()).filter(part => part && part !== '.').join('/')
  if (!key.includes('/') || key.split('/').includes('..') || key.includes(':')) return ''
  return 'file:' + (process.platform === 'win32' ? key.toLowerCase() : key)
}
function titleOf(value: unknown) {
  const name = (value as { song?: { name?: unknown } } | null)?.song?.name
  return typeof name === 'string' && !/[\\/]|:\/\/|[\r\n]/.test(name) ? name.trim().slice(0, 120) : ''
}

// Keep the original timestamp on every segment. An ordinal prevents equal
// fragments of one long message from collapsing during duplicate detection.
function labels(text: string) {
  if (text.length <= 160) return [text]
  const parts: string[] = []
  let part = ''
  for (const ch of text) {
    if (part.length + ch.length > 144) {
      parts.push(part)
      part = ''
    }
    part += ch
  }
  parts.push(part)
  return parts.map((label, i) => '[' + (i + 1) + '/' + parts.length + '] ' + label)
}

export function readFoliaNotes(value: unknown, library: Local[], report: ImportNotesReport) {
  const { songs } = envelope.parse(value)
  const index = new Map<string, Local | null>()
  for (const t of library) {
    if (t.video || t.missing) continue
    const key = t.path ? localKey(t.path) : t.source && t.remote?.id ? t.source + ':' + t.remote.id : ''
    if (key) index.set(key, index.has(key) ? null : t)
  }
  const matched = new Map<Local, Mark[]>()
  report.folia = true
  for (const [i, raw] of songs.entries()) {
    const row = song.safeParse(raw).data
    const ref = row?.song.sourceRef
    const file = row?.source === 'local' ? row.local : undefined
    const provider = row?.source === 'online' && ref && sameOnlineSong(row.song) && providers.get(ref.providerId)
    const item = file ? index.get(localKey(file.path)) : provider && ref ? index.get(provider + ':' + ref.mediaId) : undefined
    if (!item || !row ||
        (file?.fileSize && item.bytes && file.fileSize !== item.bytes) ||
        (file?.durationMs && item.duration && Math.abs(file.durationMs / 1000 - item.duration) > 2)) {
      report.unmatched++
      if (report.names.length < 100) report.names.push(titleOf(raw) || '#' + (i + 1))
      continue
    }
    const marks = matched.get(item) ?? []
    matched.set(item, marks)
    for (const rawTag of row.tags) {
      const t = tag.safeParse(rawTag).data
      if (t) marks.push({ time: 0, label: '#' + t.name })
      else report.skipped++
    }
    for (const rawComment of row.comments) {
      const m = comment.safeParse(rawComment).data
      if (!m || (!m.text && m.at == null)) {
        report.skipped++
        continue
      }
      for (const label of labels(m.text || 'Folia')) marks.push({ time: m.at ?? 0, label })
    }
  }
  return Array.from(matched, ([item, marks]) => ({
    key: createHash('sha256').update('folia:'+item.id).digest('hex'),
    item, marks, position: undefined
  }))
}
