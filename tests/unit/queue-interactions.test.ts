import { expect, it } from 'vitest'
import { QueueEdits } from '../../src/core/queueEdits'
import { empty } from '../../src/shared/model'
import {
  pickQueueRow,
  queueCanMove,
  queueDropAfter,
  queueHasOther,
  queueMove,
  replaceVisibleSelection
} from '../../src/renderer/src/features/player/queueSelection'

const all = ['a', 'b', 'c', 'a-copy', 'd']
function view(keys = all, chosen: string[] = []) {
  const byKey = new Set(all)
  const picked = new Set(chosen.filter((key) => byKey.has(key)))
  return { keys, byKey, picked, selected: keys.filter((key) => picked.has(key)), pins: new Set<string>() }
}

it('starts a new keyboard range at the cursor if a filter hides the previous anchor', () => {
  const chosen = ['a', 'removed']
  const filtered = view(['b', 'c', 'a-copy'], chosen)
  const result = pickQueueRow(filtered, chosen, 'c', 'a', true, false, 'b')!
  expect(result).toEqual({ anchor: 'b', chosen: ['a', 'b', 'c'] })
  const next = view(filtered.keys, result.chosen)
  expect(pickQueueRow(next, result.chosen, 'a-copy', result.anchor, true, false, 'c')?.chosen)
    .toEqual(['a', 'b', 'c', 'a-copy'])
})

it('anchors the first Shift click and extends through a repeated recording by occurrence', () => {
  const first = pickQueueRow(view(), [], 'a-copy', '', true, false)!
  expect(first).toEqual({ anchor: 'a-copy', chosen: ['a-copy'] })
  expect(pickQueueRow(view(all, first.chosen), first.chosen, 'b', first.anchor, true, false)?.chosen)
    .toEqual(['b', 'c', 'a-copy'])
  expect(pickQueueRow(view(), [], 'missing', 'a', true, false)).toBeUndefined()
})

it('retains only existing hidden assignments when selecting all or inverting visible entries', () => {
  const chosen = ['a', 'removed', 'a-copy']
  const filtered = view(['a-copy', 'c'], chosen)
  expect(replaceVisibleSelection(filtered, chosen, filtered.keys)).toEqual(['a', 'a-copy', 'c'])
  expect(replaceVisibleSelection(filtered, chosen, ['c'])).toEqual(['a', 'c'])
  expect(replaceVisibleSelection(view([], chosen), chosen, [])).toEqual(['a', 'a-copy'])
  expect(replaceVisibleSelection(view(), [], all)).toBe(all)
  expect(pickQueueRow(filtered, chosen, 'c', 'a-copy', false, false)?.chosen).toEqual(['c'])
  expect(pickQueueRow(filtered, chosen, 'c', 'a-copy', false, true)?.chosen).toEqual(['a', 'a-copy', 'c'])
})

it('uses the final half-row including fractional boundaries, independent of the last hint', () => {
  const row = { top: 12.25, height: 36.5 }
  expect(queueDropAfter(30.49, row)).toBe(false)
  expect(queueDropAfter(30.5, row)).toBe(true)
  expect(queueDropAfter(30.5, { ...row, top: 18 })).toBe(false)
})

it('guards the active entry without blocking another occurrence of the same track', () => {
  expect(queueHasOther([], 'a')).toBe(false)
  expect(queueHasOther(['a'], 'a')).toBe(false)
  expect(queueHasOther(['a', 'a-copy'], 'a')).toBe(true)
  expect(queueHasOther(['a-copy'], 'a')).toBe(true)
})

it('moves the requested occurrence without touching the other copy or its current playback', () => {
  const s = empty()
  s.queue = all.map((key) => ({ key, id: key === 'a-copy' ? 'a' : key }))
  s.current = 'a'
  const edits = new QueueEdits()
  edits.sync(s)
  const result = queueMove(view(), 'all', ['a-copy', 'b'], 'd', true)!
  expect(result.moved).toEqual(['b', 'a-copy'])
  expect(edits.edit(s, result.command, () => { throw Error('不应重新开始播放') })).toBe('')
  expect(s.queue.map((entry) => entry.key)).toEqual(['a', 'c', 'd', 'b', 'a-copy'])
  expect(s.current).toBe('a')
})

it('keeps existing requests after an insertion into the playback plan without pinning unrelated rows', () => {
  const planned = view()
  planned.pins = new Set(['a', 'b'])
  const result = queueMove(planned, 'plan', ['a-copy'], 'b', false)
  expect(result?.command).toEqual({ type: 'queueEdit', action: 'next', keys: ['a', 'a-copy', 'b'] })
  expect(queueMove(planned, 'plan', ['a-copy'], 'c', true)).toBeUndefined()
})

it('rejects stale drag groups, missing targets, self drops and disabled reorder contexts', () => {
  expect(queueCanMove('played', false, false)).toBe(false)
  expect(queueCanMove('all', true, false)).toBe(false)
  expect(queueCanMove('plan', false, true)).toBe(false)
  for (const tab of ['plan', 'all'] as const) {
    expect(queueCanMove(tab, false, false)).toBe(true)
    expect(queueMove(view(), tab, ['a', 'removed'], 'd', false)).toBeUndefined()
    expect(queueMove(view(), tab, ['a'], 'missing', false)).toBeUndefined()
    expect(queueMove(view(), tab, ['a'], 'a', true)).toBeUndefined()
    expect(queueMove(view(), tab, [], 'b', false)).toBeUndefined()
  }
})
