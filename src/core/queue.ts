export type Entry = { id: string; key: string }
export const entries = (ids: string[]): Entry[] => ids.map((id) => ({ id, key: crypto.randomUUID() }))
// Java QueueSelection moves a single existing occurrence and immediately plays it.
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
export class Order {
  private path: string[] = []
  private cursor = -1
  private roundMode = true
  setRoundMode(value: boolean, current: string) {
    if (this.roundMode === value) return
    this.roundMode = value
    this.reset(current)
  }
  constructor(private random = Math.random) {}
  reset(current: string, priority: string[] = []) {
    this.path = current ? [current, ...priority] : []
    this.cursor = current ? 0 : -1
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
  peek(q: Entry[], cur: string, mode: number, step = 1, auto = false): string | undefined {
    if (!q.length) return
    const keys = q.map((x) => x.key),
      i = keys.indexOf(cur)
    if (i < 0) return keys[0]
    if (auto && (mode === 100 || (mode === 102 && i === keys.length - 1))) return
    if (auto && mode === 101) return cur
    if (mode !== 104) return keys[(i + step + keys.length) % keys.length]
    const valid = new Set(keys)
    if (this.path[this.cursor] !== cur || this.path.some((k) => !valid.has(k))) this.reset(cur)
    if (!this.roundMode) {
      // Remember a drawn item across repeated peeks, preloading, and back/forward.
      const candidates = keys.length > 1 ? keys.filter((key) => key !== cur) : keys
      const draw = () => candidates[Math.floor(this.random() * candidates.length)]
      if (this.cursor + step < 0) {
        this.path.unshift(draw())
        this.cursor++
      }
      if (this.cursor + step >= this.path.length) this.path.push(draw())
      return this.path[this.cursor + step]
    }
    const queued = new Set(this.path)
    if (this.path.length < q.length)
      this.path.push(
        ...this.round(
          keys.filter((k) => !queued.has(k)),
          cur
        )
      )
    if (this.cursor + step < 0) {
      this.path.unshift(...this.round(keys, cur).reverse())
      this.cursor += keys.length
    }
    if (this.cursor + step >= this.path.length) this.path.push(...this.round(keys, cur))
    return this.path[this.cursor + step]
  }
  accept(key: string, step: number, size: number) {
    if (this.path[this.cursor + step] !== key) return this.reset(key)
    this.cursor += step
    if (size > 0 && this.cursor >= size * 2) {
      this.path.splice(0, size)
      this.cursor -= size
    }
    this.path.length = Math.min(this.path.length, size * 3)
  }
}
