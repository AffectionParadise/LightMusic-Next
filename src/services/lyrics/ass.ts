import type { SubtitleRow } from '../../shared/playbackTools'

// Keep the complete document for libass. The text view is for accessibility,
// editing, export and machines without a working WebAssembly renderer.
export type AssDocument = {
  source: string[]
  events: Map<number, { original: SubtitleRow; fields: string[]; start: number; end: number }>
}
function seconds(s: string) {
  const m = s.trim().match(/^(\d+):([0-5]\d):([0-5]\d)(?:[.,](\d{1,3}))?$/)
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + Number('0.' + (m[4] || 0)) : NaN
}
function clock(value: number) {
  const n = Math.round(value * 100),
    pad = (v: number) => String(Math.floor(v)).padStart(2, '0')
  return (
    Math.floor(n / 360000) + ':' + pad((n / 6000) % 60) + ':' + pad((n / 100) % 60) + '.' + pad(n % 100)
  )
}
function plain(text: string) {
  let drawing = false,
    out = ''
  for (const part of text.split(/(\{[^{}\r\n]*\})/)) {
    if (part.startsWith('{') && part.endsWith('}')) {
      for (const m of part.matchAll(/\\p(\d+)|\\r\b/g)) drawing = Number(m[1]) > 0
    } else if (!drawing) out += part
  }
  return out
    .replace(/\\[Nn]/g, '\n')
    .replace(/\\h/g, '\u00a0')
    .trim()
}
export function assTrack(raw: string, label: string) {
  const source = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  if (source.length > 150000) throw Error('ASS document too large')
  const ass: AssDocument = { source, events: new Map() }
  const cues: SubtitleRow[] = []
  let section = '',
    start = 1,
    end = 2,
    count = 10
  for (const [line, s] of source.entries()) {
    const header = s.match(/^\s*\[([^\]]+)\]/)
    if (header) {
      section = header[1].toLowerCase()
      continue
    }
    if (section !== 'events') continue
    if (/^\s*format\s*:/i.test(s)) {
      const names = s
        .slice(s.indexOf(':') + 1)
        .split(',')
        .map((n) => n.trim().toLowerCase())
      if (
        names.at(-1) === 'text' &&
        names.includes('start') &&
        names.includes('end') &&
        names.length <= 32
      ) {
        start = names.indexOf('start')
        end = names.indexOf('end')
        count = names.length
      }
    }
    if (!/^\s*dialogue\s*:/i.test(s) || s.length > 65536) continue
    const fields = s
      .slice(s.indexOf(':') + 1)
      .trimStart()
      .split(',')
    if (fields.length < count) continue
    fields.push(fields.splice(count - 1).join(','))
    const a = seconds(fields[start]),
      b = seconds(fields[end])
    if (!Number.isFinite(a) || !(b > a) || b > 604800) continue
    const original = { start: a, end: b, text: plain(fields.at(-1)!), assLine: line }
    cues.push(original)
    ass.events.set(line, { original, fields, start, end })
    if (cues.length > 60000) throw Error('Too many subtitle events')
  }
  if (!cues.length) return
  const styled = /^\s*\[script info\]/im.test(raw)
  return { label, cues: cues.sort((a, b) => a.start - b.start), ass: styled ? ass : undefined }
}
export function renderScript(doc: AssDocument, cues: SubtitleRow[]) {
  const lines = doc.source.slice()
  for (const cue of cues) {
    if (cue.assLine == null) continue
    const row = doc.events.get(cue.assLine)
    if (!row || cue === row.original) continue
    const fields = row.fields.slice()
    fields[row.start] = clock(cue.start)
    fields[row.end] = clock(cue.end)
    if (cue.text !== row.original.text) {
      const body = fields.at(-1)!
      const prefix = body.match(/^(?:\{[^{}]*\})+/)?.[0] || ''
      // Keep positioning and typography. Stale syllable lengths cannot safely
      // be re-used after a rewrite. Braces entered in a text field are literal.
      fields[fields.length - 1] =
        prefix.replace(/\\(?:[kK][fo]?|kt)\d+/g, '') +
        cue.text.replace(/\r?\n/g, '\\N').replace(/\{/g, '｛').replace(/\}/g, '｝')
    }
    lines[cue.assLine] = 'Dialogue: ' + fields.join(',')
  }
  return lines.join('\n')
}
