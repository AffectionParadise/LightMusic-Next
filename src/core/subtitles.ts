import type { SubtitleRow } from '../shared/playbackTools'
function unescapeCue(raw: string) {
  const chars: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    nbsp: '\u00a0',
    quot: '"',
    apos: "'",
    lrm: '\u200e',
    rlm: '\u200f'
  }
  return raw.replace(
    /&(amp|lt|gt|nbsp|quot|apos|lrm|rlm|#x[a-f0-9]{1,6}|#\d{1,7});/gi,
    (whole, key: string) => {
      if (key[0] !== '#') return chars[key.toLowerCase()] ?? whole
      const cp = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1))
      return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : whole
    }
  )
}
function placement(settings: string) {
  const layout: NonNullable<SubtitleRow['layout']> = {}
  for (const token of settings.trim().split(/\s+/)) {
    const [key, value] = token.split(':')
    if (key === 'vertical' && (value === 'rl' || value === 'lr')) layout.vertical = value
    if (
      key === 'align' &&
      (value === 'start' || value === 'left' || value === 'right' || value === 'end' || value === 'center')
    )
      layout.align = value
    if (key === 'size' || key === 'position' || key === 'line') {
      const n = value?.match(/^(\d{1,3}(?:\.\d+)?)%(?:,.*)?$/)
      if (n && +n[1] <= 100) layout[key] = +n[1]
    }
  }
  return Object.keys(layout).length ? layout : undefined
}
export function subtitles(input: string) {
  if (input.length > 4194304) throw Error('字幕文件太大')
  const cues: SubtitleRow[] = []
  const vtt = /^\s*WEBVTT\b/.test(input)
  function seconds(t: string) {
    return t
      .replace(',', '.')
      .split(':')
      .reduce((s, x) => s * 60 + Number(x), 0)
  }
  for (const part of input.replace(/\r/g, '').split(/\n[ \t]*\n/)) {
    if (/^\s*(?:NOTE|REGION|STYLE)(?:[ \t\n]|$)/.test(part)) continue
    const lines = part.split('\n')
    if (lines.some((x) => x.length > 2048)) throw Error('字幕行太长')
    const i = lines.findIndex((l) => l.includes('-->'))
    if (i < 0) continue
    const result = lines[i].match(
      /^\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{1,3})/
    )
    if (!result) continue
    const start = seconds(result[1]),
      end = seconds(result[2]),
      text = lines
        .slice(i + 1)
        .join('\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .trim()
    const voices = Array.from(
      lines
        .slice(i + 1)
        .join('\n')
        .matchAll(/<v(?:\.[^\s>]+)*[ \t]+([^>]{1,96})>/gi)
    )
    const speaker = voices.length === 1 ? unescapeCue(voices[0][1].trim()) : ''
    if (text && end > start && Number.isFinite(end)) {
      const cue: SubtitleRow = { start, end, text: unescapeCue(text), ...(speaker ? { speaker } : {}) }
      if (vtt) {
        const layout = placement(lines[i].slice(result[0].length))
        if (layout) cue.layout = layout
        const runs: { time: number; text: string }[] = []
        let at = start
        const body = lines
          .slice(i + 1)
          .join('\n')
          .replace(/<br\s*\/?>/gi, '\n')
        for (const token of body.split(/(<[^>]*>)/g)) {
          if (token.startsWith('<')) {
            if (/^<(?:\d+:)?\d\d:\d\d\.\d{3}>$/.test(token)) {
              const t = seconds(token.slice(1, -1))
              if (t > at && t < end) at = t
            }
          } else if (token) runs.push({ time: at, text: unescapeCue(token) })
        }
        if (at > start && runs.length > 1 && runs.length <= 1024) cue.runs = runs
      }
      cues.push(cue)
    }
  }
  if (!cues.length) throw Error('未识别有效字幕')
  return cues.sort((a, b) => a.start - b.start)
}
