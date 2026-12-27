import { entries, layouts, posters } from './motionSettings.mjs'

export const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x))
export const ease = x => clamp(x) ** 2 * (3 - 2 * clamp(x))
export function variation(index, salt) {
  const n = Math.sin((index + 1) * 29.71 + salt * 73.37) * 8573.314
  return n - Math.floor(n)
}

const selected = (list, key, config) => list.flatMap((_, i) => config[key + i] !== false ? [i] : [])
const choose = (list, seed) => list[Math.floor(seed * list.length)]
const locked = value => /^\d+$/.test(value)
export function design(config, index, text) {
  const textPreview = locked(config.layout)
  const entrancePreview = locked(config.entrance)
  const posterPreview = locked(config.poster)
  let allowed = selected(layouts, 'layout', config)
  const typeOnly = config.poster === 'none' || textPreview || entrancePreview
  let boards = typeOnly ? [] : selected(posters, 'poster', config).filter(id => id !== 8 || /[a-z]/i.test(text))
  if (!allowed.length && !boards.length) {
    allowed = layouts.map((_, i) => i)
    if (!typeOnly) boards = posters.map((_, i) => i).filter(id => id !== 8 || /[a-z]/i.test(text))
  }
  const complex = variation(index, 2) < config.variety / 100
  const calm = allowed.filter(n => [0, 1, 2, 3, 5, 6, 12, 14, 23, 25, 29].includes(n))
  const layout = textPreview ? Number(config.layout) : entrancePreview ? 0 :
    choose(!complex && calm.length ? calm : allowed.length ? allowed : layouts.map((_, i) => i), variation(index, 1))
  const poster = posterPreview ? (config.poster === '8' && !/[a-z]/i.test(text) ? -1 : Number(config.poster)) :
    boards.length && (!allowed.length || variation(index, 3) < 0.12 + config.variety * 0.003)
      ? choose(boards, variation(index, 7)) : -1
  const entrances = config.presetEntries ?? selected(entries, 'entrance', config)
  const enter = entrancePreview ? Number(config.entrance) :
    choose(entrances.length ? entrances : entries.map((_, i) => i), variation(index, 4))
  return { layout, poster, enter }
}

// Build the lyric itself as the poster. Units are measured words, never raster
// copies of the rendered line. A long line wraps before the layout is applied.
const posterLayouts = [6, 2, 27, 6, 3, 30, 31, 0, 23, 0, 11, 31, 1, 9, 28]
export function composition({ layout, poster }) {
  const id = poster < 0 ? layout : posterLayouts[poster]
  const width = [1, 4, 11, 31].includes(id) ? 0.36 : [2, 7, 13, 21, 27, 30].includes(id) ? 0.52 : 0.8
  return { id, width, weight: [2, 5, 21, 24, 27, 30].includes(id) ? 900 : 700 }
}

// Use a running edge, rather than an even word grid, for mixed CJK and Latin.
// Curved compositions reserve arc length in proportion to each word's width.
export function place(type, id, size) {
  const words = type.words
  const count = words.length
  const cells = words.map((word, i) => {
    const t = (i + 0.5) / count
    const side = i % 2 ? 1 : -1
    let scale = 1
    switch (id) {
      case 2: scale = i === Math.floor(count / 2) ? 1.55 : 0.76; break
      case 11: scale = 0.72 + t * 0.72; break
      case 13: scale = 0.7 + t * 0.7; break
      case 24: scale = i ? 0.9 : 1.85; break
      case 26: scale = 0.78 + variation(i, 12) * 0.52; break
      case 27: scale = side > 0 ? 1.4 : 1; break
      case 29: scale = i && i < count - 1 ? 0.7 : 1.35; break
      case 30: scale = i ? 0.83 : 1.6; break
      case 34: scale = side > 0 ? 0.86 : 1.15; break
      case 36: scale = i && i < count - 1 ? 1 : 1.4; break
      case 37: scale = 1.38 - Math.abs(0.5 - t); break
    }
    const gap = size * ([7, 14, 25, 26, 34].includes(id) ? 0.36 : /[a-z0-9]/i.test(word.text) ? 0.22 : 0.09)
    return { word, scale, side, width: word.width * scale + gap, angle: 0, outline: false }
  })
  const vertical = [4, 8, 11, 28, 35].includes(id)
  const radial = [15, 18].includes(id) && count > 2
  const span = cells.reduce((sum, cell) => sum + cell.width, 0)
  const columns = id === 7 ? Math.ceil(Math.sqrt(count)) : id === 31 ? 2 : 1
  const widest = cells.reduce((max, c) => Math.max(max, c.width), 0)
  const rows = []
  for (const c of cells) rows[c.word.row] = (rows[c.word.row] || 0) + c.width
  const cursors = rows.map(w => -w / 2)
  let arc = 0, top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity
  const lines = []
  for (const [i, c] of cells.entries()) {
    const { row } = c.word
    const { width, side, scale } = c
    const u = (arc + width / 2) / span - 0.5
    const a = u * 2 * Math.PI
    arc += width
    let x = cursors[row] + width / 2
    let y = (row - (rows.length - 1) / 2) * size * 1.52
    cursors[row] += width
    if (vertical) {
      x = 0
      y = (i - count / 2) * size * 1.44
    } else if (columns > 1) {
      x = (i % columns - (columns - 1) / 2) * (widest + size * 0.4)
      y = Math.floor(i / columns) * size * 1.32
    } else if (radial) {
      const radius = Math.max(size * 1.5, span / 4.6, widest * 0.68) * (id === 15 ? 1.15 + u * 0.58 : 1)
      x = Math.sin(a) * radius
      y = -Math.cos(a) * radius
      c.angle = id === 15 ? a * 0.72 : a
    }
    switch (id) {
      case 0: y += size * Math.sin(3 * u) * 0.15; break
      case 1: y *= 0.76; x += (row % 2 - 0.5) * size * 0.6; break
      case 2: y -= (scale - 1) * size * 0.38; break
      case 3: y += u * size * Math.min(5, count * 0.62); break
      case 5: y -= x * 0.32; c.angle = -0.31; break
      case 8: x += side * size * 0.65; c.angle = side * 0.14; break
      case 9: y += size * (Math.abs(u) < 0.14 ? -0.8 : 0.22); break
      case 10: x *= 1.1; y *= 1.13; break
      case 12: y += size * 8 * u * u; c.angle = u * 1.5; break
      case 13: y += size * 3.6 * Math.abs(u); break
      case 14: y += size * Math.sin(a * 1.25) * 0.68; c.angle = Math.cos(a * 1.25) * 0.32; break
      case 16: y -= size * 0.23; break
      case 17: y += size * Math.abs(u) * 0.6; break
      case 19: y += Math.max(0, x) * 0.58; c.angle = x > 0 ? 0.5 : 0; break
      case 20: c.angle = -0.16; y -= x * 0.16; break
      case 21: y -= size * 0.08; break
      case 22: y += x * 0.06; c.angle = 0.06; break
      case 23: x += (rows[row] - rows[0]) / 2; y += side * 0.03 * size; break
      case 25: y += side * size * 0.37; break
      case 26: y += size * (variation(i, 9) - 0.5) * 1.3; c.angle = variation(i, 3) * 0.6 - 0.3; break
      case 27: c.angle = side * 0.08; break
      case 28: x -= i * 0.56 * size; y *= 0.85; break
      case 30: y += (scale - 1) * size * 0.42; break
      case 31: y += side * size * 0.28; break
      case 32: y += Math.sin(a) * size * 0.38; c.angle = Math.cos(a) * 0.19; break
      case 33: c.angle = u; y += u * u * size * 4; break
      case 34: c.angle = side * 0.18; y += side * size * 0.13; break
      case 35: x += i * size * 0.36; c.angle = -0.13; break
      case 36: c.angle = i === 0 ? -0.22 : i === count - 1 ? 0.22 : 0; break
      case 37: y += side * size * (1.1 - 2 * Math.abs(u)); break
    }
    c.outline = (i === 1 && count >= 3) || (id === 16 && side > 0)
    c.x = x
    c.y = y
    const sin = Math.abs(Math.sin(c.angle))
    c.dx = (width + size * scale * sin) / 2
    c.dy = (size * scale * 1.18 + width * sin) / 2
    const line = radial ? 0 : vertical ? i : columns > 1 ? Math.floor(i / columns) : row
    lines[line] ??= []
    lines[line].push(c)
  }
  // Local offsets and tilt can put two different rows into the same space.
  // Keep the designed anchor of each row, then reserve the rotated ink boxes.
  for (const line of lines) {
    if (!line) continue
    let edge = -Infinity, yMin = Infinity
    const last = line.at(-1)
    const end = last.x
    for (const c of line) {
      if (!radial) c.x = Math.max(c.x, edge + c.dx)
      edge = c.x + c.dx
      yMin = Math.min(yMin, c.y - c.dy)
    }
    const gap = id === 17 ? size * 0.48 : size * 0.045
    const down = Math.max(0, bottom + gap - yMin)
    const center = (last.x - end) / 2
    for (const c of line) {
      c.x -= center
      c.y += down
      top = Math.min(top, c.y - c.dy)
      bottom = Math.max(bottom, c.y + c.dy)
      left = Math.min(left, c.x - c.dx)
      right = Math.max(right, c.x + c.dx)
    }
  }
  for (const c of cells) {
    c.x -= (right + left) / 2
    c.y -= (bottom + top) / 2
  }
  return { cells, width: right - left, height: bottom - top, byWord: new Map(cells.map(c => [c.word,c])) }
}

const clean = text => text.replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '').toLowerCase()
export function carryWord(before, after, match, visible = () => true) {
  const last = before.at(-1)
  if (!last) return
  const targets = match === 'end' ? [after.at(-1)] : match === 'start' ? [after[0]] : [after.at(-1), after[0]]
  const same = targets.find(next => next && clean(last.text) && clean(last.text) === clean(next.text))
  if (match !== 'any') return same && { from: last, to: same }
  if (same && visible(last)) return { from: last, to: same }
  const words = new Map(after.map(word => [clean(word.text), word]))
  let fallback
  for (let i = before.length - 1; i >= 0; i--) {
    const from = before[i]
    const key = clean(from.text)
    const to = key && words.get(key)
    if (to && visible(from)) return { from, to }
    if (to) fallback ??= { from, to }
  }
  return fallback
}
