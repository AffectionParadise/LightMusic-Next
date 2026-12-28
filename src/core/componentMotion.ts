import { wordProgress, type Line } from './lyrics'

const clamp = (x: number, max: number) => Math.max(0, Math.min(max, x))

// 沿用 DesktopLyricLine.offset，跟随演唱位置并提前 120 毫秒。跳转立即定位，减少动效时翻页保留 20% 重叠。
export function lyricOffset(
  left: number,
  width: number,
  visible: number,
  ratio: number,
  ahead: number,
  dt: number,
  reduced: boolean
) {
  const max = width - visible
  if (max <= 0 || visible <= 0) return 0
  const x = width * ratio
  if (reduced) {
    const page = Math.max(1, visible * 0.8)
    return clamp(Math.floor(x / page) * page, max)
  }
  const target = clamp(
    Math.max(x - visible * 0.61, Math.min(width * ahead - visible * 0.57, x - visible * 0.35)),
    max
  )
  if (!Number.isFinite(dt) || dt < 0 || dt > 0.32) return target
  const step = Math.min(visible * 1.6 * dt, Math.max(0, target - left) * (1 - Math.exp(-dt * 16)))
  return Math.min(max, Math.max(x - visible * 0.75, left + step))
}

// 逐字时间不均，按字形实测宽度确定滚动锚点。
export function linePosition(line: Line, end: number, time: number, edges: number[]) {
  if (!line.words.length || edges.length !== line.words.length + 1)
    return clamp((time - line.time) / Math.max(0.01, end - line.time), 1)
  let lo = 0,
    hi = line.words.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (line.words[mid].startTime <= time) lo = mid + 1
    else hi = mid
  }
  if (!lo) return 0
  return edges[lo - 1] + (edges[lo] - edges[lo - 1]) * wordProgress(line.words, lo - 1, time)
}

export type ScrollState = { position: number; destination: number; velocity: number }
export function scrollByStep(
  state: ScrollState | undefined,
  current: number,
  delta: number,
  max: number
): ScrollState {
  const base =
    state && (state.destination - current) * delta > 0
      ? state
      : { position: current, destination: current, velocity: 0 }
  return { ...base, destination: clamp(base.destination + delta, max) }
}

// 沿用 ScrollMotion.tick 的临界阻尼精确解，时间单位为秒。
export function advanceScroll(state: ScrollState, dt: number, max: number): ScrollState {
  const destination = clamp(state.destination, max)
  const distance = state.position - destination,
    slope = state.velocity + 34 * distance
  const decay = Math.exp(-34 * dt)
  const position = clamp(destination + (distance + slope * dt) * decay, max)
  if (Math.abs(position - destination) < 0.05 || (position - destination) * distance <= 0)
    return { position: destination, destination, velocity: 0 }
  return { position, destination, velocity: (state.velocity - 34 * slope * dt) * decay }
}

export function snapValue(value: number, min: number, max: number, step: number) {
  const raw = min + Math.round((value - min) / step) * step
  return Math.max(min, Math.min(max, Number(raw.toFixed(8))))
}
