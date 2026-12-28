export type Entry = { id: string; key: string }

// 队列标识可重复，单曲循环中只有当前条目可继承手选或恢复的录音。
export function isSingleRepeat(s: { prefs: { mode: number }; current: string; nextKey?: string }) {
  return s.prefs.mode === 101 && !!s.current && s.nextKey === s.current
}

// 队列数组和条目不可变。编辑有效期间校验、排序和各窗口发送共用位置索引。顺序操作通常只查当前项和短历史，
// 按需扩展映射以免索引所有撤销副本。
function keyLookup(queue: Entry[]) {
  const indexed = new Map<string, number>()
  let end = 0
  function get(key: string) {
    const hit = indexed.get(key)
    if (hit !== undefined) return hit
    while (end < queue.length) {
      const i = end++
      const next = queue[i].key
      indexed.set(next, i)
      if (next === key) return i
    }
  }
  return {get, has: (key: string) => get(key) !== undefined}
}
const positions = new WeakMap<Entry[], ReturnType<typeof keyLookup>>()
export function queuePositions(queue: Entry[]) {
  let result = positions.get(queue)
  if (!result) {
    result = keyLookup(queue)
    positions.set(queue, result)
  }
  return result
}
// 队列和待播列表均不可变。顺序交接只取部分键，避免逐首扫描和两次集合查找。在本地跟踪来源，
// 跨 IPC 或编辑后不能只信长度。
const keysByQueue = new WeakMap<Entry[], string[]>()
const suffixes = new WeakMap<Entry[], WeakSet<string[]>>()
export function queueKeys(queue: Entry[]) {
  let keys = keysByQueue.get(queue)
  if (!keys) {
    keys = queue.map((e) => e.key)
    keysByQueue.set(queue, keys)
  }
  return keys
}
export function queueSuffix(queue: Entry[], start: number) {
  const keys = queueKeys(queue).slice(start)
  let known = suffixes.get(queue)
  if (!known) suffixes.set(queue, (known = new WeakSet()))
  known.add(keys)
  return keys
}
export function isQueueSuffix(queue: Entry[], keys: string[]) {
  if (suffixes.get(queue)?.has(keys)) return true
  const start = queue.length - keys.length
  if (start < 0) return false
  for (let i = 0; i < keys.length; i++) if (queue[start + i].key !== keys[i]) return false
  return true
}
export const entries = (ids: string[]): Entry[] => ids.map((id) => ({ id, key: crypto.randomUUID() }))
// Java 的 QueueSelection 移动一个已有条目并立即播放。
export function chooseQueue(
  queue: Entry[],
  current: string,
  ids: string[],
  position: number,
  mode: string
) {
  const index = ids[position] ? position : 0
  if (mode === 'insert') {
    const result = queue.slice()
    const existing = result.find((e) => e.id === ids[index])
    if (existing) return { queue: result, key: existing.key }
    const item = entries([ids[index]])[0]
    result.splice(result.findIndex((e) => e.key === current) + 1, 0, item)
    return { queue: result, key: item.key }
  }
  if (mode === 'append' || mode === 'next') {
    const result = queue.slice()
    let cursor = result.findIndex((e) => e.key === current)
    const old = result.findIndex((e) => e.id === ids[index])
    const entry = old < 0 ? entries([ids[index]])[0] : result.splice(old, 1)[0]
    if (old >= 0 && old <= cursor) cursor--
    result.splice(mode === 'append' ? result.length : cursor + 1, 0, entry)
    return { queue: result, key: entry.key }
  }
  const result =
    queue.length === ids.length && queue.every((e, i) => e.id === ids[i]) ? queue.slice() : entries(ids)
  return { queue: result, key: result[index].key }
}
// 队列保留用户编排，实际播放由游标决定。全程使用条目键，重复录音可承担不同角色。
export type QueuePlan = {
  version: 1
  at: string
  anchor: string
  pins: string[]
  tail: string[]
  heard?: string[]
  ahead?: number
  back: string[]
  forward: string[]
  seen: string[]
  deck: string[]
  draw?: string
  retire?: string
  once?: boolean
}
export type QueueView = {
  version: number
  pins: string[]
  tail: string[]
  played: string[]
  upcoming: string[]
  next?: string
  previous?: string
  retire?: string
  once?: boolean
  failed: string[]
  canRedo: boolean
  undoLabel?: string
  saved?: string[]
}
const fresh = (at: string, pins: string[] = []): QueuePlan => ({
  version: 1,
  at,
  anchor: at,
  pins,
  tail: [],
  back: [],
  forward: [],
  seen: at ? [at] : [],
  deck: []
})
const without = (list: string[], remove: Set<string>) => list.filter((k) => !remove.has(k))
export class Order {
  private p = fresh('')
  private pendingStart?: string
  private validated?: Entry[]
  loading(key: string) {
    this.pendingStart = key
  }
  started(key: string) {
    if (!key || this.p.at !== key) return
    this.pendingStart = undefined
    // 启动解码器会改变历史，保留的下次抽取结果不变。
    this.p = { ...this.p, heard: (this.p.heard ?? []).concat(key).slice(-2048) }
  }
  private previousPath() {
    const p = this.p
    return p.at && this.pendingStart !== p.at ? p.back.concat(p.at).slice(-2048) : p.back
  }
  private roundMode = true
  private queue?: Entry[]
  private mode = -1
  private offered: string[] = []
  private remaining: string[] = []
  private held?: string
  private newRound = false
  private prior?: string
  private random: () => number
  constructor(random = Math.random) {
    this.random = random
  }
  get plan() {
    return this.p
  }
  setRoundMode(value: boolean, _current: string) {
    if (this.roundMode === value) return
    this.roundMode = value
    this.patch({ draw: undefined })
  }
  reset(current: string, priority: string[] = []) {
    this.p = fresh(current, priority)
    this.validated = undefined
    this.queue = undefined
  }
  private patch(changes: Partial<QueuePlan>) {
    this.p = { ...this.p, ...changes }
    this.queue = undefined
  }
  // 按实时队列筛选所有持久化引用，包括部分导入。
  restore(input: QueuePlan | undefined, q: Entry[], at: string) {
    const previous = input === this.p ? this.validated : undefined
    this.reset(at)
    if (input?.version !== 1 || input.at !== at) return
    const valid = queuePositions(q)
    const clean = (v: unknown, unique = true): string[] => {
      if (!Array.isArray(v)) return []
      const list = v.filter((k) => typeof k === 'string' && valid.has(k))
      return unique ? Array.from(new Set(list)) : list
    }
    const pins = clean(input.pins).filter((k) => k !== at)
    const occupied = new Set([at, ...pins])
    const seen = clean(input.seen)
    if (at && !seen.includes(at)) seen.push(at)
    let anchor = input.anchor === '' || valid.has(input.anchor) ? input.anchor : at
    if (previous && input.anchor && !valid.has(input.anchor)) {
      const old = previous.findIndex((e) => e.key === input.anchor)
      if (old >= 0) {
        anchor = ''
        for (let i = old - 1; i >= 0; i--)
          if (valid.has(previous[i].key)) {
            anchor = previous[i].key
            break
          }
      }
    }
    this.validated = q
    this.patch({
      heard: clean(input.heard, false).slice(-2048),
      ahead: Math.max(0, Math.min(pins.length, Number.isSafeInteger(input.ahead) ? input.ahead! : 0)),
      pins,
      tail: without(clean(input.tail), occupied),
      seen,
      anchor,
      back: clean(input.back, false).slice(-2048),
      forward: clean(input.forward, false).slice(0, 2048),
      deck: clean(input.deck),
      draw: input.draw && valid.has(input.draw) ? input.draw : undefined,
      retire: at && input.retire === at ? at : undefined,
      once: input.once === true
    })
  }
  schedule(keys: string[], action: 'next' | 'pinLast' | 'tail' | 'release') {
    const p = this.p
    const picks = [...new Set(keys)].filter((k) => k !== p.at)
    if (!picks.length) return
    const set = new Set(picks)
    const pins = without(p.pins, set),
      tail = without(p.tail, set)
    const ahead = without(p.pins.slice(0, p.ahead ?? 0), set).length
    const priority =
      action === 'next' ? picks.concat(pins) : action === 'pinLast' ? pins.concat(picks) : pins
    const end = action === 'tail' ? tail.concat(picks) : tail
    const front = p.forward.length ? ahead + (action === 'next' ? picks.length : 0) : 0
    if (
      front === (p.ahead ?? 0) &&
      priority.length === p.pins.length &&
      end.length === p.tail.length &&
      priority.every((k, i) => k === p.pins[i]) &&
      end.every((k, i) => k === p.tail[i])
    )
      return
    this.patch({ pins: priority, tail: end, ahead: front })
  }
  retire(enabled: boolean) {
    this.patch({ retire: enabled ? this.p.at : undefined })
  }
  once() {
    this.patch({ once: !this.p.once })
  }
  reshuffle() {
    this.patch({ deck: [], draw: undefined, forward: [] })
  }
  choose(key: string) {
    const p = this.p
    if (key === p.at) return
    const keep = new Set([key])
    this.patch({
      ...fresh(key),
      heard: p.heard,
      ...(this.mode === 104
        ? {
            deck: p.deck,
            seen: p.seen.includes(key) ? p.seen : p.seen.concat(key),
            draw: p.draw === key ? undefined : p.draw
          }
        : {}),
      pins: without(p.pins, keep),
      tail: without(p.tail, keep),
      back: this.previousPath()
    })
  }
  private round(keys: string[], avoid: string) {
    const list = keys.slice()
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    if (list.length > 1 && list[0] === avoid) [list[0], list[1]] = [list[1], list[0]]
    return list
  }
  // 仅在不可变队列或游标改变时重算一次，开新窗口或预取不得重抽或消耗预留的下一项。
  prepare(q: Entry[], cur: string, mode: number) {
    if (this.queue === q && this.p.at === cur && this.mode === mode) return
    if (this.p.at !== cur) this.reset(cur)
    if (this.validated !== q) this.restore(this.p, q, cur)
    const p = this.p
    const positions = queuePositions(q)
    const i = positions.get(cur) ?? -1
    const pending = new Set(p.pins.concat(p.tail))
    const forward = [...new Set(p.forward.filter((k) => !pending.has(k) && k !== cur))]
    const blocked = new Set([...pending, ...forward, cur])
    this.held = undefined
    this.newRound = false
    let normal: string[] = []
    if (mode !== 104) {
      const start = positions.get(p.anchor) ?? -1
      if (
        !pending.size && !forward.length && i <= start &&
        p.seen.every((key) => (positions.get(key) ?? -1) <= start)
      ) {
        normal = queueSuffix(q, start + 1)
      } else {
        const seen = new Set(p.seen)
        normal = new Array<string>(q.length - start - 1)
        let count = 0
        for (let j = start + 1; j < q.length; j++) {
          const k = q[j].key
          if (!blocked.has(k) && !seen.has(k)) normal[count++] = k
        }
        normal.length = count
      }
    }
    let deck = p.deck,
      draw = p.draw
    if (mode === 104 && this.roundMode) {
      const seen = new Set(p.seen)
      const keys = queueKeys(q)
      const existing = new Set(deck)
      const additions = keys.filter((k) => !seen.has(k) && !existing.has(k))
      if (additions.length) deck = deck.concat(this.round(additions, cur))
      normal = deck.filter((k) => !blocked.has(k) && !seen.has(k))
      if (!normal.length && p.tail.length && draw && !blocked.has(draw) && seen.has(draw)) {
        // 下一轮首曲可能已经预加载。
        this.newRound = true
        normal = [draw]
      } else if (!normal.length && !pending.size && !forward.length && keys.length && i >= 0) {
        this.newRound = true
        if (!deck.length || deck.every((k) => seen.has(k))) {
          // 预留下一轮首键但暂不推进。
          if (deck.length !== keys.length || deck[0] === cur || !this.p.draw) deck = this.round(keys, cur)
          draw = deck[0]
        }
        this.held = draw
      }
    } else if (mode === 104) {
      const candidates = queueKeys(q).filter((k) => !blocked.has(k))
      // 先兑现已公布的抽取结果，再消耗明确指定的尾部，尾部非空时重抽会让请求一直等候。
      if (!draw || !candidates.includes(draw))
        draw = p.tail.length ? undefined : candidates[Math.floor(this.random() * candidates.length)]
      normal = draw ? [draw] : []
    }
    this.p = { ...p, deck, draw }
    const front = p.ahead ?? 0
    this.remaining = pending.size || forward.length
      ? p.pins.slice(0, front).concat(forward, p.pins.slice(front), normal, p.tail)
      : normal
    const fallback = mode === 104 ? (this.held ?? q[0]?.key) : q[0]?.key
    this.offered = this.remaining.length ? this.remaining : fallback ? [fallback] : []
    this.prior = i < 0 ? q[0]?.key : p.back.at(-1) ?? q[i === 0 ? q.length - 1 : i - 1].key
    this.mode = mode
    this.queue = q
  }
  upcoming(q: Entry[], cur: string, mode: number) {
    this.prepare(q, cur, mode)
    return this.remaining
  }
  peek(q: Entry[], cur: string, mode: number, step = 1, auto = false): string | undefined {
    if (!q.length) return
    this.prepare(q, cur, mode)
    if (step < 0) return this.prior
    if (auto && this.p.retire && mode === 102 && !this.remaining.length) return
    if (auto && cur && !this.p.once && !this.p.retire) {
      if (mode === 100 || (mode === 102 && !this.remaining.length)) return
      if (mode === 101) return cur
    }
    return this.offered[0]
  }
  accept(key: string, step: number, _size: number) {
    const p = this.p
    if (step < 0) {
      this.patch({
        at: key,
        ahead: 0,
        back: p.back.slice(0, -1),
        forward: [p.at, ...p.forward].slice(0, 2048),
        retire: undefined,
        once: false
      })
      return
    }
    const manual = p.pins.includes(key) || p.tail.includes(key)
    const replay = p.forward.includes(key)
    const wrap = !manual && !replay && (this.mode === 104 ? this.newRound : !this.remaining.length)
    const seen = wrap ? [key] : p.seen.includes(key) ? p.seen : p.seen.concat(key)
    this.patch({
      at: key,
      anchor: manual || replay ? p.anchor : key,
      back: this.previousPath(),
      ahead: Math.max(0, (p.ahead ?? 0) - Number(p.pins[0] === key)),
      forward: p.forward[0] === key ? p.forward.slice(1) : p.forward.filter((k) => k !== key),
      seen,
      pins: p.pins.filter((k) => k !== key),
      tail: p.tail.filter((k) => k !== key),
      draw: p.draw === key || wrap ? undefined : p.draw,
      retire: undefined,
      once: false
    })
  }
}
