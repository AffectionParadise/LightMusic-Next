import type { SubtitleRow } from '../shared/playbackTools'
import { readClock } from './lyrics/productionText'
type Row = Record<string, unknown>
const row = (value: unknown): Row => (value && typeof value === 'object' ? (value as Row) : {})
const items = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []
const str = (value: unknown) => (typeof value === 'string' ? value : '')
function decodedText(value: unknown) {
  const s = str(value)
  if (!s.startsWith('{')) return s
  try {
    return str(JSON.parse(s)?.text) || s
  } catch {
    return s
  }
}
function tokensOf(value: unknown) {
  return items(value)
    .flatMap((t) => {
      const p = Number(t.p)
      const word = str(t.text)
      return word.trim() && !/^\[[_\d]|^<\|/.test(word) && t.p != null && p >= 0 && p <= 1
        ? [{ word, p }]
        : []
    })
    .slice(0, 512)
}
export function projectJson(data: unknown, fps = 25) {
  const root = row(data)
  const rows: SubtitleRow[] = []
  let bytes = 0
  const put = (start: number, end: number, body: unknown, extra: Partial<SubtitleRow> = {}) => {
    const text = str(body).trim()
    if (!text || text.length > 16384 || !(start >= 0 && end > start && end <= 604800)) return
    bytes += text.length
    if (rows.length >= 50000 || bytes > 4194304) throw Error('Subtitle budget')
    rows.push({ start, end, text, ...extra })
  }
  const time = (input: unknown) => readClock(str(input), fps)
  if (root.BLOCKS) {
    for (const b of items(root.BLOCKS)) {
      let text = str(b.text)
      try {
        text = decodeURIComponent(text.replace(/\+/g, ' '))
      } catch {
        /* literal % */
      }
      put(Number(b.time_start) / 1000, Number(b.time_end) / 1000, text)
    }
  } else if (row(root.meta).timeFormat === 'FRAMES') {
    const rate = str(row(root.meta).fps)
    const nominal = Number(rate.replace(/^FPS_/, '')) / 100
    const exact: Record<string, number> = {
      FPS_2397: 24000 / 1001,
      FPS_2997: 30000 / 1001,
      FPS_5994: 60000 / 1001
    }
    const hz = exact[rate] || (nominal >= 1 && nominal <= 240 ? nominal : fps)
    const events = Array.isArray(root.events) ? root.events : Object.values(row(root.events))
    for (const e of items(events))
      if (e.eventType === 'TIMED_TEXT_EVENT') put(Number(e.start) / hz, Number(e.end) / hz, e.txt)
  } else if (root.captiondata) {
    for (const group of items(root.captiondata))
      for (const v of items(group.data)) put(Number(v.fromms) / 1000, Number(v.toms) / 1000, v.caption)
  } else if (root.Paragraphs) {
    for (const p of items(root.Paragraphs))
      put(
        Number(p.Start),
        Number(p.End),
        items(p.Lines)
          .map((l) => str(l.Text))
          .join('\n')
      )
  } else if (root.subtitles) {
    for (const v of items(root.subtitles)) {
      const content = Array.isArray(v.content) ? items(v.content) : [row(v.content)]
      const lines = content.map((c) =>
        items(c.text)
          .map((w) => str(w.value))
          .join('')
      )
      put(time(v.tc_in), time(v.tc_out), lines.join('\n'))
    }
  } else if (root.tracks && (root.texts || row(root.materials).texts)) {
    const text = new Map(
      items(root.texts ?? row(root.materials).texts).map((v) => [str(v.id), decodedText(v.content)])
    )
    for (const t of items(root.tracks)) {
      if (t.type !== 'text') continue
      for (const s of items(t.segments)) {
        const range = row(s.target_timerange),
          a = Number(range.start) / 1e6
        if (str(s.material_id)) put(a, a + Number(range.duration) / 1e6, text.get(str(s.material_id)))
      }
    }
  } else if (root.transcription) {
    let turn = 1
    for (const s of items(root.transcription)) {
      const offsets = row(s.offsets)
      const tokens = tokensOf(s.tokens)
      const actor = typeof s.speaker === 'number' ? String(s.speaker) : str(s.speaker)
      const speaker = actor || (typeof s.speaker_turn_next === 'boolean' ? '#' + turn : '')
      put(Number(offsets.from) / 1000, Number(offsets.to) / 1000, s.text, {
        ...(tokens.length ? { tokens } : {}),
        ...(speaker ? { speaker: speaker.slice(0, 96) } : {})
      })
      if (s.speaker_turn_next === true) turn++
    }
  } else if (root.results) {
    for (const r of items(root.results)) {
      const best = items(r.alternatives)[0]
      if (!best || !Array.isArray(best.timestamps)) continue
      const words = best.timestamps.filter(Array.isArray)
      put(Number(words[0]?.[1]), Number(words.at(-1)?.[2]), best.transcript)
    }
  } else if (Array.isArray(root.words) && root.words.every((w) => typeof w?.name === 'string')) {
    for (const w of items(root.words)) put(Number(w.time), Number(w.time) + Number(w.duration), w.name)
  }
  return rows.sort((a, b) => a.start - b.start)
}
