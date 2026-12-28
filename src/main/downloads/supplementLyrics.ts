import { parseLyric } from '../../core/lyrics'
import { stamp } from '../../core/neteaseLyrics'
import type { SourceLyrics } from '../../services/lyrics/sourceLyrics'

// 完整保留各来源文件。其他来源可能分行不同，仅关联文本及邻近时间均吻合的行。
export function supplementLyrics(original: SourceLyrics, other: SourceLyrics): SourceLyrics {
  const trans = !original.translation && !original.tracks.trans && other.translation
  const roma = !original.roman && !original.tracks.roma && other.roman
  if (!trans && !roma) return original
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const main = parseLyric(original.lyric, '', '', original.voices)
  const extra = parseLyric(other.lyric, other.translation, other.roman, other.voices)
  const rows = { trans: [] as string[], roma: [] as string[] }
  let start = 0
  for (const line of main) {
    if (line.time < 0 || line.kind) continue
    const text = normalize(line.text)
    if (!text) continue
    while (start < extra.length && extra[start].time < line.time - 2) start++
    let best = -1
    for (let i = start; i < extra.length && i < start + 16 && extra[i].time <= line.time + 2; i++) {
      const item = extra[i]
      if (item.time < 0 || item.kind || normalize(item.text) !== text) continue
      if (best === -1 || Math.abs(item.time - line.time) < Math.abs(extra[best].time - line.time)) best = i
    }
    if (best === -1) continue
    start = best + 1
    const { sub, roman } = extra[best]
    const time = stamp(Math.round(line.time * 1000))
    if (trans && sub?.trim()) rows.trans.push(time + sub)
    if (roma && roman?.trim()) rows.roma.push(time + roman)
  }
  const tracks = { ...original.tracks }
  const header = /\[offset:/i.test(original.lyric) ? '[offset:0]\n' : ''
  for (const k of ['trans', 'roma'] as const) {
    if (rows[k].length) tracks[k] = { format: 'lrc', bytes: Buffer.from(header + rows[k].join('\n')) }
  }
  return { ...original, tracks }
}
