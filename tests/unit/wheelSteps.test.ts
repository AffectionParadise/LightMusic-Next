import { expect, it } from 'vitest'
import { wheelSteps } from '../../src/renderer/src/ui/wheelSteps'

function wheelRail() {
  const row = new EventTarget()
  const steps: number[] = []
  let page = 0
  const detach = wheelSteps(row as HTMLElement, direction => {
    const next = page + direction
    return next >= 0 && next <= 2
  }, direction => {
    page += direction
    steps.push(page)
  })
  function roll(deltaY: number, options: WheelEventInit = {}) {
    const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaX: 0, ...options })
    row.dispatchEvent(event)
    return event.defaultPrevented
  }
  return { roll, steps, detach }
}

it('分段导航在首尾立即放行纵向滚动，反向不继承上次不足一步的距离', () => {
  const { roll, steps, detach } = wheelRail()
  expect(roll(-120)).toBe(false)
  expect(roll(30)).toBe(true)
  expect(roll(-12)).toBe(false)
  expect(roll(16)).toBe(true)
  expect(steps).toEqual([])
  expect(roll(24)).toBe(true)
  expect(roll(1, { deltaMode: 1 })).toBe(true)
  expect(roll(120)).toBe(false)
  expect(roll(-120)).toBe(true)
  expect(steps).toEqual([1, 2, 1])
  detach()
  expect(roll(-120)).toBe(false)
})

it('横向手势、缩放和按住 Shift 的滚轮不触发纵向翻页', () => {
  const { roll, steps, detach } = wheelRail()
  for (const options of [{ deltaX: 40 }, { shiftKey: true }, { metaKey: true }, { ctrlKey: true }, { altKey: true }])
    expect(roll(40, options)).toBe(false)
  expect(steps).toEqual([])
  detach()
})
