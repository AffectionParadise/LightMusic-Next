// Keep provider, release and recording identity separate from display order.
export type Hit = {
  source?: string
  id: string
  kind?: string
  name?: string
  title?: string
  by?: string
  artist?: string
  album?: string
  lyricHit?: { text: string }
  suggestion?: boolean
  catalogueMatch?: boolean
}
export function hitKey(t: Hit) {
  return JSON.stringify([t.source, t.kind || 'track', t.id])
}
const normalize = (s: string) =>
  s
    .slice(0, 512)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, '')
const variants =
  /(?:现场|演唱会|混音|翻唱|伴奏|纯音乐|加速|慢速|钢琴版|live|remix|cover|instrumental|karaoke)/gi
export function orderResults<T extends Hit>(
  groups: T[][],
  term: string,
  aggregate: boolean,
  originalOrder = false,
  published: T[] = []
) {
  const q = normalize(term)
  const wanted = term.match(variants)?.map(normalize) || []
  const seen = new Set<string>()
  const entries: { item: T; score: number }[] = []
  function append(item: T) {
    const id = hitKey(item)
    if (seen.has(id)) return
    seen.add(id)
    const label = item.title || item.name || ''
    const title = normalize(label)
    const artist = normalize(item.artist || item.by || '')
    const full = title + artist
    const album = normalize(item.album || '')
    const excerpt = normalize(item.lyricHit?.text || '')
    const scope = item.suggestion ? 2 : item.catalogueMatch ? 1 : 0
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
    entries.push({
      item,
      score: scope * 20 + (mismatch && ![full, title, artist + title].includes(q) ? 5 : 0) + relevance
    })
  }
  for (let n = 0; n < Math.max(0, ...groups.map((g) => g.length)); n++)
    for (const group of groups) if (group[n]) append(group[n])
  if (aggregate && !originalOrder) entries.sort((a, b) => a.score - b.score)
  if (!published.length) return entries.map((e) => e.item)
  const remaining = new Map(entries.map(({ item }) => [hitKey(item), item]))
  const head = published.map((item) => {
    const key = hitKey(item)
    const row = remaining.get(key)
    remaining.delete(key)
    return row || item
  })
  return [...head, ...remaining.values()]
}
