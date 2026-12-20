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

it('matches multilingual fields, exact occurrence numbers and replacement metadata', () => {
  const t = { title: 'Ｓｕｍｍｅｒ 海', artist: 'ÅBC', album: 'Urban Folk' } as Track
  const search = queueTextSearch(
    new Map([
      ['one', { track: t }],
      ['two', { track: t }]
    ])
  )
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
