import type { ReactNode } from 'react'

type Range = { start: number; end: number }
const glyphs = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

// 队列用 NFKC 分词查找，歌词校时按原句查找。规范化后的下标不能直接切割原文。
export function matchRanges(text: string, terms: readonly string[], compatibility = false) {
  const normalize = (value: string) => compatibility ? value.normalize('NFKC') : value
  const fold = (value: string) => normalize(value).toLowerCase()
  const normalized = normalize(text)
  const source = normalized.toLowerCase()
  const hits: Range[] = []
  for (const word of new Set(terms)) {
    const term = fold(word)
    if (!term) continue
    for (let at = source.indexOf(term); at !== -1; at = source.indexOf(term, at + term.length)) {
      hits.push({ start: at, end: at + term.length })
    }
  }
  if (!hits.length) return hits
  // 连字展开与其他字形合并可能恰好等长，中间的命中位置仍需映射回原文。
  if (normalized !== text || source.length !== text.length || /[\p{M}\u200d\u{10000}-\u{10FFFF}]/u.test(text)) {
    const starts: number[] = [], ends: number[] = []
    for (const { segment, index } of glyphs.segment(text)) {
      const size = fold(segment).length
      for (let i = 0; i < size; i++) {
        starts.push(index)
        ends.push(index + segment.length)
      }
    }
    for (const hit of hits) {
      hit.start = starts[hit.start]
      hit.end = ends[hit.end - 1]
    }
  }
  const ranges: Range[] = []
  for (const hit of hits.sort((a, b) => a.start - b.start)) {
    const last = ranges.at(-1)
    if (last && hit.start <= last.end) last.end = Math.max(last.end, hit.end)
    else ranges.push(hit)
  }
  return ranges
}

export function searchTerms(query: string) {
  return query.normalize('NFKC').trim().split(/\s+/).filter(Boolean)
}

export function highlightKeywords(text: string, terms?: readonly string[]) {
  return terms?.length ? highlightMatches(text, terms, true, 'lookup-match') : text
}

export function highlightMatches(text: string, terms: readonly string[], compatibility = false, className?: string) {
  const ranges = matchRanges(text, terms, compatibility)
  if (!ranges.length) return text
  const parts: ReactNode[] = []
  let pos = 0
  for (const { start, end } of ranges) {
    if (start > pos) parts.push(text.slice(pos, start))
    parts.push(<mark key={start} className={className}>{text.slice(start, end)}</mark>)
    pos = end
  }
  if (pos < text.length) parts.push(text.slice(pos))
  return parts
}
