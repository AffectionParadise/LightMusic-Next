import { z } from 'zod'
import { segmentCuts } from '../../core/lyricSegmentation'
import type { Line, LyricDocumentMeta } from '../../core/lyrics'
import { stamp } from '../../core/neteaseLyrics'
import { timeline } from './importTimeline'
import { chineseLanguage, kanaLanguage, fitVocalWords } from './vocalTrack'
import type { LyricsData } from './lyricFormats'

// 只留数据，剔除序列化渲染提示、路径、可执行资源和派生片段。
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
  furigana: z.array(z.object({ start: z.int().nonnegative(), end: z.int().positive(), reading: label, words: z.array(timed).optional().catch(undefined) })).optional().catch(undefined),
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

// 原生工程把注音放在词内的音节上。按词依次定位，遇到文本不相容时不跨词查找同字。
function readRuby(line: Line) {
  let cursor = 0, index = 0
  const declared = line.furigana ?? []
  const extra = []
  for (const word of line.words) {
    const offset = line.text.indexOf(word.text, cursor)
    if (offset < 0) break
    cursor = offset + word.text.length
    let position = 0
    for (const part of word.syllables ?? []) {
      const local = word.text.indexOf(part.text, position)
      if (local < 0) break
      position = local + part.text.length
      const start = offset + local, end = offset + position
      const words = part.ruby
      if (start >= end || !words?.length) continue
      const reading = words.map(w => w.text).join('')
      if (!reading.trim() || reading.length > 1024 || words.some(w => w.endTime < w.startTime)) continue
      while (index < declared.length && declared[index].end <= start) index++
      const note = declared[index]
      if (note && note.start < end) {
        if (start === note.start && end === note.end && reading === note.reading) note.words ??= words
      } else extra.push({ start, end, reading, words })
    }
  }
  if (extra.length) line.furigana = [...declared, ...extra].sort((a, b) => a.start - b.start)
}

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
    const tracks = row.alternateTexts?.filter(t => t !== undefined).map(t => {
      const role = t.role === 'romanization' && kanaLanguage(t.language ?? '') ? 'kana' : t.role
      return { ...t, role, syllables: fitVocalWords(t.text, t.syllables) }
    })
    if (tracks?.length) line.alternateTexts = tracks
    const kana = tracks?.find(t => (t.role === 'kana' || t.role === 'furigana') && t.text.trim())
    if (kana?.text) {
      line.kana = kana.text
      if (kana.syllables?.length) line.kanaWords = kana.syllables
    }
    for (const { start, end, reading, words } of row.furigana ?? []) {
      if (reading && start < end && end <= text.length && start >= (line.furigana?.at(-1)?.end ?? 0))
        (line.furigana ??= []).push({ start, end, reading,
          ...(words?.length && words.map(w => w.text).join('') === reading && { words }) })
    }
    readRuby(line)
    for (const role of ['translation', 'romanization'] as const) {
      const explicit = row[role]?.trim() ? row[role] : undefined
      const candidates = tracks?.filter(t => t.role === role && t.text.trim() && (!explicit || t.text === explicit))
      const preferred = role === 'translation' ? candidates?.find(t => chineseLanguage(t.language ?? '')) : undefined
      const track = preferred ?? candidates?.[0]
      const value = explicit || track?.text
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
