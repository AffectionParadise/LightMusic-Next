import { expect, it } from 'vitest'
import { empty, type Track, type Bridge } from '../../src/shared/model'
import { QueueSender, QueueReceiver, publishTrack, trackChanged } from '../../src/core/queueTransfer'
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
