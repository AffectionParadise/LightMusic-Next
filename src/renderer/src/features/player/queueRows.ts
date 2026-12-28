import { queueTextSearch } from '../commands/commandSyntax'
import { isQueueSuffix, queueKeys, queuePositions, type Entry } from '../../../../core/queue'
import type { State } from '../../../../shared/model'

// 首屏只需位置键，行对象按需创建，曲库总数延后计算。
function createIndex(queue: Entry[]) {
  return { all: queueKeys(queue), position: queuePositions(queue).get }
}

// 元数据修改会替换曲目字典但不改变位置顺序，复用键索引，不保留旧字典。
function createRows(queue: Entry[], tracks: State['tracks'], show: boolean, index = createIndex(queue)) {
  const { all, position } = index
  const byKey = {
    has(key: string) {
      return position(key) != null
    },
    get(key: string, hint?: number) {
      // 普通队列和未播放后缀可直接提供偏移，随机、优先、历史和筛选视图不能沿用。
      if (!key) return
      const i = hint != null && all[hint] === key ? hint : position(key)
      if (i != null) return { i, track: tracks[queue[i].id] }
    }
  }
  const stride = 128
  type Summary = {
    missing: string[]
    dup: number
    hasPlays: boolean
    seconds: Float64Array
    unknown: Uint32Array
  }
  const listeners = new Set<() => void>()
  let stats: Summary | undefined
  let job: number | undefined
  function start(first?: IdleDeadline) {
    // 对前缀和采样，从检查点到首个未播放位置最多查找步长减一首曲目。
    const count = Math.ceil(queue.length / stride) + 1
    const seconds = new Float64Array(count)
    const unknown = new Uint32Array(count)
    let duration = 0,
      untimed = 0
    const ids = new Set<string>()
    const missing: string[] = []
    let hasPlays = false,
      i = 0
    function collect(deadline?: IdleDeadline) {
      // 合成器繁忙时按有界切片推进，避免每 512 首都等待一次动画周期。
      const until =
        deadline &&
        performance.now() + (deadline.didTimeout ? 4 : Math.min(4, Math.max(1, deadline.timeRemaining())))
      do {
        const end = Math.min(i + 512, queue.length)
        for (; i < end; i++) {
          const { id, key } = queue[i]
          const t = tracks[id]
          ids.add(id)
          if (t?.missing) missing.push(key)
          if (t && !hasPlays && (show || t.video) && (t.plays ?? t.videoPlays) != null) hasPlays = true
          const d = t?.duration
          if (d > 0) duration += d
          else untimed++
          if ((i + 1) % stride === 0) {
            seconds[(i + 1) / stride] = duration
            unknown[(i + 1) / stride] = untimed
          }
        }
      } while (i < queue.length && (!until || performance.now() < until))
      if (i < queue.length) {
        job = requestIdleCallback(collect, { timeout: 16 })
        return
      }
      job = undefined
      seconds[count - 1] = duration
      unknown[count - 1] = untimed
      stats = { missing, dup: queue.length - ids.size, hasPlays, seconds, unknown }
      for (const notify of listeners) notify()
    }
    collect(first)
  }
  if (queue.length < 4096) start()
  function subscribe(notify: () => void) {
    listeners.add(notify)
    if (!stats && job == null) job = requestIdleCallback(start, { timeout: 16 })
    return () => {
      listeners.delete(notify)
      if (!listeners.size && job != null) {
        cancelIdleCallback(job)
        job = undefined
      }
    }
  }
  function totals(keys: string[]) {
    const offset = all.length - keys.length
    if (stats && (keys === all || isQueueSuffix(queue, keys))) {
      if (!keys.length) return [0, 0]
      const block = Math.floor(offset / stride)
      let duration = stats.seconds[stats.seconds.length - 1] - stats.seconds[block]
      let untimed = stats.unknown[stats.unknown.length - 1] - stats.unknown[block]
      for (let i = block * stride; i < offset; i++) {
        const d = tracks[queue[i].id]?.duration
        if (d > 0) duration -= d
        else untimed--
      }
      return [duration, untimed]
    }
    let sum = 0,
      unknown = 0
    for (const key of keys) {
      const i = position(key)
      const duration = i == null ? undefined : tracks[queue[i].id]?.duration
      if (duration && duration > 0) sum += duration
      else unknown++
    }
    return [sum, unknown]
  }
  const matchText = queueTextSearch(all, (i) => tracks[queue[i].id])
  return { index, all, byKey, totals, tracks, show, subscribe, read: () => stats, matchText }
}
const indexes = new WeakMap<Entry[], ReturnType<typeof createRows>>()
export function rowsFor(s: Pick<State, 'queue' | 'tracks' | 'prefs'>) {
  const cached = indexes.get(s.queue)
  const show = s.prefs.showSongPlays !== false
  if (cached && cached.tracks === s.tracks && cached.show === show) return cached
  const rows = createRows(s.queue, s.tracks, show, cached?.index)
  indexes.set(s.queue, rows)
  return rows
}
