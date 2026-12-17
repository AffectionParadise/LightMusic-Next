import type { LyricHit } from '../../shared/model'

// These fields vary from a few marked-up lines to an entire LRC file. Keep
// offsets against the original text so highlights never have to render HTML.
const credit =
  /^(?:(?:歌曲名|歌手名|专辑名)(?:\s|[:：])|(?:作?[词曲詞]|编曲|制作人|演唱|編曲|词\s*Lyricist|曲\s*Composer|lyrics by|written by|composed by)\s*[:：∶])/i

function lines(raw: unknown) {
  const text = Array.isArray(raw)
    ? raw
        .slice(0, 1000)
        .filter((s) => typeof s === 'string')
        .join('\n')
    : typeof raw === 'string'
      ? raw
      : ''
  return text
    .slice(0, 64000)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[a-z][^<>\n]{0,256}>|<\d+(?:,\d+)+>/gi, '')
    .replace(/^\s*@migu music@\s*[^\r\n]* - [^\r\n]*/i, '')
    .replace(/\[(?:\d+:\d+(?:[.:]\d+)?|\d+,\d+)\]/g, '\n')
    .replace(/\[(?:ar|al|ti|by|offset):[^\]\n]*\]/gi, '')
    .replace(
      /&(?:nbsp|amp|lt|gt|quot|apos|#39);/gi,
      (s) =>
        ({
          '&nbsp;': ' ',
          '&amp;': '&',
          '&lt;': '<',
          '&gt;': '>',
          '&quot;': '"',
          '&apos;': "'",
          '&#39;': "'"
        })[s.toLowerCase()] ?? s
    )
    .split(/[\r\n]+|[ \t]{2,}/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line, i, all) => {
      if (credit.test(line)) return false
      return !(i === 0 && credit.test(all[1] || ''))
    })
    .join('\n')
}

function fold(s: string) {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{Z}\p{P}\s\u200b\ufeff]/gu, '')
}

type Ranges = LyricHit['ranges']

function excerpt(text: string, matches: Ranges): LyricHit {
  const [start, finish] = matches[0]
  let left = text.lastIndexOf('\n', start) + 1
  let right = text.indexOf('\n', finish)
  if (right < 0) right = text.length
  // Include a little adjacent context for short lines, without burying the hit.
  if (right - left < 26 && right < text.length) {
    const next = text.indexOf('\n', right + 1)
    right = next < 0 ? text.length : next
  }
  left = Math.max(left, start - 28)
  right = Math.min(right, Math.max(finish + 18, left + 68))
  if (/[\uDC00-\uDFFF]/.test(text.charAt(left))) left--
  if (/[\uDC00-\uDFFF]/.test(text.charAt(right))) right++
  const prefix = left && text[left - 1] !== '\n' ? '…' : ''
  const suffix = right < text.length && text[right] !== '\n' ? '…' : ''
  const offset = prefix.length - left
  const ranges: Ranges = matches.filter(([, b]) => b <= right).map(([a, b]) => [a + offset, b + offset])
  return { text: prefix + text.slice(left, right) + suffix, ranges }
}

function find(text: string, query: string): LyricHit | undefined {
  // Full-width forms, punctuation and line breaks can change the UTF-16 length.
  const offsets: number[] = []
  let normalized = ''
  let end = 0
  for (const char of text) {
    const key = fold(char)
    for (let i = 0; i < key.length; i++) offsets.push(end)
    normalized += key
    end += char.length
  }
  const matches: Ranges = []
  for (let i = normalized.indexOf(query); i >= 0; i = normalized.indexOf(query, i + query.length)) {
    const start = offsets[i]
    if (matches.length && start > matches[0][1] + 68) break
    const last = offsets[i + query.length - 1]
    const stop = last + (text.codePointAt(last)! > 0xffff ? 2 : 1)
    if (stop - start <= 400 && start >= (matches.at(-1)?.[1] ?? 0)) matches.push([start, stop])
  }
  if (matches.length) return excerpt(text, matches)
}

// Providers also return nearby words or a different word order. Require all
// terms on one line and highlight only the characters that actually occur.
function nearbyWords(text: string, words: string[]): LyricHit | undefined {
  for (const line of text.split('\n')) {
    const lower = line.toLowerCase()
    if (lower.length !== line.length) continue
    const ranges: Ranges = []
    for (const word of words) {
      let i = lower.indexOf(word)
      while (
        i >= 0 &&
        (ranges.some(([a, b]) => i < b && i + word.length > a) ||
          (/[a-z]/.test(word[0]) && /[a-z]/.test(lower.charAt(i - 1))))
      )
        i = lower.indexOf(word, i + 1)
      if (i < 0) break
      ranges.push([i, i + word.length])
    }
    if (ranges.length !== words.length) continue
    ranges.sort(([a], [b]) => a - b)
    if (ranges.at(-1)![1] - ranges[0][0] > words.join('').length + 12) continue
    const result = excerpt(line, ranges)
    if (result.ranges.length === words.length) return result
  }
}

export function lyricHit(term: string, ...fields: unknown[]): LyricHit | undefined {
  const query = fold(term)
  if (!query) return
  const candidates = new Set<string>()
  for (const field of fields) {
    const text = lines(field)
    if (!text || candidates.has(text)) continue
    const hit = find(text, query)
    if (hit) return hit
    candidates.add(text)
  }
  const words =
    /^\p{Script=Han}{4}$/u.test(query) && query.length === 4
      ? [query.slice(0, 2), query.slice(2)]
      : term.trim().toLowerCase().split(/\s+/)
  if (words.length < 2 || words.length > 8) return
  for (const text of candidates) {
    const hit = nearbyWords(text, words)
    if (hit) return hit
  }
}
