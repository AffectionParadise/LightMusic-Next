import { expect, it } from 'vitest'
import { lastDay, parseDay } from '../../src/core/listeningRange'
import { calendarTarget, dateAt, pickDate, rangeDraft } from '../../src/renderer/src/features/annual/calendarGrid'

it('日期键盘按行移动，月末与闰日翻页不溢出', () => {
  const leap = parseDay('2024-02-29')!
  expect(calendarTarget('day', leap, 31, 'Home', false)).toBe(leap - 3)
  expect(calendarTarget('day', leap, 31, 'End', false)).toBe(leap + 3)
  expect(calendarTarget('day', leap, 31, 'ArrowDown', false)).toBe(leap + 7)
  expect(calendarTarget('day', leap, 31, 'PageUp', true)).toBe(parseDay('2023-02-28'))
  expect(calendarTarget('day', dateAt(2024) + 30, 30, 'PageDown', false)).toBe(leap)
})

it('季、月、年按可见列数和各自跨度移动，越界时仍有可聚焦的日期', () => {
  const first = dateAt(2024)
  expect(calendarTarget('quarter', first, 0, 'ArrowDown', false)).toBe(dateAt(2024, 6))
  expect(calendarTarget('quarter', first, 0, 'End', false)).toBe(dateAt(2024, 3))
  expect(calendarTarget('month', first, 0, 'ArrowUp', false)).toBe(dateAt(2023, 9))
  expect(calendarTarget('year', first, 0, 'PageDown', true)).toBe(dateAt(2036))
  expect(calendarTarget('day', 0, 0, 'ArrowLeft', false)).toBe(0)
  expect(calendarTarget('year', dateAt(2243), 9, 'End', false)).toBe(lastDay)
  for (const key of ['Tab', 'Enter', '', 'constructor']) expect(calendarTarget('day', 0, 0, key, false)).toBeUndefined()
})

it('自定义草稿区分待选、同日和反向选择，非法输入后可重新开始', () => {
  const initial = rangeDraft(0, 12)
  const next = pickDate(initial, 8)
  expect(next).toEqual({ start: '1970-01-09', end: '', edge: 'end' })
  expect(pickDate(next, 0)).toEqual(rangeDraft(0, 8))
  expect(pickDate(next, 8)).toEqual(rangeDraft(8, 8))
  expect(pickDate(next, 14)).toEqual(rangeDraft(8, 14))
  for (const start of ['', '2025-02-29']) expect(pickDate({ ...next, start }, 8)).toEqual(next)
  expect(initial).toEqual(rangeDraft(0, 12))
})
