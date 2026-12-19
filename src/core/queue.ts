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
// The queue is the user's arrangement. Only this cursor decides what is heard.
// Use occurrence keys throughout: two copies of a recording may have different jobs.
export type QueuePlan = {
  version: 1
  at: string
  anchor: string
  pins: string[]
  tail: string[]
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
    this.queue = undefined
  }
  private patch(changes: Partial<QueuePlan>) {
    this.p = { ...this.p, ...changes }
    this.queue = undefined
  }
  // Filter every persisted reference against the live queue, including partial imports.
  restore(input: QueuePlan | undefined, q: Entry[], at: string) {
    this.reset(at)
    if (input?.version !== 1 || input.at !== at) return
    const valid = new Set(q.map((e) => e.key))
    const clean = (v: unknown, unique = true): string[] => {
      if (!Array.isArray(v)) return []
      const list = v.filter((k) => typeof k === 'string' && valid.has(k))
      return unique ? Array.from(new Set(list)) : list
    }
    const pins = clean(input.pins).filter((k) => k !== at)
    const occupied = new Set([at, ...pins])
    const seen = clean(input.seen)
    if (at && !seen.includes(at)) seen.push(at)
    this.patch({
      pins,
      tail: without(clean(input.tail), occupied),
      seen,
      anchor: valid.has(input.anchor) ? input.anchor : at,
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
    if (action === 'next') this.patch({ pins: picks.concat(pins), tail })
    else if (action === 'pinLast') this.patch({ pins: pins.concat(picks), tail })
    else if (action === 'tail') this.patch({ pins, tail: tail.concat(picks) })
    else this.patch({ pins, tail })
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
      pins: without(p.pins, keep),
      tail: without(p.tail, keep),
      back: p.at ? p.back.concat(p.at).slice(-2048) : p.back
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
  // Recompute once per immutable queue / cursor change. Opening another window
  // or asking for a prefetch cannot draw again or consume the reserved next key.
  prepare(q: Entry[], cur: string, mode: number) {
    if (this.queue === q && this.p.at === cur && this.mode === mode) return
    if (this.p.at !== cur) this.reset(cur)
    if (this.queue !== q) this.restore(this.p, q, cur)
    const p = this.p,
      keys = q.map((e) => e.key)
    const i = keys.indexOf(cur)
    const pending = new Set(p.pins.concat(p.tail))
    const forward = p.forward.filter((k) => !pending.has(k) && k !== cur)
    const blocked = new Set([...pending, ...forward, cur])
    const seen = new Set(p.seen)
    const start = keys.indexOf(p.anchor)
    const sequential = keys.slice(start + 1).filter((k) => !blocked.has(k) && !seen.has(k))
    this.held = undefined
    this.newRound = false
    let normal = sequential
    let deck = p.deck,
      draw = p.draw
    if (mode === 104 && this.roundMode) {
      const existing = new Set(deck)
      const additions = keys.filter((k) => !seen.has(k) && !existing.has(k))
      if (additions.length) deck = deck.concat(this.round(additions, cur))
      normal = deck.filter((k) => !blocked.has(k) && !seen.has(k))
      if (!normal.length && !pending.size && !forward.length && keys.length && i >= 0) {
        this.newRound = true
        if (!deck.length || deck.every((k) => seen.has(k))) {
          // Reserve the first key of the following round without advancing it.
          if (deck.length !== keys.length || deck[0] === cur || !this.p.draw) deck = this.round(keys, cur)
          draw = deck[0]
        }
        this.held = draw
      }
    } else if (mode === 104) {
      const candidates = keys.filter((k) => !blocked.has(k))
      if (!draw || !candidates.includes(draw))
        draw = candidates[Math.floor(this.random() * candidates.length)]
      normal = draw ? [draw] : []
      // An explicitly queued tail must be reachable even without a finite round.
      if (p.tail.length) normal = []
    }
    this.p = { ...p, deck, draw }
    this.remaining = p.pins.concat(forward, normal, p.tail)
    const fallback = mode === 104 ? (this.held ?? keys[0]) : keys[0]
    this.offered = this.remaining.length ? this.remaining : fallback ? [fallback] : []
    this.prior = p.back.at(-1) ?? keys[(i - 1 + keys.length) % keys.length]
    if (i < 0) this.prior = keys[0]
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
      back: p.at ? p.back.concat(p.at).slice(-2048) : [],
      forward: p.forward.filter((k) => k !== key),
      seen,
      pins: p.pins.filter((k) => k !== key),
      tail: p.tail.filter((k) => k !== key),
      draw: p.draw === key || wrap ? undefined : p.draw,
      retire: undefined,
      once: false
    })
  }
}
