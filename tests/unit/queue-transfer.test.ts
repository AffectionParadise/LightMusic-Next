import { expect, it } from 'vitest'
import { empty, type Track, type Bridge } from '../../src/shared/model'
import { QueueSender, QueueReceiver, publishTrack, trackChanged } from '../../src/core/queueTransfer'
import { commandSchema, queueEditSchema } from '../../src/main/commands'
import { isQueueSuffix } from '../../src/core/queue'
import { QueueEdits } from '../../src/core/queueEdits'
import { playbackBridge } from '../../src/renderer/src/audio/playbackBridge'

function init() {
  const s = empty()
  s.tracks.a = { id: 'a', title: 'first' } as Track
  s.queue = Array.from({ length: 1000 }, (_, i) => ({ id: 'a', key: 'k' + i }))
  s.current = s.queue[0].key
  s.prefs = { ...s.prefs, mode: 102 }
  const edit = new QueueEdits()
  edit.sync(s)
  const source = new QueueSender(),
    receiver = new QueueReceiver()
  const send = () => structuredClone(source.send(s))
  const first = receiver.receive(send())!
  return { s, edit, receiver, first, send }
}

it('reuses unchanged dictionaries and transports replacements, list edits and removals', () => {
  const { s, send, receiver, first } = init()
  const wire = send()
  for (const key of ['tracks', 'lists', 'queue']) expect(wire).not.toHaveProperty(key)
  const second = receiver.receive(wire)!
  expect(second.tracks).toBe(first.tracks)
  expect(second.lists).toBe(first.lists)
  expect(second.queue).toBe(first.queue)
  publishTrack(s, { id: 'b', title: 'second' } as Track)
  s.lists[0].ids.push('b')
  s.tracks.a.missing = true
  trackChanged(s, 'a')
  expect(receiver.receive(send())).toEqual(s)
  expect(first.tracks.a.missing).toBeUndefined()
  expect(first.tracks.b).toBeUndefined()
  expect(first.lists[0].ids).not.toContain('b')
  delete s.tracks.b
  trackChanged(s, 'b')
  s.lists[0].ids.pop()
  expect(receiver.receive(send())).toEqual(s)
})

it('detects missed metadata updates and resets after journal eviction', () => {
  const { s, send, receiver } = init()
  const sleeper = new QueueSender()
  sleeper.send(s)
  trackChanged(s, 'a')
  send()
  expect(receiver.receive(send())).toBeUndefined()
  for (let i = 0; i < 4100; i++) trackChanged(s, String(i))
  expect(sleeper.send(s)).toBe(s)
  expect(receiver.receive(send())).toEqual(s)
})

it('retains duplicate occurrences and does not redraw the deck at decoder start', () => {
  const { s, edit, receiver, send } = init()
  s.prefs.mode = 104
  edit.sync(s)
  const wire = send()
  expect(wire).toHaveProperty('upcoming', expect.any(Uint32Array))
  const before = receiver.receive(wire)!
  expect(before).toEqual(s)
  edit.order.started(s.current)
  edit.sync(s)
  const heard = send()
  expect(heard).not.toHaveProperty('upcoming')
  expect(receiver.receive(heard)!.queueView!.upcoming).toBe(before.queueView!.upcoming)
})

it('bootstraps audio and UI once and requests a new base after dropped updates', async () => {
  const { s, send, first } = init()
  let requests = 0
  let deliver!: Parameters<Bridge['onQueueUpdate']>[0]
  const api = playbackBridge({
    onQueueUpdate: (callback) => {
      deliver = callback
      return () => {}
    },
    requestState: () => {
      requests++
    }
  } as Bridge)
  const a = api.initial(),
    b = api.initial()
  expect(requests).toBe(1)
  deliver(first)
  expect(await a).toBe(await b)
  trackChanged(s, 'a')
  send()
  deliver(send())
  deliver(send())
  expect(requests).toBe(2)
  deliver(s)
  expect(await api.initial()).toBe(s)
})

it.each([true, false])('队列同步回包返回首份状态且后续差量不重复请求，预取 %s', async (prefetch) => {
  const { s, first, send } = init()
  let deliver!: Parameters<Bridge['onQueueUpdate']>[0]
  let requests = 0
  const api = playbackBridge({
    onQueueUpdate(callback) {
      deliver = callback
      return () => {}
    },
    requestState() {
      requests++
      deliver(first)
    }
  } as Bridge, prefetch)
  expect(requests).toBe(prefetch ? 1 : 0)
  if (!prefetch) await expect(api.initial()).resolves.toMatchObject({ current: first.current, session: first.session })
  s.session = 42
  deliver(send())
  expect((await api.initial()).session).toBe(42)
  expect(requests).toBe(1)
})

it('restores the prior occurrence array without resending removed tracks and discards it on reset', () => {
  const { s, edit, receiver, send, first } = init()
  const run = (action: 'remove' | 'undo' | 'redo') => {
    edit.edit(s, { type: 'queueEdit', action, keys: action === 'remove' ? ['k8', 'k9'] : [] }, () => {})
    edit.sync(s)
    return send()
  }
  const without = receiver.receive(run('remove'))!
  const undo = run('undo')
  expect(undo).toHaveProperty('restorePrevious', true)
  expect(undo).toHaveProperty('inserted', undefined)
  expect(receiver.receive(undo)?.queue).toBe(first.queue)
  const redo = run('redo')
  expect(receiver.receive(redo)?.queue).toBe(without.queue)
  const reset = new QueueReceiver()
  reset.receive(structuredClone(without))
  expect(reset.receive(undo)).toBeUndefined()
})

it('uses a verified queue suffix and falls back to explicit positions for non-sequential plans', () => {
  const { s, receiver, send } = init()
  for (const start of [0, 22, 999, 1000]) {
    s.queueView = {
      ...s.queueView!,
      version: s.queueView!.version + 1,
      upcoming: s.queue.slice(start).map((entry) => entry.key)
    }
    const delta = send()
    expect(delta).toHaveProperty('upcoming', start)
    expect(receiver.receive(delta)).toEqual(s)
  }
  s.queueView = { ...s.queueView!, upcoming: ['k999', 'k0', 'k998'] }
  const delta = send()
  expect(delta).toHaveProperty('upcoming', new Uint32Array([999, 0, 998]))
  for (const invalid of [-1, 0.5, NaN, 1001])
    expect(receiver.receive({ ...delta, upcoming: invalid } as typeof delta)).toBeUndefined()
  expect(receiver.receive(delta)).toEqual(s)
})

it('validates the whole removal atomically, protects the current occurrence and ignores repeated keys', () => {
  const { s, edit, send, receiver } = init()
  const before = s.queue
  const drop = (keys: string[]) => edit.edit(s, { type: 'queueEdit', action: 'remove', keys }, () => {})
  expect(drop(['k8', 'deleted'])).toBeTruthy()
  expect(s.queue).toBe(before)
  expect(drop([s.current, s.current])).toBe('')
  expect(s.queue).toBe(before)
  expect(drop(['k999', s.current, 'k8', 'k8'])).toBe('')
  expect(s.queue).toEqual(before.filter((_, i) => i !== 8 && i !== 999))
  edit.sync(s)
  expect(receiver.receive(send())).toEqual(s)
  expect(edit.edit(s, { type: 'queueEdit', action: 'undo' }, () => {})).toBe('')
  edit.sync(s)
  expect(s.queue).toBe(before)
  expect(receiver.receive(send())).toEqual(s)
})

it('checks suffix ownership across queues and preserves out-of-order heard items', () => {
  const { s, edit, send, receiver } = init()
  const first = s.queueView!.upcoming
  expect(isQueueSuffix(s.queue, first)).toBe(true)
  const other = s.queue.slice()
  ;[other[9], other[10]] = [other[10], other[9]]
  expect(isQueueSuffix(other, first)).toBe(false)
  edit.order.restore({ ...edit.order.plan, seen: [s.current, 'k7'] }, s.queue, s.current)
  edit.sync(s)
  expect(s.queueView!.upcoming).not.toContain('k7')
  expect(receiver.receive(send())).toEqual(s)
  edit.order.accept('k1', 1, 1000)
  s.current = 'k1'
  edit.sync(s)
  expect(s.queueView!.upcoming).not.toContain('k7')
  expect(receiver.receive(send())).toEqual(s)
})

it('validates long selections in both directions including gaps, duplicates and stale keys', () => {
  for (const reverse of [false, true]) {
    const { s, edit, send, receiver } = init()
    const before = s.queue
    const keys = before.map((e) => e.key).filter((_, i) => i % 213 !== 10)
    if (reverse) keys.reverse()
    const drop = (keys: string[]) => edit.edit(s, { type: 'queueEdit', action: 'remove', keys }, () => {})
    expect(drop([...keys, 'unknown'])).toBeTruthy()
    expect(s.queue).toBe(before)
    expect(drop([...keys, 'k15', s.current])).toBe('')
    expect(s.queue).toEqual(before.filter((e, i) => i % 213 === 10 || e.key === s.current))
    edit.sync(s)
    expect(receiver.receive(send())).toEqual(s)
    edit.edit(s, { type: 'queueEdit', action: 'undo' }, () => {})
    edit.sync(s)
    expect(receiver.receive(send())).toEqual(s)
  }
})

it('keeps occurrence key limits and rejects malformed batch payloads before editing', () => {
  const valid = (keys: unknown) =>
    queueEditSchema.safeParse({ type: 'queueEdit', action: 'remove', keys }).success
  const example = { type: 'queueEdit', action: 'remove', keys: ['q1'], version: 1 }
  expect(queueEditSchema.parse(example)).toEqual(commandSchema.parse(example))
  expect(queueEditSchema.safeParse({ ...example, extra: 'ignored' }).success).toBe(false)
  expect(queueEditSchema.safeParse({ ...example, type: 'history' }).success).toBe(false)
  expect(valid(['x'.repeat(512), ''])).toBe(true)
  expect(valid(Array(200000).fill('ok'))).toBe(true)
  for (const keys of [null, 'a', [false], new Array(2), ['ok', undefined], ['x'.repeat(513)], Array(200001).fill('x')])
    expect(valid(keys)).toBe(false)
})

it('keeps list and queue pages independent across boundaries, undo and an irregular order', () => {
  const { s, edit } = init()
  const id = '同曲 🎼'
  s.tracks[id] = { ...s.tracks.a, id }
  s.queue = Array.from({ length: 8193 }, (_, i) => ({
    key: 'k' + i,
    id: i % 2 ? 'a' : id
  }))
  s.lists[0].ids = [...s.queue.map((e) => e.id), 'not-in-catalog']
  edit.sync(s)
  const sender = new QueueSender()
  const receiver = new QueueReceiver()
  const send = () => structuredClone(sender.send(s))
  const base = send()
  expect(base).toHaveProperty('queuePages.length', 9)
  expect(base).toHaveProperty('suffixStart', 1)
  expect(base).not.toHaveProperty('queue')
  expect(receiver.receive(base)).toEqual(s)
  for (const action of ['remove', 'undo'] as const) {
    edit.edit(s, { type: 'queueEdit', action, keys: ['k1023', 'k1024', 'k8192'] }, () => {})
    edit.sync(s)
    expect(receiver.receive(send())).toEqual(s)
  }
  edit.order.schedule(['k6000'], 'next')
  edit.sync(s)
  const shuffled = structuredClone(new QueueSender().send(s))
  expect(new QueueReceiver().receive(shuffled)).toEqual(s)
  s.lists[0].ids[1024] = 'a'
  expect(receiver.receive(send())).toEqual(s)
})

it('round trips a paged catalog, preserves keys and values, then applies ordinary metadata deltas', () => {
  const { s, edit } = init()
  const tracks = Object.create(null)
  s.queue = Array.from({ length: 8193 }, (_, i) => {
    const id = i === 0 ? '__proto__' : 'track-' + i
    tracks[id] = { ...s.tracks.a, id, title: '歌 🎵 ' + i, plays: 0, missing: false,
      credits: [{ name: '演奏者' }], artist: '' }
    return { key: 'k' + i, id }
  })
  s.tracks = tracks
  edit.sync(s)
  const sender = new QueueSender(), receiver = new QueueReceiver()
  const wire = structuredClone(sender.send(s))
  expect(wire).not.toHaveProperty('tracks')
  expect(wire).toHaveProperty('catalogPages.length', 9)
  const first = receiver.receive(wire)!
  expect(first.tracks).toEqual(tracks)
  expect(first.queue).toEqual(s.queue)
  const id = 'track-1024'
  publishTrack(s, { ...s.tracks[id], artist: 'Updated' })
  const update = structuredClone(sender.send(s))
  expect(update).not.toHaveProperty('catalogPages')
  expect(receiver.receive(update)?.tracks[id].artist).toBe('Updated')
  expect(first.tracks[id].artist).toBe('')
})
