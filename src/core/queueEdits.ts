import { Order, entries, queuePositions, type Entry, type QueuePlan, type QueueView } from './queue'
import type { State } from '../shared/model'

export const queueActions = [
  'next',
  'pinLast',
  'tail',
  'release',
  'addLast',
  'before',
  'after',
  'remove',
  'keep',
  'dedupe',
  'reverse',
  'shuffle',
  'clear',
  'done',
  'skip',
  'once',
  'undo',
  'redo',
  'retry',
  'save',
  'restore',
  'forget'
] as const
export type QueueCommand = {
  type: 'queueEdit'
  action: (typeof queueActions)[number]
  keys?: string[]
  anchor?: string
  version?: number
  name?: string
}
export type QueueSnapshot = { queue: Entry[]; current: string; time: number; plan: QueuePlan }
type History = QueueSnapshot & { label: string }
export type QueueSave = { plan: QueuePlan; slots: Record<string, QueueSnapshot> }
type Select = (key: string, play: boolean, time: number) => void

const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i])
const keysOf = (q: Entry[]) => q.map((e) => e.key)
const validQueue = (q: Entry[], tracks: State['tracks']) => {
  const result: Entry[] = [],
    keys = new Set<string>()
  if (!Array.isArray(q)) return result
  for (const item of q) {
    if (!item || typeof item.id !== 'string' || !Object.hasOwn(tracks, item.id)) continue
    const key =
      typeof item.key === 'string' && item.key && item.key.length <= 512 && !keys.has(item.key)
        ? item.key
        : crypto.randomUUID()
    keys.add(key)
    result.push({ id: item.id, key })
  }
  return result
}

// Queue arrays and Order plans are immutable between edits. Snapshots share the
// untouched records. Bound retained references as well as the number of actions.
export class QueueEdits {
  readonly order = new Order()
  private undo: History[] = []
  private redo: History[] = []
  private revision = 0
  private drag?: { queue: Entry[]; session: number; time: number; keys: string[]; version: number }
  private last?: Entry[]
  private plan?: QueuePlan
  private slots: Record<string, QueueSnapshot> = Object.create(null)
  private failed = new Set<string>()
  private changed = true
  private mode = -1
  get save(): QueueSave {
    return { plan: this.order.plan, slots: this.slots }
  }
  snapshot(s: State): QueueSnapshot {
    return { queue: s.queue, current: s.current, time: s.time, plan: this.order.plan }
  }
  reset(s: State, saved?: QueueSave, keepSlots = false) {
    this.drag = undefined
    this.undo = []
    this.redo = []
    this.failed.clear()
    this.changed = true
    s.queue = validQueue(s.queue, s.tracks)
    if (!s.queue.some((e) => e.key === s.current)) {
      s.current = ''
      s.time = 0
    }
    this.order.setRoundMode(s.prefs.shuffleRoundNoRepeat, s.current)
    this.order.restore(saved?.plan, s.queue, s.current)
    if (keepSlots) return
    this.slots = Object.create(null)
    if (!saved?.slots || typeof saved.slots !== 'object') return
    for (const [name, slot] of Object.entries(saved.slots).slice(0, 5)) {
      if (!name.trim() || name.length > 48 || !slot) continue
      const queue = validQueue(slot.queue, s.tracks)
      if (!queue.length) continue
      const current = queue.some((e) => e.key === slot.current) ? slot.current : ''
      const order = new Order()
      order.restore(slot.plan, queue, current)
      this.slots[name] = {
        queue,
        current,
        time: Number.isFinite(slot.time) && slot.time > 0 ? slot.time : 0,
        plan: order.plan
      }
    }
  }
  failure(key: string, failed: boolean) {
    if (!key || this.failed.has(key) === failed) return
    if (failed) this.failed.add(key)
    else this.failed.delete(key)
    this.changed = true
  }
  sync(s: State) {
    const mode = s.prefs.mode
    this.order.setRoundMode(s.prefs.shuffleRoundNoRepeat, s.current)
    const upcoming = this.order.upcoming(s.queue, s.current, mode)
    const p = this.order.plan
    const prior = this.plan
    if (!this.changed && this.last === s.queue && mode === this.mode && prior) {
      if (prior === p) return
      // Decoder startup appends the current occurrence to "heard", but the
      // visible history excludes it. Do not invalidate an in-flight edit when
      // that is the only change. Loops and history truncation still publish.
      const shown = s.queueView?.played
      const heard = p.heard
      if (
        shown && heard && heard !== prior.heard && heard.at(-1) === s.current &&
        heard.length === shown.length + 1 && shown.every((key, i) => key === heard[i]) &&
        Object.keys({ ...prior, ...p }).every((key) =>
          key === 'heard' || prior[key as keyof QueuePlan] === p[key as keyof QueuePlan]
        )
      ) {
        this.plan = p
        return
      }
    }
    if (this.failed.size && this.last !== s.queue) {
      const keys = queuePositions(s.queue)
      this.failed = new Set([...this.failed].filter((k) => keys.has(k)))
    }
    this.last = s.queue
    this.plan = p
    this.mode = mode
    this.changed = false
    s.canUndo = !!this.undo.length
    const view: QueueView = {
      version: ++this.revision,
      pins: p.pins,
      tail: p.tail,
      played: p.heard && p.heard.at(-1) === s.current ? p.heard.slice(0, -1) : (p.heard ?? []),
      upcoming,
      next: this.order.peek(s.queue, s.current, mode),
      previous: this.order.peek(s.queue, s.current, mode, -1),
      retire: p.retire,
      once: p.once,
      failed: [...this.failed],
      canRedo: !!this.redo.length,
      undoLabel: this.undo.at(-1)?.label,
      saved: Object.keys(this.slots)
    }
    s.queueView = view
  }
  private push(history: History[], item: History) {
    history.push(item)
    let size = 0
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i]
      size +=
        h.queue.length + h.plan.deck.length + h.plan.seen.length + h.plan.tail.length + h.plan.pins.length
      if (i < history.length - 1 && (size > 800000 || history.length - i > 20)) {
        history.splice(0, i + 1)
        break
      }
    }
  }
  remember(s: State, label: string, snapshot = this.snapshot(s)) {
    this.drag = undefined
    this.push(this.undo, { ...snapshot, label })
    this.redo = []
    this.changed = true
  }
  invalidate() {
    this.drag = undefined
    this.undo = []
    this.redo = []
    this.changed = true
  }
  replaceId(replace: (id: string) => string) {
    for (const snap of [...this.undo, ...this.redo, ...Object.values(this.slots)])
      snap.queue = snap.queue.map((e) => ({ ...e, id: replace(e.id) }))
    this.changed = true
  }
  private recall(s: State, snap: QueueSnapshot, select: Select, force = false) {
    const queue = snap.queue.every((e) => Object.hasOwn(s.tracks, e.id))
      ? snap.queue
      : snap.queue.filter((e) => Object.hasOwn(s.tracks, e.id))
    const live = s.current && queue.some((e) => e.key === s.current)
    const canResume = queue.some((e) => e.key === snap.current)
    s.queue = queue
    if (live && !force) {
      if (s.current === snap.current)
        this.order.restore({ ...snap.plan, heard: this.order.plan.heard }, queue, s.current)
      else {
        // A song may have advanced in the meantime. Restore compatible edits
        // without rewinding the listening path or starting a different player.
        const p = this.order.plan
        this.order.restore({ ...p, pins: snap.plan.pins, tail: snap.plan.tail }, queue, s.current)
      }
    } else {
      const key = canResume ? snap.current : ''
      this.order.restore(snap.plan, queue, key)
      select(key, false, key ? snap.time : 0)
    }
    this.changed = true
  }
  edit(s: State, c: QueueCommand, select: Select): string {
    const { action, keys = [], anchor = '', version, name = '' } = c
    const en = s.prefs.language === 'en'
    const stale = en ? 'Queue changed. Try again.' : '队列已更新，请重新选择'
    if (version !== undefined && version !== this.revision) return stale
    const order = this.order
    if (action === 'undo' || action === 'redo') {
      this.drag = undefined
      const undo = action === 'undo'
      const history = undo ? this.undo : this.redo
      const prior = history.at(-1)
      if (!prior) return ''
      // If an appended track has since started, do not remove it on undo.
      if (
        s.current &&
        !prior.queue.some((e) => e.key === s.current) &&
        !(prior.label === 'clear' && !undo) &&
        !['replace', 'restore', 'skip'].includes(prior.label)
      ) {
        return en ? 'Current track is in this edit. Skip it first.' : '当前曲目在这次修改中，请先切歌'
      }
      history.pop()
      this.push(undo ? this.redo : this.undo, { ...this.snapshot(s), label: prior.label })
      this.recall(s, prior, select)
      return ''
    }
    if (action === 'save' || action === 'forget' || action === 'restore') {
      const key = name.trim()
      if (!key || key.length > 48) return stale
      if (action === 'save') {
        if (!s.queue.length) return ''
        if (Object.hasOwn(this.slots, key)) return en ? 'Name in use' : '名称已存在'
        if (Object.keys(this.slots).length >= 5)
          return en ? 'Five snapshots already saved' : '最多保留五份队列快照'
        this.slots[key] = this.snapshot(s)
      } else if (!this.slots[key]) return stale
      else if (action === 'forget') delete this.slots[key]
      else {
        this.remember(s, action)
        this.recall(s, this.slots[key], select, true)
      }
      this.changed = true
      return ''
    }
    const before = this.snapshot(s)
    const q = s.queue,
      current = s.current
    if (action === 'remove') {
      if (!keys.length) return ''
      // Mark occurrences rather than copying tens of thousands of string
      // references into another Set. Validate the entire edit before mutation.
      const positions = queuePositions(q)
      const drop = new Uint8Array(q.length)
      let count = 0
      // Shift selections, select-all and reversed views often form long runs.
      // Check both neighbours by key before growing the full occurrence map.
      let last = keys.length >= 512 ? q.findIndex((e) => e.key === keys[0]) - 1 : -2
      for (const key of keys) {
        const i = q[last + 1]?.key === key ? last + 1
          : q[last - 1]?.key === key ? last - 1
          : positions.get(key)
        if (i === undefined) return stale
        last = i
        if (key === current || drop[i]) continue
        drop[i] = 1
        count++
      }
      if (!count) return ''
      const remaining = new Array<Entry>(q.length - count)
      for (let i = 0, j = 0; i < q.length; i++) if (!drop[i]) remaining[j++] = q[i]
      s.queue = remaining
      this.remember(s, action, before)
      return ''
    }
    const selected = new Set(keys)
    if (action !== 'addLast' && selected.size) {
      const valid = queuePositions(q)
      if (keys.some((k) => !valid.has(k))) return stale
    }
    const p = order.plan
    switch (action) {
      case 'addLast': {
        const add = entries(keys.filter((id) => Object.hasOwn(s.tracks, id)))
        if (!add.length) return ''
        s.queue = q.concat(add)
        order.schedule(keysOf(add), 'pinLast')
        break
      }
      case 'next':
      case 'pinLast':
      case 'tail':
      case 'release': {
        order.schedule(keys, action)
        if (action === 'tail') {
          const byKey = new Map(q.map((e) => [e.key, e]))
          s.queue = q.filter((e) => !selected.has(e.key)).concat([...selected].map((k) => byKey.get(k)!))
        }
        if (
          p.ahead === order.plan.ahead &&
          same(order.plan.pins, p.pins) &&
          same(order.plan.tail, p.tail) &&
          same(keysOf(q), keysOf(s.queue))
        ) {
          s.queue = q
          return ''
        }
        break
      }
      case 'before':
      case 'after': {
        if (selected.has(anchor) || !selected.size) return ''
        const rest = q.filter((e) => !selected.has(e.key))
        const i = rest.findIndex((e) => e.key === anchor)
        if (i < 0) return stale
        const at = i + Number(action === 'after')
        const result = rest.slice(0, at).concat(
          q.filter((e) => selected.has(e.key)),
          rest.slice(at)
        )
        if (result.every((v, i) => v === q[i])) return ''
        s.queue = result
        // Only adjacent, versioned moves of the same occurrences share history.
        // Publish every intermediate layout so concurrent views can reject stale drops.
        const last = this.drag
        const time = performance.now()
        if (version !== undefined && last && last.version === version && last.queue === q &&
            last.session === s.session && same(last.keys,keys) && time - last.time < 1200) {
          const original = this.undo.at(-1)
          if (original && original.queue.length === result.length &&
              original.queue.every((item,j) => item === result[j])) {
            this.undo.pop()
            this.drag = undefined
          } else {
            this.drag = { ...last, queue: result, time, version: version + 1 }
          }
          this.changed = true
          return ''
        }
        this.remember(s, action, before)
        if (version !== undefined)
          this.drag = { queue:result, keys:[...keys], session:s.session, time, version:version + 1 }
        return ''
      }
      case 'reverse':
        if (q.length < 2) return ''
        s.queue = q.slice().reverse()
        break
      case 'shuffle':
        if (q.length < 2) return ''
        order.reshuffle()
        break
      case 'once':
        order.once()
        break
      case 'done':
        if (!current) return ''
        order.retire(p.retire !== current)
        break
      case 'skip': {
        if (!current) return ''
        const next = order.peek(q, current, s.prefs.mode)
        const key = next === current ? '' : next || ''
        if (key) order.accept(key, 1, q.length)
        s.queue = q.filter((e) => e.key !== current)
        select(key, s.playing, 0)
        break
      }
      case 'clear':
        if (!q.length) return ''
        s.queue = []
        order.reset('')
        select('', false, 0)
        break
      case 'keep':
      case 'dedupe': {
        let drop = selected
        if (action === 'keep') {
          const heard = new Set(p.heard ?? p.back)
          drop = new Set(q.filter((e) => !heard.has(e.key)).map((e) => e.key))
          for (const k of order.upcoming(q, current, s.prefs.mode)) if (!heard.has(k)) drop.add(k)
          if (p.pins.length || p.tail.length) order.schedule(p.pins.concat(p.tail), 'release')
        }
        if (action === 'dedupe') {
          const keep = new Map<string, string>(),
            byKey = new Map(q.map((e) => [e.key, e]))
          for (const k of [current, ...p.pins, ...byKey.keys()]) {
            const e = byKey.get(k)
            if (e && !keep.has(e.id)) keep.set(e.id, k)
          }
          drop = new Set(q.filter((e) => keep.get(e.id) !== e.key).map((e) => e.key))
        }
        drop.delete(current)
        if (!drop.size && order.plan === p) return ''
        s.queue = q.filter((e) => !drop.has(e.key))
        break
      }
      case 'retry':
        for (const k of keys) this.failure(k, false)
        if (keys.length) order.schedule(keys, 'next')
        else return ''
        break
    }
    this.remember(s, action, before)
    return ''
  }
}
