import { knownArtist, recordingTitle, simplifyChinese, splitArtists } from './match'
import type { Hit } from './searchHit'

export type SearchEvidence = {
  grade: number
  evidence: number
  coverage: number
  reason: string
}
const strict = (s = '') => s.slice(0, 512).normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ')
const loose = (s: string) => s.replace(/[\p{P}\p{S}\s]+/gu, '')
const length = (s: string) => [...s.replace(/\s/g, '')].length
const match = (grade: number, evidence: number, reason: string, coverage = 1): SearchEvidence => ({
  grade,
  evidence,
  reason,
  coverage
})
export const compareEvidence = (a: SearchEvidence, b: SearchEvidence) =>
  a.grade - b.grade || a.evidence - b.evidence || b.coverage - a.coverage

// Preserve literal titles (including "Live") separately from their musical interpretation.
function subject(raw: string, versions: boolean) {
  let base = raw,
    main = raw,
    alias = ''
  const labels = new Map<string, string>()
  if (versions) {
    // More than one suffix can be explicit, e.g. "现场 伴奏".
    for (let i = 0; i < 4; i++) {
      const parsed = recordingTitle(base)
      if (!parsed.base) break
      for (const [key, detail] of parsed.labels) if (!labels.has(key)) labels.set(key, detail)
      main = strict(parsed.primary)
      alias = strict(parsed.alternate)
      if (base === parsed.base || !parsed.labels.size) break
      base = strict(parsed.base)
    }
  }
  return { base, main, alias, labels }
}
type Subject = ReturnType<typeof subject>
function constraints(want: Subject, got: Subject) {
  let missing = 0,
    conflict = false
  for (const [key, detail] of want.labels) {
    const actual = got.labels.get(key)
    if (actual === undefined || (detail && !actual)) missing++
    else if (detail && actual !== detail) conflict = true
  }
  const extra = [...got.labels.keys()].some((k) => !want.labels.has(k))
  if (missing && extra) conflict = true
  return { missing, conflict, extra }
}

function splits(s: string) {
  const cuts = [...s.matchAll(/\s+[-–—/|]\s+|[、,;:|]\s*|\s+/gu)]
  const ordered = cuts.filter((m) => m[0].trim())
  for (let i = 0; i < Math.ceil(cuts.length / 2); i++)
    for (const cut of [cuts[i], cuts[cuts.length - i - 1]])
      if (!cut[0].trim() && !ordered.includes(cut)) ordered.push(cut)
  return ordered.slice(0, 8).flatMap((m) => {
    const a = s.slice(0, m.index).trim(),
      b = s.slice(m.index + m[0].length).trim()
    return a && b
      ? [
          [a, b],
          [b, a]
        ]
      : []
  })
}

const noise =
  /(?:粉丝|关注|播放|首歌|收听|歌曲数|专辑数|作品数|\d+\s*(?:首|张|期|万|亿|fans|plays|tracks)|^https?:)/iu
function creditsOf(row: Hit, kind: string) {
  if (kind === 'user' || kind === 'artist' || kind === 'lyricSearch') return []
  const structured = row.credits
    ?.slice(0, 32)
    .map((c) => strict(c.name))
    .filter(knownArtist)
  if (structured?.length) return [...new Set(structured)]
  const by = strict(row.artist || row.by)
  if (!by || (!row.artist && noise.test(by))) return []
  return [...new Set([by, ...splitArtists(by)].filter(knownArtist))]
}

// Match whole names, longest first, consuming each span only once. A repeated
// name cannot satisfy a missing second artist. Album is an optional last field.
function creditCoverage(rest: string, names: string[], album: string) {
  if (!rest) return { missing: false, conflict: false, covered: 0 }
  if (rest === album || names.includes(rest))
    return { missing: false, conflict: false, covered: length(rest) }
  let left = rest,
    covered = 0
  if (album && left.endsWith(' ' + album)) {
    left = left.slice(0, -album.length).trim()
    covered = length(album)
  }
  // Match complete names even if a different requested member is missing.
  // Spaces within a multiword artist are significant.
  const boundary = /[\s、,;/&+]/u
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    if (!name) continue
    let pos = left.indexOf(name)
    while (pos >= 0) {
      const end = pos + name.length
      if (
        (pos === 0 || boundary.test(left[pos - 1])) &&
        (end === left.length || boundary.test(left[end]))
      ) {
        covered += length(name)
        left = (left.slice(0, pos) + ' ' + left.slice(end)).replace(/^[\s、,;/&+]+|[\s、,;/&+]+$/gu, '')
        break
      }
      pos = left.indexOf(name, pos + 1)
    }
    if (!left) break
  }
  return { missing: !!left, conflict: !!left && !covered && !!names.length, covered }
}

const numbers = (s: string) => s.match(/\p{Nd}+/gu)?.join(' ') || ''
const episode = (s: string) => s.replace(/第\s*0*(\d+)\s*([期集季])/gu, '第$1$2')

// One immutable set of interpretations per request. No feature depends on the
// order in which providers finish, or on the availability of other candidates.
export function searchMatcher(term: string, kind: string) {
  const q = strict(term)
  const music = kind === 'music' || kind === 'mv'
  const lyrics = kind === 'lyricSearch'
  const query = subject(q, music)
  const chars = Math.max(1, length(q))
  const cache = new Map<string, string>()
  function fold(s: string) {
    if (!/\p{Script=Han}/u.test(s)) return s
    let value = cache.get(s)
    if (value === undefined) {
      value = simplifyChinese(s)
      cache.set(s, value)
    }
    return value
  }
  const plans: { title: Subject; rest: string }[] = [{ title: query, rest: '' }]
  if (!lyrics && kind !== 'user' && kind !== 'artist') {
    for (const [title, rest] of splits(query.base)) {
      const part = subject(title, music)
      for (const [label, detail] of query.labels) part.labels.set(label, detail)
      plans.push({ title: part, rest })
      if (plans.length === 16) break
    }
  }
  const stripped = loose(q)
  const subjects = new Map<string, Subject>()
  const parsed = (raw: string) => {
    let result = subjects.get(raw)
    if (!result) {
      result = subject(raw, music)
      subjects.set(raw, result)
    }
    return result
  }
  function evaluate(row: Hit): SearchEvidence {
    const raw = strict(row.title || row.name)
    let best = match(4, 7, 'none', 0)
    if (!q) return best
    if (lyrics) {
      const text = strict(row.lyricHit?.text)
      if (text.includes(q)) return match(0, 0, 'lyric-phrase')
      if (stripped && loose(fold(text)).includes(fold(stripped))) return match(1, 1, 'lyric-normalized')
      if (raw.includes(q)) return match(3, 5, 'title-only')
      return best
    }
    if (raw === q) return match(0, 0, 'literal')
    if (!raw) return best
    const consider = (x: SearchEvidence) => {
      if (compareEvidence(x, best) < 0) best = x
    }
    const names = creditsOf(row, kind)
    const album = kind === 'music' ? strict(row.album) : ''
    if (
      names.some((n) => raw + n === q || n + raw === q || (album && raw + n + album === q)) ||
      (album && raw + album === q)
    )
      return match(0, 0, 'joined')
    if (names.includes(q)) consider(match(1, 3, 'credit'))
    const got = parsed(raw)
    const comparable = fold(got.base)
    for (const { title, rest } of plans) {
      let evidence = 0
      if (got.base !== title.base) {
        if (
          comparable === fold(title.base) ||
          (kind === 'programSearch' && episode(comparable) === episode(fold(title.base)))
        )
          evidence = 1
        else if (got.main && got.main !== got.base && fold(got.main) === fold(title.base)) evidence = 2
        else if (got.alias && fold(got.alias) === fold(title.base)) evidence = 2
        else continue
      }
      const version = constraints(title, got)
      let credit = creditCoverage(rest, names, album)
      if (credit.missing) {
        const converted = creditCoverage(fold(rest), names.map(fold), fold(album))
        if (!converted.missing || converted.covered > credit.covered) {
          credit = converted
          evidence = Math.max(1, evidence)
        }
      }
      const coverage = Math.min(1, (length(title.base) + credit.covered) / chars)
      if (version.conflict || credit.conflict)
        consider(match(3, evidence, version.conflict ? 'version-conflict' : 'credit-conflict', coverage))
      else if (version.missing || credit.missing)
        consider(match(2, evidence, version.missing ? 'version-unknown' : 'credit-incomplete', coverage))
      else if (version.extra || evidence)
        consider(match(1, evidence, version.extra ? 'alternate-version' : 'equivalent'))
      else return match(0, 0, 'all-conditions')
    }
    if (best.grade < 3) return best
    const target = fold(query.base)
    const digits = numbers(target)
    if (digits && digits !== numbers(comparable)) return best
    if (comparable.startsWith(target)) consider(match(3, 4, 'prefix', length(query.base) / chars))
    else if (comparable.includes(target)) consider(match(3, 5, 'substring', length(query.base) / chars))
    else if (target.includes(comparable)) consider(match(3, 5, 'partial', length(comparable) / chars))
    else if (stripped && loose(raw).includes(stripped)) consider(match(3, 6, 'punctuation'))
    else if (kind === 'playlist' && q.split(' ').every((word) => fold(raw).includes(fold(word))))
      consider(match(1, 2, 'theme'))
    return best
  }
  return evaluate
}

// Only tested as a fallback when there are no strong results. Limit the
// comparison to a single edit of the title, never any ID, digits or versions.
function oneEdit(a: string[], b: string[]) {
  if (Math.abs(a.length - b.length) > 1) return false
  let edits = 0,
    i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (a.length >= b.length) i++
    if (b.length >= a.length) j++
  }
  return edits === 1
}

export function fallbackMatcher(term: string, fuzzy: boolean, phonetic?: (title: string) => string) {
  const q = strict(term)
  const letters = [...q]
  if (length(q) < 5 || recordingTitle('track ' + q).labels.size) return
  if (letters.length < 5 || letters.length > 64 || !/^[\p{L}\s]+$/u.test(q) || subject(q, true).labels.size)
    return
  const latin = /^[a-z ]+$/.test(q)
  return (row: Hit) => {
    const raw = strict(row.title || row.name)
    if (!raw || raw.length > 128 || !/^[\p{L}\s]+$/u.test(raw) || subject(raw, true).labels.size) return
    if (
      phonetic &&
      latin &&
      /^\p{Script=Han}+$/u.test(raw) &&
      strict(phonetic(raw)).replaceAll(' ', '') === q.replaceAll(' ', '')
    )
      return match(3, 7, 'phonetic')
    if (fuzzy && length(raw) >= 5 && oneEdit(letters, [...raw]))
      return match(3, 8, 'one-edit', 1 - 1 / letters.length)
  }
}
