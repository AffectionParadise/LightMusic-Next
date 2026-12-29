import { expect, it } from 'vitest'
import { menuOffset, menuScrollAction } from '../../src/renderer/src/ui/menuScroll'

function viewport(scrollTop: number, height: number, scrollLeft = 0) {
  return {
    scrollLeft, scrollTop, scrollHeight: 615, clientHeight: Math.round(height),
    getBoundingClientRect: () => ({ height })
  } as Element
}

it('工具栏让出空间时，连续两次分数像素末尾回调不关闭菜单', () => {
  const original = viewport(51.2, 563.8)
  const next = viewport(50.4, 564.6)
  expect(menuScrollAction(next, menuOffset(original))).toBe('resize')
  expect(menuScrollAction(viewport(49.6, 565.4), menuOffset(next))).toBe('resize')
  expect(menuScrollAction(next, menuOffset(next))).toBe('keep')
})

it('主动微滚、横移、离开底部或从非末尾开始的滚动仍关闭菜单', () => {
  const original = menuOffset(viewport(51.2, 564))
  expect(menuScrollAction(viewport(50.4, 564), original)).toBe('close')
  expect(menuScrollAction(viewport(50.4, 565, 1), original)).toBe('close')
  expect(menuScrollAction(viewport(42, 565), original)).toBe('close')
  expect(menuScrollAction(viewport(40, 575), menuOffset(viewport(43, 564)))).toBe('close')
})
