import { expect, it } from 'vitest'
import { wallIndexOf, wallLayout, wallDirectory, wallNearestRow, wallScrollAfterResize,
  wallCursorAfterEdit, wallDragTarget, wallEdgeSpeed, wallRadioEntries } from '../../src/renderer/src/features/player/wallLayout'
import { playerChoices, validPlayerChoice } from '../../src/shared/playerChoices'

it('shows the complete radio queue by default and limits only at a valid occurrence', () => {
  const queue = ['a', 'b', 'a', 'c'].map((id, i) => ({ id, key: 't' + i }))
  expect(playerChoices.wallRadioHide).toBe(false)
  expect(wallRadioEntries(queue)).toBe(queue)
  expect(wallRadioEntries(queue, 't0')).toEqual([queue[0]])
  expect(wallRadioEntries(queue, 't2')).toEqual(queue.slice(0, 3))
  expect(wallRadioEntries(queue, 't3')).toBe(queue)
  expect(wallRadioEntries(queue, 'a')).toBe(queue)
  expect(wallRadioEntries(queue, '')).toBe(queue)
  expect(wallRadioEntries([], 't0')).toEqual([])
})

it('hides scheduled occurrences in shuffle, priority and backward playback without reordering covers', () => {
  const q = ['a', 'b', 'a', 'c', 'd'].map((id, i) => ({ id, key: 'k' + i }))
  expect(wallRadioEntries(q, 'k2', ['k3', 'k4'])).toEqual(q.slice(0, 3))
  expect(wallRadioEntries(q, 'k2', ['k0', 'k4', 'k1'])).toEqual([q[2], q[3]])
  expect(wallRadioEntries(q, 'k2', ['k0'])).toEqual(q.slice(1))
  expect(wallRadioEntries(q, 'k2', [])).toBe(q)
  expect(wallRadioEntries(q, 'k2', ['k2', 'removed', 'k1'])).toEqual([q[0], ...q.slice(2)])
  expect(wallRadioEntries(q, 'removed', ['k0'])).toBe(q)
  expect(wallRadioEntries(q, undefined, ['k1'])).toBe(q)
})

it('retains partial rows on queue edits and follows only a previously visible playing occurrence', () => {
  const view = { columns: 7, stride: 185, height: 348, end: 2330 }
  const longer = { ...view, end: 2515 }
  const same = { first: 21, previousPlaying: 40 }
  expect(wallScrollAfterResize(view, longer, 612, 40, same)).toBeCloseTo(612)
  expect(wallScrollAfterResize(view, view, 612)).toBeCloseTo(612)
  const restored = () => ({ ...view, layout: wallLayout(0, view.columns) })
  expect(wallScrollAfterResize(restored(), restored(), 613, 40)).toBeCloseTo(613)
  expect(wallScrollAfterResize(view, view, 612, 90, same)).toBeCloseTo(612)
  const reorder = { first: 28, previousPlaying: 40 }
  expect(wallScrollAfterResize(view, view, 850, 90, reorder)).toBe(2220)
  expect(wallScrollAfterResize(view, view, 850, undefined, reorder)).toBeCloseTo(850)
  expect(wallScrollAfterResize(view, view, 2220, 3, { first: 85, previousPlaying: 90 })).toBe(0)
})

it('keeps the same occurrence across edits and picks its surviving neighbour after removal', () => {
  const queue = ['a','b','c','d','e'].map(key => ({ key, id: 'same' }))
  const [a,b,c,d,e] = queue
  expect(wallCursorAfterEdit(queue, [e,d,a,c,b], 1, '')).toBe(4)
  expect(wallCursorAfterEdit(queue, [a,d,e], 1, '')).toBe(1)
  expect(wallCursorAfterEdit(queue, [a,b,c], 4, '')).toBe(2)
  expect(wallCursorAfterEdit(queue, [], 4, '')).toBe(-1)
  expect(wallCursorAfterEdit(queue, [a,c,d], 1, 'playlist')).toBe(-1)
})

it('maps the live scroll offset and fractional pointer to one insertion side, including row gaps', () => {
  expect(wallDragTarget(52 * 315 + 24.9, 676, 52)).toEqual({ index: 315, after: false })
  expect(wallDragTarget(52 * 315 + 25, 676, 52)).toEqual({ index: 315, after: true })
  expect(wallDragTarget(52 * 316 - .1, 676, 52)).toEqual({ index: 315, after: true })
  expect(wallDragTarget(52 * 316, 676, 52)).toEqual({ index: 316, after: false })
  expect(wallDragTarget(52 * 676, 676, 52)).toBeUndefined()
  expect(wallDragTarget(30 * 95 + 14.4, 96, 30, 1)).toEqual({ index: 95, after: false })
  expect(wallDragTarget(30 * 95 + 14.5, 96, 30, 1)).toEqual({ index: 95, after: true })
  expect(wallDragTarget(30 * 96, 96, 30, 1)).toBeUndefined()
  expect(wallDragTarget(-1, 676, 52)).toBeUndefined()
  expect(wallDragTarget(0, 0, 52)).toBeUndefined()
})

it('scrolls in opposite directions at the edges and stops in the middle or outside', () => {
  for (const h of [60, 201.5, 490]) {
    expect(wallEdgeSpeed(h / 2, h)).toBe(0)
    expect(wallEdgeSpeed(-1, h)).toBe(0)
    expect(wallEdgeSpeed(h, h)).toBe(0)
    expect(wallEdgeSpeed(5, h)).toBeLessThan(0)
    expect(wallEdgeSpeed(5, h)).toBe(-wallEdgeSpeed(h - 5, h))
  }
  expect(wallEdgeSpeed(26, 490)).toBeLessThan(0)
  expect(wallEdgeSpeed(6, 490)).toBeLessThan(wallEdgeSpeed(26, 490))
})

it('keeps both ends and intermediate positions reversible when toggling captions', () => {
  const cards = { columns: 11, stride: 140, height: 396, end: 892 }
  const pictures = { ...cards, stride: 112, end: 640 }
  for (const y of [0, 337, 802, 892]) {
    const top = wallScrollAfterResize(cards, pictures, y)
    expect(wallScrollAfterResize(pictures, cards, top)).toBeCloseTo(y)
  }
})

it('fits a whole row at high zoom and only follows playback if it was in view', () => {
  const grid = { columns: 11, stride: 112, height: 396, end: 640 }
  const poster = { columns: 8, stride: 154, height: 396, end: 1480 }
  expect(wallScrollAfterResize(grid, poster, 0, 19)).toBe(154)
  expect(wallScrollAfterResize(grid, poster, 0, 85)).toBe(0)
  expect(wallScrollAfterResize(grid, poster, 0)).toBe(0)
  const small = { columns: 2, stride: 73, height: 83, end: 3441 }
  expect(wallScrollAfterResize(grid, small, 320) % small.stride).toBe(0)
})

it('keeps a deep recording in view across staggered gaps and recycled rows', () => {
  const grid = { columns: 11, stride: 112, height: 396, end: 6576, layout: wallLayout(0, 11) }
  const layout = wallLayout(3, 7)
  const period = layout.row(674) + 1
  const loop = { columns: 7, stride: 89, height: 500, end: period * 89 * 7 - 500, layout, offset: 3 * period, period }
  const top = wallScrollAfterResize(grid, loop, 26.25 * grid.stride, 2)
  expect(top).toBeCloseTo((loop.offset + layout.row(286) + .25) * loop.stride)
  const back = wallScrollAfterResize(loop, grid, top + period * loop.stride, 2)
  expect(back / grid.stride).toBeCloseTo(Math.floor(layout.before(layout.row(286) * 7) / 11) + .25)
  expect(wallNearestRow(2, period - 1, period)).toBe(period + 2)
  expect(wallNearestRow(2, period - 1, 0)).toBe(2)
  expect(wallScrollAfterResize(grid, loop, 0, 0)).toBe(loop.offset * loop.stride)
})

it('drills into a scan root with both child folders and songs without joining namesakes', () => {
  const node = { folder:'Root/Live/2026', folderRoot:'a', folderId:'album' }
  const root = ['root:a']
  expect(wallDirectory(node, [], '')).toMatchObject({ folder:root,label:'Root' })
  expect(wallDirectory({ ...node,folderRoot:'b' },root,'')).toBeNull()
  expect(wallDirectory(node,root,'')).toMatchObject({ label:'Live' })
  expect(wallDirectory({...node,folder:'Root/Live'},[...root,'Live'],'')).toBe('track')
  expect(wallDirectory(node,[...root,'Live'],'')).toMatchObject({ label:'2026' })
  expect(wallDirectory(node,[...root,'Live','2026'],'')).toBe('track')
  expect(wallDirectory({...node,folderRoot:undefined},root,'')).toBeNull()
  expect(wallDirectory({}, [], 'Other')).toMatchObject({label:'Other'})
})

it.each([0, 1, 2, 3, 4, 5, 6])('keeps every occurrence with %i gaps per 12 slots', gaps => {
  for (const columns of [3,4,5,8,11,15,27]) {
    const l = wallLayout(gaps, columns)
    const seen: number[] = []
    expect(l.row(-1)).toBe(-1)
    expect(l.before(12)).toBe(12-gaps)
    for (let row=0; row<=l.row(121); row++) {
      for (let i=l.before(row*columns); i<Math.min(122,l.before((row+1)*columns)); i++) {
        seen.push(i)
        if (l.row(i)!==row || l.before(l.slot(i))!==i ||
            l.row(l.vertical(i, 1))!==row+1 || l.row(l.vertical(i, -1))!==Math.max(0,row-1))
          throw Error('wall traversal failed at '+[columns, row, i])
      }
    }
    expect(seen).toEqual(Array.from({length:122}, (_,i)=>i))
  }
})

it('restores the same occurrence and never guesses a missing queue key or ambiguous list position', () => {
  const song = { id: 'duplicate', key: 'a' }, other = { ...song, key: 'b' }
  expect(wallIndexOf([other, song], song, '')).toBe(1)
  expect(wallIndexOf([other], song, '')).toBe(-1)
  expect(wallIndexOf([other], song, 'local')).toBe(0)
  expect(wallIndexOf([other, { ...other, key: 'c' }], song, 'local')).toBe(-1)
})

it('rejects invalid look, window counts, styles and directions', () => {
  for(const [key,value] of [['wallLook','none'],['wallSuite','__proto__'],['wallStyle','url(x)'],
    ['wallDirection','north'],['wallWindows',0],['wallWindows',7],['wallWindows',1.5],
    ['wallRemember',1],['wallCard','true'],['wallColor','url(x)'],['wallColor','#12345678'],
    ['wallTint','--fg'],['wallTintAmount',101],['wallRadioHide','false']] as const)
    expect(validPlayerChoice(key,value)).toBe(false)
})
