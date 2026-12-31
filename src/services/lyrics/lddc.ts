import type { Cue } from './structuredLyrics'
import { record } from './importTimeline'
import { cues } from './subtitleTiming'
import type { LyricsData } from './lyricFormats'

// LDDC 的原文、译文和读音各自计时。部分版本同时保留逐行原文，不能把它再排成一条声部。
export function lddcTracks(orig: Cue[], ts: Cue[], roma: Cue[]): LyricsData {
  const track = (items: Cue[]) => {
    if (!items.some((item) => item.text.trim())) return
    if (items.every((item) => !Number.isFinite(item.start)))
      return items.map((item) => item.text).join('\n')
    return cues(items).lyric
  }
  return { ...cues(orig), translation: track(ts), roman: track(roma) }
}

function clock(value: unknown) {
  if (value == null) return NaN
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 604800000)
    throw Error('Invalid LDDC clock')
  return value
}

function tuple(raw: unknown) {
  if (!Array.isArray(raw) || raw.length !== 3) throw Error('Invalid LDDC tuple')
  const start = clock(raw[0]),
    end = clock(raw[1])
  if (end < start) throw Error('Reversed LDDC clock')
  return { start, end, value: raw[2] as unknown }
}

function rows(input: unknown): Cue[] {
  if (input === undefined) return []
  if (!Array.isArray(input) || input.length > 50000) throw Error('Invalid LDDC track')
  return input.map((item) => {
    const line = tuple(item)
    if (!Array.isArray(line.value)) throw Error('Invalid LDDC line')
    const words = line.value.map((raw) => {
      const w = tuple(raw)
      if (typeof w.value !== 'string') throw Error('Invalid LDDC word')
      return { ...w, text: w.value.replace(/[\r\n]+/g, ' ') }
    })
    const start = Number.isFinite(line.start) ? line.start : (words[0]?.start ?? NaN)
    const end = Number.isFinite(line.end) ? line.end : (words.at(-1)?.end ?? NaN)
    if (end < start) throw Error('Reversed LDDC line')
    // 缺少字钟时退到完整行，不能用零代替空值或丢掉未计时的音节。
    const timed =
      Number.isFinite(start) &&
      words.every(
        (w, i) => Number.isFinite(w.start) && w.start >= (words[i - 1]?.start ?? start) && !(w.start > end)
      )
    const text = words
      .map((w, i) => {
        if (!timed || !w.text) return w.text
        const stop = Number.isFinite(w.end) ? w.end : (words[i + 1]?.start ?? end)
        return '<' + (w.start - start) + ',' + (stop > w.start ? stop - w.start : 0) + '>' + w.text
      })
      .join('')
    return { start, end, text }
  })
}

export function lddcJson(value: unknown) {
  const doc = record(value),
    data = record(doc.lyrics)
  if (!('orig' in data || 'orig_lrc' in data) || !('info' in doc && 'tags' in doc)) return
  if (
    doc.version !== 1 ||
    !doc.info ||
    !doc.tags ||
    typeof doc.info !== 'object' ||
    typeof doc.tags !== 'object' ||
    Array.isArray(doc.info) ||
    Array.isArray(doc.tags)
  )
    throw Error('Invalid LDDC document')
  const orig = rows(data.orig)
  return lddcTracks(
    orig.some((r) => r.text.trim()) ? orig : rows(data.orig_lrc),
    rows(data.ts),
    rows(data.roma)
  )
}
