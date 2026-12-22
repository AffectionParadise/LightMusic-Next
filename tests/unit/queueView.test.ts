import { expect, it } from 'vitest'
import { matchIndex, moveRows, selectRows } from '../../src/core/queueView'
const keys = ['a', 'b', 'c', 'a-copy', 'd']
it('selects a range in queue order and toggles individual occurrences', () => {
  expect(selectRows(keys, 'a-copy', 'a', ['a'], false, true)).toEqual(['a', 'a-copy'])
  expect(selectRows(keys, 'b', 'a-copy', ['a-copy'], true, false)).toEqual(['b', 'c', 'a-copy'])
  expect(selectRows(keys, 'b', 'a', ['b'], false, true)).toEqual([])
  expect(selectRows(keys, 'b', 'a-copy', ['d', 'c'], true, true)).toEqual(['b', 'c', 'a-copy', 'd'])
})
it('moves whole selections without changing their order or dropping duplicate tracks', () => {
  expect(moveRows(keys, ['b', 'a'], 'a-copy')).toEqual(['c', 'a-copy', 'a', 'b', 'd'])
  expect(moveRows(keys, ['b', 'a-copy'], 'a')).toEqual(['b', 'a-copy', 'a', 'c', 'd'])
  expect(moveRows(keys, ['a', 'b'], 'b')).toBe(keys)
  expect(moveRows(keys, ['missing'], 'b')).toBe(keys)
})
it('finds an adjacent match, wrapping around the entire queue in both directions', () => {
  expect(matchIndex([0, 3, 5], 5)).toBe(0)
  expect(matchIndex([0, 3, 5], 0, true)).toBe(5)
  expect(matchIndex([0, 3, 5], 4, true)).toBe(3)
  expect(matchIndex([], 2)).toBeUndefined()
})
