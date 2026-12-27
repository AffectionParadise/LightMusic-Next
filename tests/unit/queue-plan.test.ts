import { expect, it } from 'vitest'
import { QueueReceiver, QueueSender } from '../../src/core/queueTransfer'
import { Order } from '../../src/core/queue'
import { moveRows } from '../../src/core/queueView'
import { QueueEdits, type QueueCommand } from '../../src/core/queueEdits'
import { empty, type Track } from '../../src/shared/model'

function scenario(mode = 104, keys = 'ABCDE') {
  const s = empty()
  s.prefs = { ...s.prefs, mode, shuffleRoundNoRepeat: true }
  s.queue = [...keys].map((key) => ({ id: key === 'E' ? 'B' : key, key }))
  for (const e of s.queue) s.tracks[e.id] = { id: e.id, title: e.id } as Track
  s.current = 'A'
  s.time = 37
  s.playing = true
  const desk = new QueueEdits()
  const select = (key: string, play: boolean, time: number) =>
    Object.assign(s, { current: key, playing: play, time })
  desk.sync(s)
  const edit = (action: QueueCommand['action'], keys?: string[], more?: Partial<QueueCommand>) => {
    const message = desk.edit(s, { type: 'queueEdit', action, keys, ...more }, select)
    desk.sync(s)
    return message
  }
  const next = (step = 1, auto = false) => {
    const k = desk.order.peek(s.queue, s.current, s.prefs.mode, step, auto)
    if (k) {
      if (!(auto && s.prefs.mode === 101 && !desk.order.plan.once))
        desk.order.accept(k, step, s.queue.length)
      s.current = k
      desk.sync(s)
    }
    return k
  }
  return { s, desk, edit, next, rows: () => s.queue.map((e) => e.key).join('') }
}
it.each([100, 101, 102, 103, 104])(
  'keeps user assignments and playback history across edits in mode %i',
  (mode) => {
    const { s, desk, edit, next, rows } = scenario(mode)
    edit('next', ['B', 'C'])
    edit('next', ['D'])
    edit('tail', ['E'])
    expect(rows()).toBe('ABCDE')
    expect(s.queueView!.upcoming).toEqual(['D', 'B', 'C', 'E'])
    for (let i = 0; i < 5; i++) {
      expect(desk.order.peek(s.queue, s.current, mode, 1, true)).toBe(
        mode === 100 ? undefined : mode === 101 ? 'A' : 'D'
      )
      expect(desk.order.peek(s.queue, s.current, mode)).toBe('D')
    }
    edit('reverse')
    expect(s.queueView!.next).toBe('D')
    expect(next()).toBe('D')
    expect(next()).toBe('B')
    expect(next()).toBe('C')
    expect(next()).toBe('E')
    expect(next(-1)).toBe('C')
    expect(next()).toBe('E')
  }
)
it.each([100, 101])('one-shot continuation overrides only the requested boundary %i', (mode) => {
  const { s, edit, next } = scenario(mode)
  edit('next', ['D'])
  edit('once')
  expect(next(1, true)).toBe('D')
  expect(s.queueView?.once).toBeFalsy()
  expect(next(1, true)).toBe(mode === 100 ? undefined : 'D')
})
it('preserves reserved shuffle, tail, pending override and previous across restart', () => {
  const { s, desk, next, edit } = scenario()
  const pending = s.queueView!.next!
  edit('next', ['D'])
  edit('addLast', ['B'])
  const added = s.queueView!.pins[1]
  expect(next()).toBe('D')
  const copy = new QueueEdits()
  copy.reset(s, structuredClone(desk.save))
  copy.sync(s)
  expect(s.queueView!.next).toBe(added)
  expect(s.queueView!.previous).toBe('A')
  expect(s.queueView!.upcoming).toEqual(desk.order.upcoming(s.queue, s.current, 104))
  if (pending !== 'D') expect(s.queueView!.upcoming[1]).toBe(pending)
})
it('keeps duplicates distinct on selection, deduplication, reverse and undo', () => {
  const { rows, edit, s } = scenario()
  edit('next', ['E'])
  edit('dedupe')
  expect(rows()).toBe('ACDE')
  expect(s.queueView!.next).toBe('E')
  edit('dedupe')
  edit('undo')
  expect(rows()).toBe('ABCDE')
  edit('redo')
  expect(rows()).toBe('ACDE')
  edit('reverse')
  expect(edit('remove', ['B'])).not.toBe('')
  edit('remove', ['E'])
  expect(rows()).toBe('DCA')
  expect(s.playing).toBe(true)
})
it('keeps active on batch remove, restores paused time after stop and clear, honours stale versions', () => {
  const { s, edit, rows } = scenario()
  const v = s.queueView!.version
  edit('remove', ['A', 'D'])
  expect(rows()).toBe('ABCE')
  expect(edit('remove', ['B'], { version: v })).not.toBe('')
  expect(rows()).toBe('ABCE')
  edit('keep')
  expect(rows()).toBe('A')
  expect(s.time).toBe(37)
  edit('undo')
  edit('clear')
  expect(s.current).toBe('')
  edit('undo')
  expect([s.current, s.time, s.playing, rows()]).toEqual(['A', 37, false, 'ABCE'])
  edit('redo')
  expect(rows()).toBe('')
})
it('replays only explicit choices and keeps sequential position through interrupts', () => {
  const { edit, next } = scenario(102)
  edit('next', ['D'])
  expect([next(), next(), next(), next(), next(1, true)]).toEqual(['D', 'B', 'C', 'E', undefined])
  expect(next()).toBe('A')
})
it('supports forward and back after a new pin during backtracking', () => {
  const { edit, next } = scenario(103)
  expect([next(), next(), next(-1)]).toEqual(['B', 'C', 'B'])
  edit('next', ['E'])
  expect([next(), next(), next()]).toEqual(['E', 'C', 'D'])
})
it('merges adjacent drag revisions but not a different selection or an expired draft', () => {
  const {s,edit,rows} = scenario()
  const start = s.queueView!.version
  const move = (key: string,anchor: string) => edit('after',[key],{anchor,version:s.queueView!.version})
  move('B','C')
  move('B','D')
  expect(rows()).toBe('ACDBE')
  expect(edit('before',['B'],{anchor:'A',version:start})).toBeTruthy()
  move('E','A')
  edit('undo')
  expect(rows()).toBe('ACDBE')
  edit('undo')
  expect(rows()).toBe('ABCDE')
  edit('redo')
  expect(rows()).toBe('ACDBE')
  move('B','C')
  move('B','D')
  edit('undo')
  expect(rows()).toBe('ABCDE')
})
it('moves keys relative to explicit boundaries, and only reverts effective edits', () => {
  const { edit, rows } = scenario()
  edit('before', ['E', 'A'], { anchor: 'D' })
  expect(rows()).toBe('BCAED')
  edit('after', ['A', 'E'], { anchor: 'C' })
  edit('undo')
  expect(rows()).toBe('ABCDE')
})
it('handles named snapshots, reset, relink and invalid keys without links outside this library', () => {
  const { s, edit, desk, rows } = scenario()
  edit('next', ['D'])
  edit('save', [], { name: 'Later' })
  edit('remove', ['D'])
  edit('restore', [], { name: 'Later' })
  expect(rows()).toBe('ABCDE')
  expect(s.queueView!.next).toBe('D')
  expect(s.playing).toBe(false)
  edit('forget', [], { name: 'Later' })
  expect(s.queueView!.saved).toEqual([])
  const saved = structuredClone(desk.save)
  saved.plan.pins = ['D', 'gone', 'A', 'D']
  s.queue.push({ key: 'D', id: 'B' }, { key: 'F', id: 'not-tracked' })
  desk.reset(s, saved)
  desk.sync(s)
  expect(new Set(s.queue.map((e) => e.key)).size).toBe(6)
  expect(s.queueView!.pins).toEqual(['D'])
  expect(s.canUndo).toBe(false)
})
it('keeps the first announced track after changing shuffle policy and appending', () => {
  const { s, edit, desk } = scenario()
  edit('next', ['E'])
  for (const mode of [102, 103, 104]) {
    s.prefs.mode = mode
    for (const round of [true, false]) {
      s.prefs.shuffleRoundNoRepeat = round
      desk.sync(s)
      expect(s.queueView!.next).toBe('E')
    }
  }
})

it('prioritises the forward path over old requests but honours a fresh interruption', () => {
  const { s, edit, next } = scenario(103)
  edit('next', ['D', 'C'])
  expect(next()).toBe('D')
  expect(next(-1)).toBe('A')
  expect(s.queueView!.next).toBe('D')
  edit('next', ['B'])
  expect(s.queueView!.upcoming.slice(0, 3)).toEqual(['B', 'D', 'C'])
  expect([next(), next(), next()]).toEqual(['B', 'D', 'C'])
})
it('keeps pending edits valid on first audio but rejects stale commands after an actual change', () => {
  const { s, desk, edit } = scenario(103)
  edit('next', ['D'])
  const version = s.queueView!.version
  desk.order.loading('A')
  desk.order.started('A')
  desk.sync(s)
  expect(desk.order.plan.heard).toEqual(['A'])
  expect(s.queueView!.version).toBe(version)
  expect(edit('undo', [], { version })).toBe('')
  expect(s.queueView!.pins).toEqual([])
  expect(edit('remove', ['B'], { version })).toBeTruthy()
  const beforeRepeat = s.queueView!.version
  desk.order.started('A')
  desk.sync(s)
  expect(s.queueView!.played).toEqual(['A'])
  expect(s.queueView!.version).toBeGreaterThan(beforeRepeat)
})

it('distinguishes loading, failed skips and real starts, including repeat counts', () => {
  const { s, desk, next } = scenario(103)
  desk.order.started('A')
  expect(next()).toBe('B')
  desk.order.loading('B')
  desk.failure('B', true)
  expect(next()).toBe('C')
  desk.order.started('C')
  desk.order.started('C')
  desk.sync(s)
  expect(s.queueView!.played).toEqual(['A', 'C'])
  expect(s.queueView!.failed).toEqual(['B'])
  expect(next(-1)).toBe('A')
})
it('keeps undo across a no-op and never interrupts newer playback on clear undo', () => {
  const { s, desk, edit } = scenario(103)
  edit('next', ['B'])
  const version = s.queueView!.version
  edit('next', ['B'])
  expect(s.queueView!.version).toBe(version)
  edit('undo')
  expect(s.queueView!.pins).toEqual([])
  edit('clear')
  s.queue = [{ id: 'A', key: 'new' }]
  s.current = 'new'
  s.playing = true
  desk.sync(s)
  expect(edit('undo')).toBeTruthy()
  expect(s.current).toBe('new')
  expect(s.playing).toBe(true)
})
it('keeps the full original selection order when moving a playing occurrence to the tail', () => {
  const { s, rows, edit } = scenario(103)
  edit('tail', ['C', 'A'])
  expect(rows()).toBe('BDECA')
  expect(s.queueView!.tail).toEqual(['C'])
  expect(s.current).toBe('A')
  expect(s.playing).toBe(true)
})

it('reconstructs per-window queue deltas after skipped revisions, inserts, reorder and removal', () => {
  const { s, edit } = scenario(103)
  s.queue = Array.from({ length: 1500 }, (_, i) => ({ id: 'A', key: String(i) }))
  const a = new QueueSender(),
    b = new QueueSender(),
    x = new QueueReceiver(),
    y = new QueueReceiver()
  const pass = (sender: QueueSender, receiver: QueueReceiver) => {
    const wire = structuredClone(sender.send(s))
    expect(receiver.receive(wire)).toEqual(s)
    return wire
  }
  pass(a, x)
  pass(b, y)
  expect(pass(a, x)).not.toHaveProperty('queue')
  edit('reverse')
  const change = pass(a, x)
  expect(new QueueReceiver().receive(change)).toBeUndefined()
  edit('addLast', ['A', 'B'])
  pass(a, x)
  edit('remove', ['23', '25', '1100'])
  pass(b, y)
  pass(a, x)
  edit('clear')
  pass(a, x)
  pass(b, y)
})
it('continues sequential playback after removing the original interrupted anchor', () => {
  const { edit, next } = scenario(102)
  edit('next', ['D'])
  expect(next()).toBe('D')
  edit('remove', ['A'])
  expect(next()).toBe('B')
  expect(next()).toBe('C')
  expect(next()).toBe('E')
  edit('done')
  expect(next(1, true)).toBeUndefined()
})
it.each([false, true])(
  'preserves the reserved draw on append, including across the shuffle boundary (%s)',
  (round) => {
    const { s, desk, next } = scenario(104, 'ABC')
    s.prefs.shuffleRoundNoRepeat = round
    desk.sync(s)
    if (round) {
      next()
      next()
    }
    const reserved = s.queueView!.next
    s.queue = s.queue.concat({ key: 'X', id: 'A' })
    desk.order.schedule(['X'], 'tail')
    desk.sync(s)
    expect(s.queueView!.next).toBe(reserved)
    expect(next()).toBe(reserved)
    const remaining = round ? [next(), next(), next()] : [next()]
    expect(remaining.at(-1)).toBe('X')
    expect(new Set(remaining).size).toBe(remaining.length)
  }
)
it('preserves the announced per-draw random candidate through a cold restart', () => {
  const { s, desk } = scenario(104)
  s.prefs.shuffleRoundNoRepeat = false
  desk.sync(s)
  const announced = s.queueView!.next
  const saved = structuredClone(desk.save)
  const restored = new QueueEdits()
  restored.reset(s, saved)
  expect(restored.order.plan.draw).toBe(announced)
  restored.sync(s)
  expect(s.queueView!.next).toBe(announced)
})
it('handles 200,000 keys without using one argument per track', () => {
  const q = Array.from({ length: 200000 }, (_, i) => ({ id: 'x', key: 'k' + i }))
  const keys = q.map((e) => e.key)
  const order = new Order(() => 0.5)
  expect(order.peek(q, 'k0', 104)).not.toBe('k0')
  const moved = moveRows(keys, keys.slice(1), 'k0')
  expect(moved.length).toBe(keys.length)
  expect(moved.at(-1)).toBe('k0')
})
