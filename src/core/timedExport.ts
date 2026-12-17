import type { SubtitleRow } from '../shared/playbackTools'

function clock(ms: number, format: string) {
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const time =
    pad((ms / 60000) % 60) +
    ':' +
    pad((ms / 1000) % 60) +
    (format === 'srt' ? ',' : '.') +
    String(ms % 1000).padStart(3, '0')
  return format === 'lrc' ? '[' + pad(ms / 60000) + time.slice(2) + ']' : pad(ms / 3600000) + ':' + time
}
export function timedExport(rows: SubtitleRow[], format: string, offset = 0, scale = 1) {
  if (!['lrc', 'srt', 'vtt'].includes(format) || !Number.isFinite(scale) || scale <= 0) return ''
  const cues: string[] = []
  for (const row of rows) {
    const start = Math.max(0, Math.round(((row.start - offset) * 1000) / scale))
    const end = Math.round(((row.end - offset) * 1000) / scale)
    const body = row.text?.trim().replace(/\r\n?|\n\s*\n/g, '\n')
    if (!body || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start) continue
    const time = clock(start, format)
    if (format === 'lrc') cues.push(time + body.replace(/\n/g, ' / '))
    else {
      const safe = body.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      cues.push(
        (format === 'srt' ? cues.length + 1 + '\n' : '') + time + ' --> ' + clock(end, format) + '\n' + safe
      )
    }
  }
  if (!cues.length) return ''
  return (format === 'vtt' ? 'WEBVTT\n\n' : '') + cues.join(format === 'lrc' ? '\n' : '\n\n') + '\n'
}
