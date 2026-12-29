import { expect, it } from 'vitest'
import {
  adjacent,
  cardSize,
  detached,
  locate,
  matchDisplay,
  overlap,
  preset,
  preview,
  project,
  readPlacement,
  safeArea
} from '../../src/core/islandPlacement'
import { IslandMemory, moveSchema } from '../../src/main/windows/islandMemory'
import { commandSchema } from '../../src/main/commands'

const display = (id: number, x: number, y: number, width: number, height: number) => ({
  id,
  workArea: { x, y, width, height },
  bounds: { x, y, width, height: height + 48 }
})
const a = display(1, 0, 0, 1920, 1032),
  b = display(2, -1440, -100, 1440, 852),
  top = display(3, 0, -960, 1600, 912)
const p = preset(a, 4)

it('I01 validates the placement envelope and drops only invalid records', () => {
  for (const data of [undefined, [], { version: 99 }, { version: 1, remember: 42 }])
    expect(readPlacement(data)).toEqual({
      version: 1,
      remember: true,
      locked: false,
      orientation: 'wide',
      cards: {}
    })
  expect(readPlacement({ version: 1, remember: false, strip: p })).toEqual({ version: 1, remember: false })
  const value = readPlacement({
    version: 1,
    remember: true,
    locked: 1,
    strip: { ...p, y: { ratio: NaN } },
    cards: { portrait: { ...p, x: { ratio: 2 } }, wide: { ...p, workArea: { ...a.workArea, width: 0 } } }
  })
  expect(value).toMatchObject({
    locked: false,
    strip: undefined,
    cards: { wide: undefined, portrait: { x: { ratio: 1 } } }
  })
})
it('I02 I09 projects the original travel, including zero span, negative and vertical monitors', () => {
  const free = locate(a, a.workArea, { x: 786, y: 496, width: 348, height: 40 })
  expect(free).toEqual(p)
  expect(project(p, b.workArea)).toMatchObject({ x: -894, y: 306 })
  expect(project(p, top.workArea)).toMatchObject({ x: 626, y: -524 })
  expect(project(preset(b, 6), b.workArea)).toMatchObject({ x: -1428, y: 700 })
  expect(project(preset(b, 8), b.workArea)).toMatchObject({ x: -360, y: 700 })
  const old = { ...p, x: { ratio: 0.32 } }
  expect(locate(a, { ...a.workArea, width: 348 }, project(p, a.workArea), {}, old).x).toEqual(old.x)
  for (const d of [a, b, top])
    for (let i = 0; i < 100; i++) {
      const initial = project({ ...p, x: { ratio: i / 100 } }, d.workArea)
      expect(project(locate(d, d.workArea, initial), d.workArea)).toEqual(initial)
    }
})
it('I06 keeps both surfaces reachable in all 108 combinations, choosing a side before cropping', () => {
  for (const [width, height] of [
    [320, 600],
    [390, 660],
    [768, 570],
    [900, 700],
    [1060, 610],
    [1440, 900]
  ]) {
    const d = display(4, -width, -100, width, height)
    for (let index = 0; index < 9; index++)
      for (const portrait of [true, false]) {
        const strip = project(preset(d, index), d.workArea)
        const { bounds: card } = adjacent(d.workArea, strip, cardSize(portrait))!
        expect(overlap(card, strip)).toBe(false)
        expect(
          card.x >= -width &&
            card.x + card.width <= 0 &&
            card.y >= -100 &&
            card.y + card.height <= height - 100
        ).toBe(true)
        expect(card.height).toBeGreaterThan(175)
      }
  }
  const size = cardSize(true),
    area = { ...a.workArea, height: 620 }
  expect(adjacent(area, project(p, area), size)?.side).toBe('left')
  expect(adjacent(a.workArea, project(p, a.workArea), cardSize(false), 'below')?.side).toBe('below')
})
it('I08 snaps each axis independently, keeps hysteresis and reserves auto-hide once', () => {
  const at = (x: number) => ({ ...project(p, a.workArea), x, y: 972 })
  expect(preview(a.workArea, at(20))).toEqual({ x: 'start', y: 'end' })
  expect(preview(a.workArea, at(30), { x: 'start' }).x).toBe('start')
  expect(preview(a.workArea, at(31), { x: 'start' }).x).toBeUndefined()
  expect([detached(-15, false), detached(-16, false), detached(-9, true), detached(-8, true)]).toEqual([
    false,
    true,
    true,
    false
  ])
  for (const inset of [0, 2, 48])
    expect(safeArea({ ...a, workArea: { ...a.workArea, height: 1080 - inset } }, 48)).toEqual(a.workArea)
})
it('I10 accepts unique work areas after re-enumeration but never guesses from resolution', () => {
  expect(matchDisplay([b, top], p)).toBeUndefined()
  expect(matchDisplay([{ ...a, id: 7 }], p)?.id).toBe(7)
  expect(
    matchDisplay(
      [
        { ...a, id: 7 },
        { ...a, id: 8 }
      ],
      p
    )
  ).toBeUndefined()
})
it('I11 I12 preserves session only on forget and only reports an actual failed write', () => {
  const writes: unknown[] = []
  const m = new IslandMemory(
    { version: 2 },
    (data) => writes.push(data),
    () => {}
  )
  expect(writes).toEqual([])
  m.commit({ ...m.value, locked: true, cards: { portrait: p }, strip: { ...p, dock: true } })
  m.setting('reset')
  expect(m.status.undo).toBe(true)
  m.setting('undo')
  expect(m.value.cards.portrait).toEqual(p)
  m.setting('forget')
  expect(writes.at(-1)).toEqual({ version: 1, remember: false })
  expect(m.value.locked).toBe(true)
  m.saved(false)
  expect(m.status.failed).toBe(true)
  m.setting('retry')
  m.saved(true)
  expect(m.status.failed).toBe(false)
  m.close()
  expect(m.value.locked).toBe(false)
  expect(m.value.strip).toBeUndefined()
})
it('accepts exactly one taskbar lyric setting per menu action', () => {
  const accepts = (patch: unknown) => moveSchema.safeParse({ kind: 'lyrics', patch }).success
  for (const patch of [
    { islandLyricOnly: true },
    { islandLyricBackground: false },
    { islandLyricAlign: 'center' },
    { islandLyricSize: 11 },
    { islandLyricSize: 22 }
  ]) expect(accepts(patch)).toBe(true)
  for (const patch of [
    {}, { islandLyricOnly: 1 }, { islandLyricAlign: 'start' }, { islandLyricBackground: 'false' },
    { islandLyricOnly: true, islandLyricSize: 14 }, { islandLyricSize: 12, mute: true },
    ...[10, 23, 11.5, '15', Infinity, NaN].map((islandLyricSize) => ({ islandLyricSize }))
  ]) expect(accepts(patch)).toBe(false)
})
it('I16 rejects excess fields, arbitrary bounds, non-finite coordinates and command crossover', () => {
  for (const c of [
    { kind: 'start', id: 0, x: 1, y: 0, touch: false },
    { kind: 'menu', x: 1 },
    { kind: 'preset', index: 9 },
    { kind: 'step', id: 4, x: 0, y: 9 },
    { kind: 'drag', id: 2, x: NaN, y: 2, alt: false },
    { kind: 'end', id: 2, x: 1e7, y: 0, alt: true },
    { kind: 'forget' },
    { kind: 'setBounds' }
  ])
    expect(moveSchema.safeParse(c).success).toBe(false)
  expect(commandSchema.safeParse({ type: 'islandPosition', action: 'find' }).success).toBe(true)
  expect(commandSchema.safeParse({ type: 'islandPosition', action: 'move', x: 0 }).success).toBe(false)
})
