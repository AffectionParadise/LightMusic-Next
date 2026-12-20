import { expect, it } from 'vitest'
import { queueLayout } from '../../src/renderer/src/features/player/queueWindow'
import {
  parseQueue,
  queueMatcher,
  queueTextSearch
} from '../../src/renderer/src/features/commands/commandSyntax'
import type { Track } from '../../src/shared/model'

it('locates rows and section headings without materializing the 100,000-row list', () => {
  const layout = queueLayout(100000, 46, [0, 11, 99998], 24)
  expect(layout.total).toBe(4600072)
  expect(layout.offset(0)).toBe(0)
  expect(layout.offset(1)).toBe(70)
  expect(layout.offset(12)).toBe(12 * 46 + 48)
  for (const top of [0, 44, 70, 530, 550, 92000, 3232323, layout.total - 400]) {
    const rows = layout.rows(top, 400)
    expect(rows.length).toBeLessThanOrEqual(21)
    expect(rows.some((r) => r.start <= top && r.end > top)).toBe(true)
    expect(rows.at(-1)!.end).toBeGreaterThanOrEqual(top + 400)
  }
  expect(queueLayout(0, 64, [], 24).rows(0, 500)).toEqual([])
})

it('bounds jump overscan without dropping partial rows or headings at either end', () => {
  const layout = queueLayout(100000, 52, [0, 17, 199, 99998], 28)
  expect(layout.rows(0, 0, true)).toEqual(layout.rows(0, 0))
  expect(layout.rows(0, 0)).toHaveLength(6)
  expect(layout.rows(0, 180)).toEqual(layout.rows(0, 0))
  expect(layout.rows(0, 250)).toHaveLength(6)
  expect(layout.rows(1, 250)).toHaveLength(10)
  expect(layout.rows(0, 900).at(-1)!.end).toBeGreaterThanOrEqual(900)
  for (const height of [1, 208, 251, 600]) {
    for (const y of [0, 1, 76, layout.offset(17) - 1, layout.offset(199) + 2, layout.total - height]) {
      const visible = (r: { start: number; end: number }) => r.start < y + height && r.end > y
      const normal = layout.rows(y, height)
      const jump = layout.rows(y, height, true)
      expect(jump.filter(visible)).toEqual(normal.filter(visible))
      const budget = Math.ceil(height / 52) + 3
      expect(jump.length).toBeLessThanOrEqual(y === 0 ? Math.max(6, budget) : budget)
    }
  }
})

it('matches multilingual fields, exact occurrence numbers and replacement metadata', () => {
  const t = { title: 'Ｓｕｍｍｅｒ 海', artist: 'ÅBC', album: 'Urban Folk' } as Track
  const search = queueTextSearch(['one', 'two'], () => t)
  const order = ['two', 'one']
  expect(search(order, '海 summer')).toEqual(order)
  expect(search(order, 'Åbc')).toEqual(order)
  expect(search(['one'], 'Folk')).toEqual(['one'])
  expect(search(order, 'winter')).toEqual([])
  const find = (query: string) => queueMatcher(parseQueue(query))
  expect(find('summer 海 @artist:åbc @album:"urban folk"')(t, 8)).toBe(true)
  expect(find('summer')({ ...t, title: 'Winter' }, 8)).toBe(false)
  expect(find('#00009 @artist:åbc')(t, 8)).toBe(true)
  expect(find('#9 @artist:xyz')(t, 8)).toBe(false)
  expect(find('#9')(t, 9)).toBe(false)
  expect(find('--unknown')(t, 8)).toBe(false)
})

it('matches normalized terms within each occurrence, including block edges and shuffled views', () => {
  const keys = Array.from({ length: 1031 }, (_, i) => 'item-' + i)
  const tracks = keys.map(
    (key, i) =>
      ({
        title: (i % 3 ? 'Å片段\n' : 'Στερεό\n') + key + (i % 5 ? ' 🐈' : ' ＡＢ'),
        artist: i % 2 ? '演奏者\n李' : 'BOSSA Nova',
        album: i % 7 ? undefined : 'Ａ\u030a jazz'
      }) as Track
  )
  let reads = 0
  const search = queueTextSearch(keys, (i) => {
    reads++
    return tracks[i]
  })
  expect(search(keys.slice(1024), 'item-1030')).toEqual([keys[1030]])
  expect(reads).toBe(7)
  for (const query of [
    '🐈',
    '片段 李',
    'Å JAZZ',
    'ΣΤΕΡΕΌ Nova',
    '演奏者 ＡＢ',
    'item-255',
    'item-256',
    '🐈 🐈',
    'missing',
    'item-5 item-6'
  ]) {
    const expected = keys.filter((_, i) => queueMatcher(parseQueue(query))(tracks[i], i))
    expect(search(keys, query)).toEqual(expected)
    expect(search(keys.slice(255), query)).toEqual(expected.filter((k) => Number(k.slice(5)) >= 255))
    expect(search([...keys].reverse(), query)).toEqual([...expected].reverse())
  }
  expect(reads).toBe(keys.length)
  expect(search([], '李')).toEqual([])
})
