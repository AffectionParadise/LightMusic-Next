import { it, expect } from 'vitest'
import { editList, compareTracks, sorts, appendUnique, type ListEdit } from '../../src/core/lists'
import { readBehavior } from '../../src/core/behavior'
import { type Track, empty, type Prefs } from '../../src/shared/model'
import { commandSchema } from '../../src/main/commands'
import { update } from '../../src/main/preferences/preferences'

const a: Track = {
  id: 'a',
  title: '第10首',
  artist: 'A',
  album: 'C',
  format: 'WAV',
  duration: 20,
  filename: '02.wav',
  tagTitle: '',
  bytes: 100,
  modified: 100,
  accessed: 200,
  created: 20
}
const b: Track = {
  id: 'b',
  title: '第2首',
  artist: 'B',
  album: 'B',
  format: 'WAV',
  duration: 10,
  filename: '01.wav',
  tagTitle: '题目',
  bytes: 200,
  modified: 50,
  accessed: 100,
  created: 40
}
const ids = ['a', 'b', 'a', 'b']
const run = (params: Partial<ListEdit>, sort = '') =>
  editList(
    ids,
    { type: 'listEdit', action: 'remove', id: 'test', snapshot: ids, ...params },
    { a, b },
    sort,
    false
  )
it('retains the other occurrence and guards stale selections', () => {
  expect(run({ positions: [2] })).toEqual(['a', 'b', 'b'])
  expect(run({ positions: [-1] })).toBeUndefined()
  expect(run({ snapshot: ids.toReversed() })).toBeUndefined()
  expect(run({ action: 'move', positions: [0, 1], target: 2 })).toEqual(['a', 'a', 'b', 'b'])
  expect(run({ action: 'move', positions: [1], target: 3 }, 'title')).toBeUndefined()
  expect(run({ action: 'dedupe' })).toEqual(['a', 'b'])
  expect(run({ action: 'clear' })).toEqual([])
  expect(run({ action: 'reverse' }, 'filename')).toEqual(['a', 'a', 'b', 'b'])
  expect(run({ action: 'sort' }, 'duration')).toEqual(['b', 'b', 'a', 'a'])
  expect(appendUnique(ids, ['a', 'c', 'c'])).toEqual([...ids, 'c'])
  expect(ids).toEqual(['a', 'b', 'a', 'b'])
})
it('keeps videos intact when editing a mixed favorites list from the songs tab', () => {
  const snapshot = ['mv1', 'a', 'mv2', 'b']
  const library = { a, b, mv1: { ...a, id: 'mv1', video: true }, mv2: { ...b, id: 'mv2', video: true } }
  const change = (action: ListEdit['action'], positions?: number[]) =>
    editList(snapshot, { type: 'listEdit', id: 'liked', snapshot, action, positions }, library, '', false)
  expect(change('clear')).toEqual(['mv1', 'mv2'])
  expect(change('remove', [1])).toEqual(['a', 'mv1', 'mv2'])
  expect(change('reverse')).toEqual(['b', 'a', 'mv1', 'mv2'])
  expect(change('remove', [2])).toBeUndefined()
})
it('maps every Java sort method, including empty tags and numeric filenames', () => {
  const direction = [1, -1, -1, 1, 1, 1, -1, 1, 1, -1]
  expect(sorts.length).toBe(10)
  for (const [i, [key, code]] of sorts.entries()) {
    expect(Math.sign(compareTracks(key, false)(a, b))).toBe(direction[i])
    expect(Math.sign(compareTracks(key, true)(a, b))).toBe(-direction[i])
    const prefs: Partial<Prefs> = {}
    readBehavior({ behavior: { sortMethod: code } }, prefs)
    expect(prefs.sort).toBe(key)
    const s = empty()
    update(s.prefs, prefs)
    expect(s.prefs.sort).toBe(key)
  }
})
it('validates tag values and rejects unknown fields and remote artwork', () => {
  const ok = (patch: unknown) => commandSchema.safeParse({ type: 'tags', ids: ['a'], patch }).success
  expect(ok({ rating: '255', bpm: '', year: '1998', lyrics: '歌词', cover: '' })).toBe(true)
  for (const v of [
    { rating: '256' },
    { year: '-1' },
    { bpm: '0' },
    { bpm: '123.45' },
    { path: 'file' },
    { title: 'A\0b' },
    { cover: 'https://example.org/' },
    { comment: 'x'.repeat(65537) }
  ])
    expect(ok(v)).toBe(false)
  expect(
    commandSchema.safeParse({ type: 'listEdit', snapshot: ids, id: 'a', action: 'move', positions: [-1] })
      .success
  ).toBe(false)
})
