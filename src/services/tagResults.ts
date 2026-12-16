import { asRows, type Results } from './catalogue'

export const pageRows = (list: unknown, page: number) => asRows(list).slice((page - 1) * 30, page * 30)
export const localPage = (result: Results, total: number, page: number): Results => ({
  ...result,
  total,
  more: page * 30 < total
})

// Java may map a label to several backing lists. Preserve the order of each list;
// a failed sibling must not discard the successful results or substitute a default feed.
export async function combineTagged(jobs: Promise<Results>[], signal: AbortSignal): Promise<Results> {
  if (!jobs.length) throw Error('schema unknown tag')
  if (jobs.length === 1) return jobs[0]
  const replies = await Promise.allSettled(jobs)
  signal.throwIfAborted()
  const groups = replies.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  if (!groups.length) {
    const first = replies[0]
    throw first.status === 'rejected' ? first.reason : Error('schema')
  }
  function merge<T extends { id: string }>(lists: T[][]) {
    const seen = new Set<string>(),
      result: T[] = []
    for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++)
      for (const list of lists) {
        const item = list[i]
        if (item && !seen.has(item.id)) {
          seen.add(item.id)
          result.push(item)
        }
      }
    return result
  }
  return {
    items: merge(groups.map((g) => g.items)),
    songs: merge(groups.map((g) => g.songs)),
    more: groups.some((g) => g.more ?? g.items.length + g.songs.length >= 30)
  }
}
