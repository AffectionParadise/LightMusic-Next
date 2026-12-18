import { hitKey, type Hit } from './searchHit'
import { searchMatcher, fallbackMatcher, compareEvidence, type SearchEvidence } from './searchRelevance'
import { sameRecording, splitArtists, knownArtist } from './match'

export { hitKey, type Hit }
export type RankOptions = {
  kind?: string
  legacy?: boolean
  diversity?: boolean
  fusion?: number
  fuzzy?: boolean
  phonetic?: (title: string) => string
}

// Retained as an offline control and independent rollback path.
const normalize = (s: string) =>
  s
    .slice(0, 512)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, '')
const variants =
  /(?:现场|演唱会|混音|翻唱|伴奏|纯音乐|加速|慢速|钢琴版|live|remix|cover|instrumental|karaoke)/gi
function legacyMatcher(term: string) {
  const q = normalize(term)
  const wanted = term.match(variants)?.map(normalize) || []
  return (item: Hit): SearchEvidence => {
    const label = item.title || item.name || ''
    const title = normalize(label)
    const artist = normalize(item.artist || item.by || '')
    const full = title + artist
    const album = normalize(item.album || '')
    const excerpt = normalize(item.lyricHit?.text || '')
    const mismatch = wanted.length ? !wanted.every((x) => title.includes(x)) : !!label.match(variants)
    const relevance =
      title === q ||
      full === q ||
      artist + title === q ||
      (album && (title + album === q || full + album === q)) ||
      (q && excerpt.includes(q))
        ? 0
        : q && (title.startsWith(q) || artist === q || (artist && q.includes(artist) && q.includes(title)))
          ? 1
          : q && (full.includes(q) || q.includes(title))
            ? 2
            : 3
    const grade = (mismatch && ![full, title, artist + title].includes(q) ? 5 : 0) + relevance
    return { grade, evidence: 0, coverage: 0, reason: 'legacy' }
  }
}

export type Ranked<T extends Hit> = {
  item: T
  key: string
  scope: number
  match: SearchEvidence
  rank: number
  index: number
}
const tier = <T extends Hit>(a: Ranked<T>, b: Ranked<T>) =>
  a.scope - b.scope || compareEvidence(a.match, b.match)

function recordingGroups<T extends Hit>(rows: Ranked<T>[]) {
  const buckets = new Map<string, Ranked<T>[]>()
  const groups = new Map<string, string>()
  const norm = (s: string) => s.slice(0, 512).normalize('NFKC').trim().toLowerCase()
  for (const row of rows) {
    const t = row.item
    if (
      !t.title ||
      !t.album?.trim() ||
      !t.artist ||
      !t.duration ||
      t.duration <= 0 ||
      t.video ||
      !Number.isFinite(t.duration)
    )
      continue
    const names = t.credits?.length
      ? t.credits.slice(0, 32).map((c) => norm(c.name))
      : splitArtists(t.artist)
    if (!names.length || !names.every(knownArtist)) continue
    // Keep all qualifiers and punctuation. Never group by a relaxed title key.
    const key = JSON.stringify([norm(t.title), names.sort(), norm(t.album)])
    const bucket = buckets.get(key)
    if (bucket) bucket.push(row)
    else buckets.set(key, [row])
  }
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue
    bucket.sort((a, b) => a.item.duration! - b.item.duration!)
    let anchor = bucket[0]
    for (const row of bucket) {
      const ref = anchor.item
      const t = row.item
      if (
        row !== anchor &&
        !sameRecording(
          { title: ref.title!, artist: ref.artist!, album: ref.album!, duration: ref.duration! },
          { title: t.title!, artist: t.artist!, album: t.album!, duration: t.duration! }
        )
      )
        anchor = row
      groups.set(row.key, anchor.key)
    }
  }
  return groups
}

// The first representative always keeps its own provider and identity. Deferred
// rows are reinserted in their original relative order, even when all are copies.
function diversify<T extends Hit>(rows: Ranked<T>[], pinned: Ranked<T>[], k?: number) {
  const slots = 5 - pinned.length
  if (slots <= 0 || rows.length < 2) return rows
  const groups = recordingGroups([...pinned, ...rows])
  if (!groups.size) return rows
  const group = (r: Ranked<T>) => groups.get(r.key) ?? r.key
  const seen = new Set(pinned.map(group))
  const result: Ranked<T>[] = []
  let start = 0
  while (start < rows.length && start < slots) {
    let end = start + 1
    while (end < rows.length && !tier(rows[start], rows[end])) end++
    const block = rows.slice(start, end)
    const reps: Ranked<T>[] = []
    const scores = new Map<string, number>()
    const votes = new Set<string>()
    for (const r of block) {
      const id = group(r)
      if (!seen.has(id)) {
        reps.push(r)
        seen.add(id)
      }
      if (k && k > 0) {
        const vote = JSON.stringify([id, r.item.source])
        if (!votes.has(vote)) scores.set(id, (scores.get(id) || 0) + 1 / (k + r.rank))
        votes.add(vote)
      }
    }
    if (k && k > 0) reps.sort((a, b) => (scores.get(group(b)) || 0) - (scores.get(group(a)) || 0))
    const selected = new Set(reps.slice(0, slots - start))
    result.push(...selected, ...block.filter((r) => !selected.has(r)))
    start = end
  }
  return result.concat(rows.slice(start))
}

const neutral: SearchEvidence = { grade: 4, evidence: 7, coverage: 0, reason: 'unranked' }

// Construct once per lookup, never retain user text across requests.
export function createRanker(
  term: string,
  aggregate: boolean,
  originalOrder: boolean,
  options: RankOptions = {}
) {
  const enabled = aggregate && !originalOrder
  const kind = options.kind ?? 'music'
  const matcher = !enabled ? undefined : options.legacy ? legacyMatcher(term) : searchMatcher(term, kind)
  const fallback =
    enabled && !options.legacy && kind === 'music' && (options.fuzzy || options.phonetic)
      ? fallbackMatcher(term, !!options.fuzzy, options.phonetic)
      : undefined
  return function rank<T extends Hit>(groups: T[][], published: T[] = []) {
    const entries: Ranked<T>[] = []
    const seen = new Set<string>()
    const count = Math.max(0, ...groups.map((group) => group.length))
    for (let n = 0; n < count; n++) {
      for (const [index, group] of groups.entries()) {
        const item = group[n]
        if (!item) continue
        const key = hitKey(item)
        if (seen.has(key)) continue
        seen.add(key)
        entries.push({
          item,
          key,
          scope: item.suggestion ? 2 : item.catalogueMatch ? 1 : 0,
          match: matcher?.(item) ?? neutral,
          rank: n + 1,
          index
        })
      }
    }
    if (enabled) {
      if (fallback && !entries.some((e) => !e.scope && e.match.grade <= 1)) {
        // No preference between homophones or competing corrections. Keep
        // multiple providers of the same literal title eligible together.
        const matches: [Ranked<T>, SearchEvidence][] = []
        const titles = new Set<string>()
        for (const entry of entries) {
          if (entry.scope || entry.match.grade !== 4) continue
          const evidence = fallback(entry.item)
          if (!evidence) continue
          titles.add((entry.item.title || entry.item.name || '').normalize('NFKC').toLowerCase().trim())
          if (titles.size > 1) break
          matches.push([entry, evidence])
        }
        if (titles.size === 1) for (const [entry, evidence] of matches) entry.match = evidence
      }
      entries.sort(
        (a, b) =>
          tier(a, b) || a.rank - b.rank || a.index - b.index || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
      )
    }
    let rest = entries
    const head: Ranked<T>[] = []
    if (published.length) {
      const remaining = new Map(entries.map((r) => [r.key, r]))
      for (const item of published) {
        const key = hitKey(item)
        head.push(remaining.get(key) ?? { item, key, scope: 0, match: neutral, rank: 0, index: 0 })
        remaining.delete(key)
      }
      rest = [...remaining.values()]
    }
    if (enabled && kind === 'music' && !options.legacy && options.diversity !== false)
      rest = diversify(rest, head, options.fusion)
    return head.concat(rest)
  }
}

export function orderResults<T extends Hit>(
  groups: T[][],
  term: string,
  aggregate: boolean,
  originalOrder = false,
  published: T[] = [],
  options: RankOptions = {}
) {
  const kind = options.kind ?? (groups.some((g) => g.some((t) => t.lyricHit)) ? 'lyricSearch' : 'music')
  return createRanker(term, aggregate, originalOrder, { ...options, kind })(groups, published).map(
    (r) => r.item
  )
}
