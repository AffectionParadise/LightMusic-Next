export function subtitles(input: string) {
  if (input.length > 4194304) throw Error('字幕文件太大')
  const cues: { start: number; end: number; text: string }[] = []
  function seconds(t: string) {
    return t
      .replace(',', '.')
      .split(':')
      .reduce((s, x) => s * 60 + Number(x), 0)
  }
  for (const part of input.replace(/\r/g, '').split(/\n[ \t]*\n/)) {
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
        .replace(/<[^>]*>/g, '')
        .trim()
    if (text && end > start && Number.isFinite(end)) cues.push({ start, end, text })
  }
  if (!cues.length) throw Error('未识别有效字幕')
  return cues.sort((a, b) => a.start - b.start)
}
