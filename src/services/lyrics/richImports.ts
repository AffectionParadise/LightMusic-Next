import type { Line } from '../../core/lyrics'
import { cleanText as text, objects } from './structuredLyrics'
import {
  clock,
  number,
  phrase,
  record,
  sec,
  timeline,
  type Piece,
  type RecordValue
} from './importTimeline'

function preferChinese(rows: RecordValue[]) {
  return rows.find((t) => /^zh\b/i.test(text(t.lang))) ?? rows[0]
}
function richJson(doc: RecordValue, alrc: boolean) {
  const rows: Line[] = []
  const backingIds = new Set(
    objects(record(doc.meta).singers)
      .filter((s) => s.role === 'background')
      .map((s) => text(s.id))
  )
  const ids = new Map<string, Line>(),
    styles = new Map(objects(record(doc.h).s).map((s) => [s.id, s]))
  const backings: { line: Line; parent: string; previous?: Line }[] = []
  let previous: Line | undefined
  const offset = alrc ? number(record(doc.li).offset) || 0 : 0
  const at = (n: unknown) => (n == null ? undefined : number(n) - offset)
  for (const r of objects(alrc ? doc.l : doc.lyrics)) {
    const words = objects(alrc ? r.w : r.segments)
    const parts = words.map((w) => ({
      start: at(alrc ? w.f : w.start)!,
      end: at(alrc ? w.t : w.end),
      text: text(alrc ? w.w : w.text)
    }))
    const body = text(alrc ? r.tx : r.text) || parts.map((p) => p.text).join('')
    if (!body.trim()) continue
    const start = at(alrc ? r.f : r.start) ?? parts[0]?.start
    const end = at(alrc ? r.t : r.end) ?? parts.at(-1)?.end
    const line: Line =
      start == null
        ? { text: body, time: -1, words: [] }
        : phrase(parts.every((p) => p.start != null) ? parts : [], start, end, body)
    const style = styles.get(r.s)
    const sub = text(alrc ? r.tr : preferChinese(objects(r.translations))?.text)
    if (sub) line.sub = sub
    const roman =
      text(r.lt ?? r.transliteration) ||
      words
        .map((w) => text(w.l))
        .filter(Boolean)
        .join(' ')
    if (roman) line.roman = roman
    if (text(r.id)) {
      line.id = text(r.id)
      ids.set(line.id, line)
    }
    const singers = Array.isArray(r.singer)
      ? r.singer.map(text).filter(Boolean)
      : [text(r.singer ?? r.s)].filter(Boolean)
    if (singers.length) line.agent = singers.join(', ')
    if (style?.p === 1 || style?.p === 3) line.side = style.p === 1 ? 'start' : 'end'
    if (
      line.time >= 0 &&
      (alrc ? text(r.p) || style?.t === 1 : singers.length && singers.every((s) => backingIds.has(s)))
    )
      backings.push({ line, parent: text(r.p), previous })
    else {
      if (line.time >= 0) previous = line
      rows.push(line)
    }
  }
  const leads = new Set(rows)
  for (const { line, parent, previous } of backings) {
    const lead = parent ? ids.get(parent) : previous
    if (lead && lead !== line && leads.has(lead)) (lead.backing ??= []).push(line)
    else rows.push(line)
  }
  if (rows.some((r) => r.time < 0)) {
    if (!rows.some((r) => r.time >= 0)) return { lyric: rows.map((r) => r.text).join('\n'), voices: rows }
    const { lyric } = timeline(rows.filter((r) => r.time >= 0))
    return { lyric, voices: rows }
  }
  return timeline(rows)
}

export function jsonImport(input: unknown, ext: string) {
  const d = record(input)
  if (Array.isArray(d.l) && (ext === 'alrc' || /kengwang\/ALRC/i.test(text(d.$schema))))
    return richJson(d, true)
  if (Array.isArray(d.lyrics) && (ext === 'sxf' || (d.meta && String(d.version).startsWith('1'))))
    return richJson(d, false)
  if (Array.isArray(d.annotations) && (ext === 'jams' || d.file_metadata)) {
    const ann = objects(d.annotations).find((a) => a.namespace === 'lyrics')
    return timeline(
      objects(ann?.data)
        .filter((w) => text(w.value))
        .map((w) => phrase([], sec(w.time), sec(w.time) + sec(w.duration), text(w.value)))
    )
  }
  const segments = objects(d.corrected_segments ?? d.segments)
  if (segments.some((s) => s.start_time != null && Array.isArray(s.words))) {
    return timeline(
      segments.map((s) => {
        const parts = objects(s.words).map((w, i, a) => ({
          start: sec(w.start_time),
          end: sec(w.end_time),
          text: text(w.text) + (i < a.length - 1 ? ' ' : '')
        }))
        return phrase(parts, sec(s.start_time), sec(s.end_time), text(s.text))
      })
    )
  }
  if (Array.isArray(d.frames) && d.resolution && d.type === 'song-data') {
    return timeline(
      objects(d.frames).map((f) =>
        phrase(
          objects(f.events).map((e) => ({
            start: Math.round(number(f.offset) + number(e.offset)),
            text: text(e.text)
          }))
        )
      )
    )
  }
  const vocals = objects(d.Content).filter((l) => l.Type === 'Vocal' && l.Lead)
  if (vocals.length) {
    const voice = (v: RecordValue) =>
      phrase(
        objects(v.Syllables).map((s, i, a) => ({
          start: sec(s.StartTime),
          end: sec(s.EndTime),
          text: text(s.Text) + (s.IsPartOfWord || i === a.length - 1 ? '' : ' ')
        }))
      )
    return timeline(
      vocals.map((r) => {
        const line = voice(record(r.Lead))
        line.side = r.OppositeAligned ? 'end' : 'start'
        if (objects(r.Background).length) line.backing = objects(r.Background).map(voice)
        return line
      })
    )
  }
  const notes = record(d.annotations).annot
  if (notes && Array.isArray(record(notes).lines)) {
    return timeline(
      objects(record(notes).lines)
        .filter((r) => Array.isArray(r.time))
        .map((r) => {
          const [from, to] = r.time as unknown[]
          return phrase([], sec(from), sec(to), text(r.text))
        })
    )
  }
}

function syllables(raw: string, start: number, end?: number, milliseconds = false) {
  const tokens = [
    ...raw.matchAll(/[<[(]((?:\d+:){0,2}\d+(?:\.\d+)?)(?:,((?:\d+:){0,2}\d+(?:\.\d+)?))?[>\])]/g)
  ]
  if (!tokens.length) return phrase([], start, end, raw)
  const parts: Piece[] = []
  const prefix = raw.slice(0, tokens[0].index)
  const tail = raw.slice(tokens.at(-1)!.index! + tokens.at(-1)![0].length)
  const at = milliseconds ? number : clock
  const postfix = !!prefix && !tail && !!tokens[0][2] && (milliseconds || at(tokens[0][1]) === start)
  if (prefix && !postfix) parts.push({ start, text: prefix })
  for (const [i, t] of tokens.entries()) {
    const from = at(t[1]),
      to = t[2] ? at(t[2]) : undefined
    const content = postfix
      ? raw.slice(i ? tokens[i - 1].index! + tokens[i - 1][0].length : 0, t.index)
      : raw.slice(t.index! + t[0].length, tokens[i + 1]?.index)
    if (content)
      parts.push({ start: from, end: to == null ? undefined : postfix ? from + to : to, text: content })
    else if (!tokens[i + 1]) end ??= from
  }
  return phrase(parts, Number.isFinite(start) ? start : parts[0]?.start, end)
}

export function lyricsNext(raw: string) {
  const rows: Line[] = [],
    ids = new Map<string, Line>(),
    times = new Map<number, Line>()
  let track: 'sub' | 'roman' | undefined,
    last: Line | undefined,
    language = '',
    bg = 0,
    millis = false,
    lys = false
  const seen = new Set<string>()
  for (const s of raw.split('\n')) {
    const m = s.match(/^\[([^\]]+)\](.*)$/)
    if (!m) continue
    const [, label, body] = m
    if (/^(?:translate|translation|transliteration|lyrics):/i.test(label)) {
      track = /^lyrics:/i.test(label) ? undefined : /^transliteration:/i.test(label) ? 'roman' : 'sub'
      language = label.match(/language@([\w-]+)/i)?.[1] || ''
      lys = !track && /format@Lyricify Syllable/i.test(label)
      millis = lys || (!track && /format@QRC/i.test(label))
      last = undefined
      continue
    }
    if (label.startsWith('lang:')) language = label.slice(5)
    if (!body) continue
    const [from, to, agent, id] = label.split(',')
    const start = lys ? NaN : millis ? number(from) : clock(from)
    if (track) {
      const isBg = from === 'x-bg'
      const target = isBg ? last?.backing?.[bg++] : (ids.get(to || from) ?? times.get(start))
      if (!target) continue
      if (!isBg) {
        last = target
        bg = 0
      }
      if (target[track] && !/^zh\b/i.test(language)) continue
      const attached = syllables(
        body,
        Math.round(target.time * 1000),
        target.endTime == null ? undefined : Math.round(target.endTime * 1000)
      )
      target[track] = attached.text
      if (attached.words.length) target[track === 'sub' ? 'subWords' : 'romanWords'] = attached.words
      continue
    }
    const bgLine = from === 'x-bg' || (lys && /^[78]$/.test(from))
    if (!Number.isFinite(start) && !bgLine && !(lys && /^\d+$/.test(from))) continue
    if (bgLine && !last) continue
    const row = syllables(
      body,
      bgLine && !/[<[(]\d/.test(body) ? Math.round(last!.time * 1000) : start,
      to ? (millis ? start + number(to) : clock(to)) : undefined,
      millis
    )
    if (lys) row.side = /^[58]$/.test(from) ? 'end' : 'start'
    if (id) {
      if (ids.has(id)) throw Error('Duplicate lyric ID')
      ids.set(id, row)
      row.id = id
    }
    if (agent) {
      row.agent = agent
      seen.add(agent)
      row.side = agent === seen.values().next().value ? 'start' : 'end'
    }
    if (last && (bgLine || /^B\d+$/.test(id || ''))) (last.backing ??= []).push(row)
    else {
      rows.push(row)
      last = row
      times.set(Math.round(row.time * 1000), row)
    }
  }
  return timeline(rows)
}
