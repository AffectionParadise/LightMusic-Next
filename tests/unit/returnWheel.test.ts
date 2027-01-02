import { expect, it, vi } from 'vitest'
import { forwardedWheel } from '../../src/renderer/src/lib/wheel'

function viewport(step = 1) {
  const el = {
    scrollTop: 0, scrollHeight: 880, clientHeight: 440,
    scrollTo({ top }: ScrollToOptions) {
      this.scrollTop = Math.max(0, Math.min(440, Math.round((top ?? 0) / step) * step))
    }
  }
  return { el, scroll: forwardedWheel(el as HTMLElement) }
}

it('回顶停靠位累积被舍去的小数，连续输入按实际位移结算', () => {
  const { el, scroll } = viewport()
  for (let i = 0; i < 32; i++) scroll(0.2)
  expect(el.scrollTop).toBe(6)
  scroll(-0.6)
  expect(el.scrollTop).toBe(5)
  scroll(NaN)
  scroll(Infinity)
  expect(el.scrollTop).toBe(5)
})

it('吸附列表跨行后不回弹，换向、定位和触底都清除旧手势', () => {
  const { el, scroll } = viewport(44)
  scroll(16)
  scroll(16)
  expect(el.scrollTop).toBe(44)
  scroll(2)
  scroll(15)
  scroll(-10)
  scroll(-14)
  expect(el.scrollTop).toBe(0)
  scroll(18)
  el.scrollTop = 88
  scroll(6)
  expect(el.scrollTop).toBe(88)
  scroll(2000)
  expect(el.scrollTop).toBe(440)
  scroll(-32)
  expect(el.scrollTop).toBe(396)
})

it('分数缩放的实际末端超过整数高度差时，仍能逐步向上滚动', () => {
  const el = {
    scrollTop: 731.2, scrollHeight: 931, clientHeight: 200,
    scrollTo({ top }: ScrollToOptions) {
      this.scrollTop = Math.round((top ?? 0) * 2.5) / 2.5
    }
  }
  const scroll = forwardedWheel(el as HTMLElement)
  for (let i = 0; i < 32; i++) scroll(-0.2)
  expect(el.scrollTop).toBeCloseTo(724.8)
})

it('停顿后重新滚动不叠加上一轮未跨行的位移', () => {
  using now = vi.spyOn(performance, 'now').mockReturnValue(100)
  const { el, scroll } = viewport(44)
  scroll(12)
  now.mockReturnValue(500)
  scroll(12)
  expect(el.scrollTop).toBe(0)
  scroll(12)
  expect(el.scrollTop).toBe(44)
})

it('窄窗横排只改变横向位置，保留细小增量并在末尾立即换向', () => {
  const el = {
    scrollLeft: 0, scrollTop: 12, scrollWidth: 440, clientWidth: 220,
    scrollTo({ left, top }: ScrollToOptions) {
      this.scrollTop = top ?? this.scrollTop
      this.scrollLeft = Math.min(220, Math.max(0, Math.round(left ?? 0)))
    }
  }
  const move = forwardedWheel(el as HTMLElement, 'left')
  for (let i = 0; i < 32; i++) move(0.2)
  expect(el.scrollLeft).toBe(6)
  move(500)
  expect(el.scrollLeft).toBe(220)
  move(-21)
  expect(el.scrollLeft).toBe(199)
  expect(el.scrollTop).toBe(12)
})
