import { expect, it } from 'vitest'
import { tabScrollLeft } from '../../src/renderer/src/ui/tabVisibility'

it('视口不变时前置标签加宽仍能完整显示原先可见的选中项', () => {
  const previous = { left: 190, width: 89 }
  const next = { left: 362, width: 59 }
  expect(tabScrollLeft(next, previous, 0, 345, 0)).toBe(76)
  expect(tabScrollLeft({ left: 60, width: 50 }, next, 76, 345, 4)).toBe(56)
})

it('前置项收窄和滚动上限同步变化时按旧视口判断，按新位置修正', () => {
  const previous = { left: 399, width: 100 }
  const next = { left: 240, width: 100 }
  expect(tabScrollLeft(next, previous, 250, 200, 0, 380)).toBe(240)
  expect(tabScrollLeft(next, previous, 250, 200, 0, 405)).toBe(250)
})

it('手动滚离后内容刷新不抢回视口，重新改选则滚到对应项', () => {
  const previous = { left: 190, width: 89 }
  const next = { left: 180, width: 90 }
  expect(tabScrollLeft(next, previous, 300, 345, 4)).toBe(300)
  expect(tabScrollLeft(next, undefined, 300, 345, 4)).toBe(176)
  expect(tabScrollLeft(previous, previous, 300, 345, 4)).toBe(300)
})

it('分数缩放时保留小数边界，超宽标签连续重排始终靠起点展示', () => {
  const previous = { left: 100.25, width: 99.5 }
  const next = { left: 100.25, width: 125.125 }
  expect(tabScrollLeft(next, previous, 99.5, 100, 3)).toBe(97.25)
  expect(tabScrollLeft(next, undefined, 97.25, 100, 3)).toBe(97.25)
  expect(tabScrollLeft({ left: 103.25, width: 99.5 }, previous, 99.5, 100, 0)).toBe(102.75)
})
