import { z } from 'zod'
import { segmentCuts } from '../../core/lyricSegmentation'
import type { Line, LyricDocumentMeta } from '../../core/lyrics'
import { stamp } from '../../core/neteaseLyrics'
import { timeline } from './importTimeline'
import type { LyricsData } from './lyricFormats'

// Keep only data, never serialized render hints, paths, executable resources or derived segments.
const text = z.string().max(65536)
const label = z.string().max(1024).optional().catch(undefined)
const clock = z.number().min(0).max(604800)
const span = z.object({ startTime: clock, endTime: clock })
const timed = span.extend({ text })
const syllable = timed.extend({
  endsWithSpace: z.boolean().optional().catch(undefined),
  obscene: z.boolean().optional().catch(undefined),
  emptyBeat: z.number().optional().catch(undefined),
  ruby: z.array(timed).optional().catch(undefined)
})
const syllables = z.array(syllable).optional().catch(undefined)
const word = timed.extend({ syllables })
const alternate = z.object({ role: z.string().max(128), language: label, text, syllables })
const vocal = span.extend({
  words: z.array(word),
  agentId: label,
  translation: text.optional().catch(undefined),
  romanization: text.optional().catch(undefined),
  alternateTexts: z.array(alternate.optional().catch(undefined)).optional().catch(undefined)
})
const backing = vocal.extend({ text })
const lead = vocal.extend({
  fullText: text,
  id: label,
  songPart: label,
  blockIndex: z.int().nonnegative().optional().catch(undefined),
  isChorus: z.boolean().optional().catch(undefined),
  chorusOrigin: z.enum(['source', 'text']).optional().catch(undefined),
  estimatedWordTiming: z.boolean().optional().catch(undefined),
  wordSegments: z.array(text).optional().catch(undefined),
  backgroundVocal: backing.optional().catch(undefined),
  backgroundVocals: z.array(backing.optional().catch(undefined)).optional().catch(undefined)
})
const document = z.object({
  format: z.literal('folia-lyricdata'),
  version: z.literal(1),
  song: z.object({
    key: label, title: label, artist: label, album: label,
    durationMs: z.number().positive().optional().catch(undefined)
  }).optional().catch(undefined),
  source: z.enum(['local', 'imported', 'online', 'embedded', 'navidrome']).optional().catch(undefined),
  offsetMs: z.int().optional().catch(undefined),
  lyrics: z.object({
    lines: z.array(lead).min(1).max(50000),
    title: label,
    artist: label,
    sourceChorusRanges: z.array(span).optional().catch(undefined),
    ttml: z.object({
      timingMode: z.enum(['Line', 'Word']).optional().catch(undefined),
      agents: z.record(z.string(), z.object({ id: z.string(), name: label, type: label })).optional().catch(undefined)
    }).optional().catch(undefined)
  })
})

export function foliaDocument(raw: string): LyricsData {
  const result = document.safeParse(JSON.parse(raw))
  if (!result.success) throw Error('Invalid FIA document')
  const { song, source, offsetMs, lyrics: { lines, ...lyrics } } = result.data
  const meta: LyricDocumentMeta = { song, source, offsetMs, lyrics }
  const agents = new Map<string, 'start' | 'end'>()
  function voice(row: z.infer<typeof vocal>, text: string): Line {
    const line: Line = { text, time: row.startTime, endTime: Math.max(row.startTime, row.endTime), words: row.words }
    if (row.agentId) {
      line.agent = row.agentId
      if (!agents.has(line.agent)) agents.set(line.agent, agents.size % 2 ? 'end' : 'start')
    }
    const tracks = row.alternateTexts?.filter(t => t !== undefined)
    if (tracks?.length) line.alternateTexts = tracks
    for (const role of ['translation', 'romanization'] as const) {
      const track = tracks?.find(t => t.role === role && (!row[role] || t.text === row[role]))
      const value = row[role] || track?.text
      if (!value) continue
      line[role === 'translation' ? 'sub' : 'roman'] = value
      if (track?.syllables?.length)
        line[role === 'translation' ? 'subWords' : 'romanWords'] = track.syllables
    }
    return line
  }
  const rows = lines.map(row => {
    const line = voice(row, row.fullText)
    for (const field of ['id', 'songPart', 'chorusOrigin', 'estimatedWordTiming', 'isChorus', 'blockIndex'] as const) {
      if (row[field] !== undefined) Object.assign(line, { [field]: row[field] })
    }
    if (row.wordSegments && segmentCuts(line.text, row.wordSegments)) line.wordSegments = row.wordSegments
    const companions = row.backgroundVocals?.filter(v => v !== undefined) ?? []
    if (!companions.length && row.backgroundVocal) companions.push(row.backgroundVocal)
    if (companions.length) line.backing = companions.map(v => voice(v, v.text))
    return line
  })
  if (agents.size > 1) {
    for (const line of rows) {
      if (line.agent) line.side = agents.get(line.agent)
      for (const v of line.backing ?? []) v.side = v.agent ? agents.get(v.agent) : line.side
    }
  }
  const data = timeline(rows)
  const voices = data.voices!
  voices[0].documentMeta = meta
  const track = (key: 'sub' | 'roman') => voices.filter(l => l[key])
    .map(l => stamp(Math.round(l.time * 1000)) + l[key]).join('\n') || undefined
  return { ...data, translation: track('sub'), roman: track('roman'), sourceText: raw, format: 'fia' }
}
