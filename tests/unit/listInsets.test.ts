import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { listInsets, returnOverlap, returnPlacement } from '../../src/renderer/src/ui/listInsets'

// 模拟左右各一像素的边框。分数位置、命中和焦点另外通过 Electron 验证。
function viewport(width: number, height: number, returnDock?: 'side' | 'header' | 'toolbar') {
  return {
    dataset: { returnDock },
    style: { overflowY: 'auto', scrollPaddingTop: '0px', scrollPaddingBottom: '0px' },
    clientWidth: width, clientHeight: height, clientLeft: 1, clientTop: 1,
    offsetWidth: width + 9, offsetHeight: height + 2, scrollTop: 0,
    matches: () => false,
    getBoundingClientRect: () => ({ left: 0, bottom: height })
  } as unknown as HTMLElement
}

const place = (el: HTMLElement, parent: HTMLElement | null = null) => returnPlacement(el, parent, listInsets(el))
beforeEach(() => { vi.stubGlobal('getComputedStyle', (el: HTMLElement) => el.style) })
afterEach(() => { vi.unstubAllGlobals() })

it('带结束提示的列表在整行放不下时并排留位，不改变普通列表和独立停靠', () => {
  const el = viewport(320, 172)
  expect(listInsets(el).short).toBe(false)
  el.dataset.returnMinHeight = '215'
  expect(listInsets(el)).toMatchObject({ short: true, space: 0 })
  Object.assign(el, { clientHeight: 215 })
  expect(listInsets(el)).toMatchObject({ short: false, space: 52 })
  expect(place(el).tail).toBe(52)
  el.style.scrollPaddingTop = '1px'
  expect(listInsets(el).short).toBe(true)
  el.dataset.returnDock = 'header'
  expect(listInsets(el).short).toBe(false)
})

it('左右边框、滚动条和键盘定位留白不改变按钮与可视边界的间距', () => {
  const el = viewport(300, 240)
  el.style.scrollPaddingTop = el.style.scrollPaddingBottom = '6px'
  el.style.paddingInlineEnd = '21px'
  expect(place(el)).toMatchObject({ inset: 16, clearance: 9, inline: 0, reserve: 52 })
  Object.assign(el, { clientWidth: 307, clientHeight: 233 })
  expect(place(el)).toMatchObject({ inset: 9, clearance: 16, inline: 0 })
  el.style.scrollPaddingBottom = '120px'
  expect(place(el).clearance).toBe(16)
  expect(returnPlacement(el, null, listInsets(el), 120).clearance).toBe(136)
})

it('父级仅允许滚动或停靠区不相交时无需错开，真正相交时不随滚动回跳', () => {
  const parent = viewport(300, 320)
  const el = viewport(296, 124)
  let bottom = 360
  Object.assign(el, { getBoundingClientRect: () => ({ left: 0, bottom: bottom - parent.scrollTop }) })
  expect(place(el, parent)).toMatchObject({ inset: 16, limit: 320 })
  Object.assign(parent, { matches: () => true })
  expect(place(el, parent).inset).toBe(60)
  parent.scrollTop = 100
  expect(place(el, parent).inset).toBe(60)
  bottom = 180
  expect(place(el, parent).inset).toBe(16)
  parent.style.overflowY = 'visible'
  expect(place(el, parent).limit).toBeNull()
})

it('标题中的回顶不挤压单列菜单或换行标签，矮窗口也不重复预留行尾', () => {
  const parent = viewport(240, 180)
  Object.assign(parent, { matches: () => true })
  for (const height of [38, 80, 124, 290]) {
    const chips = viewport(224, height, 'header')
    chips.style.paddingInlineEnd = '4px'
    expect(listInsets(chips)).toMatchObject({ size: 40, short: false, space: 0 })
    expect(place(chips, parent)).toMatchObject({ inline: 0, reserve: 0, clearance: 0, limit: 180 })
  }
})

it('工具栏回顶在低高度也不占用行尾、底部和键盘定位空间', () => {
  const el = viewport(190, 63, 'toolbar')
  el.style.scrollPaddingBottom = '9px'
  expect(listInsets(el)).toMatchObject({ short: false, space: 0, bottom: 9 })
  expect(place(el)).toMatchObject({ inline: 0, reserve: 0, clearance: 0, tail: 0 })
})

it('表单键盘定位间距不重复占位，底栏只扣除实际遮挡的部分', () => {
  const el = viewport(310, 244)
  Object.assign(el.style, { paddingBottom: '18px', scrollPaddingBottom: '16px' })
  expect(place(el).tail).toBe(34)
  expect(returnPlacement(el, null, listInsets(el), 8).tail).toBe(42)
  expect(returnPlacement(el, null, listInsets(el), 18).tail).toBe(52)
  expect(place(el).tail).toBe(34)
})

it('末行复用底部内边距和实际行间距，但不借用播放栏占位', () => {
  const el = viewport(310, 244)
  Object.assign(el.style, { paddingBottom: '16px', rowGap: '6px' })
  expect(place(el).tail).toBe(36)
  Object.assign(el.style, { display: 'flex', flexDirection: 'column' })
  expect(place(el).tail).toBe(30)
  Object.assign(el.style, { display: 'grid', paddingBottom: '104px', scrollPaddingBottom: '90px' })
  expect(listInsets(el).bottom).toBe(142)
  const tail = () => returnPlacement(el, null, listInsets(el), 90).tail
  expect(tail()).toBe(32)
  el.style.paddingBottom = '141px'
  expect(tail()).toBe(1)
  el.style.paddingBottom = '142px'
  expect(tail()).toBe(0)
})

it('外置停靠和极矮视口仍有独立空间', () => {
  expect(place(viewport(260, 80, 'side'))).toMatchObject({ inset: -48, reserve: 56 })
  const short = viewport(260, 56)
  expect(listInsets(short)).toMatchObject({ size: 40, short: true, space: 0 })
  expect(place(short).clearance).toBe(9)
  expect(place(short).inline).toBe(52)
  short.style.paddingInlineEnd = '52px'
  expect(place(short).inline).toBe(52)
  expect(place(viewport(56, 143))).toMatchObject({ inset: 16, clearance: 9 })
})

it('仅按按钮下方真正覆盖列表的栏位计算底部间距', () => {
  const el = viewport(300, 240)
  const overlays = [
    { left: 0, right: 320, top: 145, bottom: 236, width: 320, height: 91 },
    { left: 0, right: 200, top: 70, bottom: 132, width: 200, height: 62 }
  ]
  const main = { querySelectorAll: () => overlays.map(box => ({ getBoundingClientRect: () => box })) }
  Object.assign(el, {
    getBoundingClientRect: () => ({ top: 0, left: 0 }),
    closest: () => ({ closest: () => main })
  })
  expect(returnOverlap(el)).toBe(96)
  overlays[1].right = 290
  expect(returnOverlap(el)).toBe(171)
  overlays.length = 0
  expect(returnOverlap(el)).toBe(0)
})
