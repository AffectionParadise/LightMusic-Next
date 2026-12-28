import { queueKeys, queuePositions, type Entry } from '../../../../core/queue'
import type { State } from '../../../../shared/model'
import { parseQueue, queueMatcher, queueTextSearch } from '../commands/commandSyntax'

// 保持当前、即将播放、剩余的顺序。同一录音的重复项在筛选和移动后仍有独立位置键。
export function miniQueueOrder(queue: Entry[], current: string, upcoming?: readonly string[]) {
  const positions = queuePositions(queue)
  const order = new Set<string>()
  if (positions.has(current)) order.add(current)
  for (const key of upcoming ?? []) if (positions.has(key)) order.add(key)
  for (const key of queueKeys(queue)) order.add(key)
  const keys = [...order]
  const entries = keys.map(key => queue[positions.get(key)!])
  return { keys, entries, row: queuePositions(entries).get }
}

export function miniQueueSearch(order: ReturnType<typeof miniQueueOrder>, tracks: State['tracks']) {
  const { entries, keys, row } = order
  const trackAt = (i: number) => tracks[entries[i].id]
  const text = queueTextSearch(keys, trackAt)
  return (query: string) => {
    if (!query.trim()) return entries
    const parsed = parseQueue(query)
    if (parsed.invalid || parsed.action) return []
    if (/^#\d+$/.test(parsed.query)) {
      // 井号指未筛选迷你队列中显示的序号。
      const index = Number(parsed.query.slice(1)) - 1
      if (!entries[index]) return []
      const track = trackAt(index)
      return track && queueMatcher(parsed)(track, index) ? [entries[index]] : []
    }
    if (!parsed.artist && !parsed.album && parsed.query)
      return text(keys, parsed.query).map(key => entries[row(key)!])
    const match = queueMatcher(parsed)
    return entries.filter((_, i) => {
      const track = trackAt(i)
      return track && match(track, i)
    })
  }
}
