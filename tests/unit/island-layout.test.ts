import { expect, it, vi } from 'vitest'
import type { Display } from 'electron'
import { IslandLayoutManager } from '../../src/main/windows/islandLayout'
import { IslandMemory } from '../../src/main/windows/islandMemory'
import { preset, overlap } from '../../src/core/islandPlacement'

const { a, b, online } = vi.hoisted(() => {
  const display = (id: number, x: number) => {
    const bounds = { x, y: 0, width: 1440, height: 900 }
    return { id, bounds, workArea: { ...bounds, height: 852 }, scaleFactor: id === 1 ? 1.25 : 1 } as Display
  }
  const a = display(1, 0),
    b = display(2, -1440)
  return { a, b, online: [a, b] }
})
vi.mock('electron', () => ({
  app: { commandLine: { getSwitchValue: () => 'x11' } },
  screen: {
    getPrimaryDisplay: () => a,
    getAllDisplays: () => online,
    getDisplayMatching: ({ x }: { x: number }) => (x < 0 ? b : a),
    getDisplayNearestPoint: ({ x }: { x: number }) => (x < 0 ? b : a)
  }
}))

function fixture() {
  online.splice(0, online.length, a, b)
  const save = vi.fn()
  const memory = new IslandMemory(undefined, save, () => {})
  const wm = new IslandLayoutManager(
    memory,
    () => a,
    () => 0
  )
  return { wm, memory, save }
}
it('主屏标识更新滞后时只在当前可用的负坐标屏幕布局，不写回临时位置', () => {
  const { wm, save } = fixture()
  const start = wm.solve(true)
  online.splice(0)
  expect(wm.solve(true)).toBeUndefined()
  online.push(b)
  const result = wm.solve(true)!
  expect(result.strip.x + result.strip.width).toBeLessThanOrEqual(0)
  expect(result.card!.x + result.card!.width).toBeLessThanOrEqual(0)
  expect(wm.info('strip').displays).toEqual([{ id: b.id, current: true, primary: true }])
  online.unshift(a)
  expect(wm.solve(true)).toEqual(start)
  expect(save).not.toHaveBeenCalled()
})

it('I05 I16 writes once on release and never from preview, cancellation, repeated finish or reconnection', () => {
  const { wm, memory, save } = fixture()
  const first = wm.solve(true)!
  const c = { kind: 'start' as const, x: 26, y: 810, touch: false, id: 1 }
  wm.begin('strip', first.strip, c)
  for (let i = 0; i < 600; i++) {
    wm.update({ kind: 'drag', x: 40 + i, y: 510, id: 1, alt: false })
    wm.solve(true)
  }
  expect(save).not.toHaveBeenCalled()
  wm.finish()
  wm.finish()
  expect(save).toHaveBeenCalledTimes(1)
  const final = wm.solve(true)!
  wm.begin('strip', final.strip, { ...c, id: 2 })
  wm.update({ kind: 'drag', x: -665, y: 305, id: 2, alt: false })
  expect(wm.solve(true)!.strip.x).toBeLessThan(0)
  wm.cancel()
  wm.finish()
  expect(wm.solve(true)).toEqual(final)
  wm.command({ kind: 'display', index: b.id }, 'strip', final.strip)
  const stored = memory.value
  expect(save).toHaveBeenCalledTimes(2)
  online.pop()
  const temp = wm.solve(true)!
  online.push(b)
  expect(wm.solve(true)).toEqual(temp)
  expect(memory.status.back).toBe(true)
  wm.setting('return')
  expect(wm.solve(true)!.strip.x).toBeLessThan(0)
  expect(memory.value).toBe(stored)
  expect(save).toHaveBeenCalledTimes(2)
})
it('I06 I10 avoids collisions without saving and returns an independent card separately', () => {
  const { wm, memory, save } = fixture()
  memory.commit({
    ...memory.value,
    strip: { ...preset(a, 4), dock: false },
    cards: { wide: preset(a, 4), portrait: preset(b, 4) }
  })
  const { strip, card } = wm.solve(true)!
  expect(overlap(strip, card!)).toBe(false)
  expect(memory.value.cards.wide).toEqual(preset(a, 4))
  expect(save).toHaveBeenCalledTimes(1)
  wm.orient()
  const portrait = wm.solve(true)!
  expect(portrait.card!.x).toBeLessThan(0)
  online.pop()
  const temp = wm.solve(true)!
  expect(temp.card!.x).toBeGreaterThanOrEqual(0)
  online.push(b)
  expect(wm.solve(true)).toEqual(temp)
  wm.setting('return')
  expect(wm.solve(true)).toEqual(portrait)
  wm.setting('find')
  wm.setting('keep', true)
  expect(memory.value.cards.wide).toEqual(preset(a, 4))
  expect(memory.value.cards.portrait).toBeUndefined()
})
it('pins the actual card in this orientation only and restores follow without moving the strip', () => {
  const { wm, memory, save } = fixture()
  const first = wm.solve(true)!
  const pin = () => wm.command({ kind: 'pin' }, 'card', first.card!)
  wm.command({ kind: 'pin' }, 'strip', first.strip)
  wm.setting('find')
  pin()
  expect(save).not.toHaveBeenCalled()
  wm.setting('revert')
  pin()
  expect(wm.solve(true)).toEqual(first)
  expect(memory.value.cards.wide).toBeDefined()
  pin()
  expect(save).toHaveBeenCalledTimes(1)
  wm.orient()
  expect(wm.info('card').pinned).toBe(false)
  wm.orient()
  wm.command({ kind: 'preset', index: 2 }, 'strip', first.strip)
  const moved = wm.solve(true)!
  expect(moved.card).toEqual(first.card)
  wm.setting('lock')
  wm.command({ kind: 'follow' }, 'card', moved.card!)
  expect(wm.info('card').pinned).toBe(true)
  wm.setting('unlock')
  wm.command({ kind: 'follow' }, 'card', moved.card!)
  expect(memory.value.cards.wide).toBeUndefined()
  expect(wm.solve(true)!.strip).toEqual(moved.strip)
  expect(wm.solve(true)!.card).not.toEqual(first.card)
})
it('I03 I11 keyboard and Alt bypass snap, locked moves never persist', () => {
  const { wm, memory, save } = fixture()
  const start = wm.solve(false)!.strip
  wm.begin('strip', start, { kind: 'start', x: 32, y: 814, id: 1, touch: false })
  wm.update({ kind: 'end', id: 1, x: 25, y: 814, alt: true })
  wm.finish()
  expect(wm.solve(false)!.strip.x).toBe(5)
  wm.begin('strip', wm.solve(false)!.strip)
  wm.update({ kind: 'step', id: wm.move!.id, x: 1, y: 0 })
  wm.finish()
  expect(wm.solve(false)!.strip.x).toBe(6)
  wm.setting('lock')
  wm.begin('strip', start)
  wm.command({ kind: 'preset', index: 1 }, 'strip', start)
  expect(wm.move).toBeUndefined()
  expect(memory.status.locked).toBe(true)
  expect(save).toHaveBeenCalledTimes(3)
})
