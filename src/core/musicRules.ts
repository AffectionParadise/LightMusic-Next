import { matchesMusic, matchesWords, musicTerms, type MusicFilter, type MusicRow } from './localMusic'

export const orders = ['original', 'added', 'title', 'duration', 'quality'] as const
export type MusicRule = {
  name: string
  conditions: MusicFilter
  query: string
  mode: 'all' | 'any'
  exclude: string
  limit: number
  days: number
  order: (typeof orders)[number]
}
export const defaultRule: MusicRule = {
  name: '',
  conditions: {},
  query: '',
  mode: 'all',
  exclude: '',
  limit: 0,
  days: 0,
  order: 'original'
}
export const ruleKey = 'lightmusic.smart-playlists.v1'
export function readRules(raw: string): MusicRule[] {
  const allowed = [
    'tags',
    'format',
    'quality',
    'cover',
    'lyrics',
    'state',
    'played',
    'min',
    'max',
    'yearFrom',
    'yearTo',
    'genre',
    'minBpm',
    'maxBpm',
    'media'
  ]
  try {
    const items = JSON.parse(raw)
    if (!Array.isArray(items)) return []
    return items
      .slice(0, 64)
      .filter(
        (r) =>
          r &&
          typeof r.name === 'string' &&
          r.name.trim() &&
          r.name.length <= 100 &&
          typeof r.query === 'string' &&
          r.query.length <= 256 &&
          typeof r.exclude === 'string' &&
          r.exclude.length <= 256 &&
          ['all', 'any'].includes(r.mode) &&
          orders.includes(r.order) &&
          Number.isInteger(r.limit) &&
          r.limit >= 0 &&
          r.limit <= 200000 &&
          Number.isInteger(r.days) &&
          r.days >= 0 &&
          r.days <= 36500 &&
          r.conditions &&
          typeof r.conditions === 'object' &&
          !Array.isArray(r.conditions) &&
          Object.entries(r.conditions).every(
            ([key, v]) => allowed.includes(key) && typeof v === 'string' && v.length <= 256
          )
      )
  } catch {
    return []
  }
}
export function smartRows(
  rows: MusicRow[],
  text: string[],
  rule: MusicRule,
  played: Set<string>,
  liked: Set<string>,
  aliases?: Set<number>,
  now = Date.now()
) {
  const { conditions, mode, days, order, limit } = rule
  const terms = musicTerms(rule.query),
    exclude = musicTerms(rule.exclude)
  const predicates = Object.entries(conditions)
    .filter(([, v]) => v)
    .map(([k, v]) => ({ [k]: v }))
  const after = now - days * 86400000
  const result = rows.filter(({ t }, i) => {
    if (days && (!t.addedAt || t.addedAt < after || t.addedAt > now)) return false
    if (exclude.some((term) => text[i].includes(term))) return false
    if (terms.length && !matchesWords(text[i], terms) && !aliases?.has(i)) return false
    if (mode === 'any' && predicates.length)
      return predicates.some((f) => matchesMusic(t, f, played, liked))
    return matchesMusic(t, conditions, played, liked)
  })
  if (order === 'added') result.sort((a, b) => (b.t.addedAt || 0) - (a.t.addedAt || 0))
  if (order === 'duration') result.sort((a, b) => b.t.duration - a.t.duration)
  if (order === 'title') {
    const collator = new Intl.Collator(undefined, { numeric: true })
    result.sort((a, b) => collator.compare(a.t.title, b.t.title))
  }
  if (order === 'quality')
    result.sort(
      (a, b) =>
        Number(!!b.t.lossless) - Number(!!a.t.lossless) ||
        (b.t.bitDepth || 0) - (a.t.bitDepth || 0) ||
        (b.t.sampleRate || 0) - (a.t.sampleRate || 0) ||
        (b.t.bitrate || 0) - (a.t.bitrate || 0)
    )
  return limit ? result.slice(0, limit) : result
}
