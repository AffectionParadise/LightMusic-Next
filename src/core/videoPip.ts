import type { Rect } from './layout'

export type PipDisplay = { id: number; workArea: Rect }
export type PipPlacement = { bounds: Rect; display: PipDisplay }

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const valid = (r?: Rect) => !!r && [r.x, r.y, r.width, r.height].every(Number.isSafeInteger) &&
  r.width > 0 && r.height > 0
const videoRatio = (aspect: number) => Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9

// 取整校正的最大逻辑偏差也限定原生最小尺寸可预留的空间。
export const pipRoundingLimit = 5

// 外框和客户区分别取整。尺寸允许保留 1 DIP 的舍入差，但两者的边缘都要留在工作区内。
export function correctPipFrame(area: Rect, target: Rect, frame: Rect, content: Rect, request = target) {
  function fit(axis: 'x' | 'y', size: 'width' | 'height') {
    const start = Math.min(frame[axis], content[axis])
    const end = Math.max(frame[axis] + frame[size], content[axis] + content[size])
    const extra = end - start - target[size]
    // 新屏可能仍上报旧屏的矩形。超过原生舍入范围时，交给下一轮重排。
    if (Math.abs(extra) > pipRoundingLimit || Math.abs(start - request[axis]) > pipRoundingLimit) return
    const before = area[axis] - start
    const after = end - area[axis] - area[size]
    // 优先平移。只剩 1 DIP 时两端可能轮流越界，已平移过的轴再收窄请求，避免来回跳动。
    const trim = Math.max(0, extra - 1, before + after,
      request[axis] === target[axis] ? 0 : Math.max(before, after))
    const shift = clamp(0, before, trim - after)
    return { shift, trim }
  }
  const x = fit('x', 'width'), y = fit('y', 'height')
  if (!x || !y || !(x.shift || y.shift || x.trim || y.trim)) return
  return { x: request.x + x.shift, y: request.y + y.shift,
    width: request.width - x.trim, height: request.height - y.trim }
}

// 屏幕区域与窗口边界均用 DIP，仅画布需要像素密度。影片极宽时也须保证控件可用。
export function pipLimits(area: Rect, aspect: number) {
  const minWidth = Math.min(320, area.width)
  const minHeight = Math.min(180, area.height)
  const requested = videoRatio(aspect)
  const ratio = requested <= minWidth / area.height || requested >= area.width / minHeight
    ? clamp(clamp(requested, 9 / 16, 21 / 9), minWidth / area.height, area.width / minHeight)
    : requested
  return { minWidth, minHeight, ratio }
}

function size(area: Rect, aspect: number, box: Pick<Rect, 'width' | 'height'>, locked: boolean, vertical = false) {
  const { minWidth, minHeight, ratio } = pipLimits(area, aspect)
  if (!locked) return {
    width: clamp(box.width, minWidth, area.width),
    height: clamp(box.height, minHeight, area.height)
  }
  const width = clamp(vertical ? box.height * ratio : box.width,
    Math.max(minWidth, minHeight * ratio), Math.min(area.width, area.height * ratio))
  return { width: Math.round(width), height: Math.round(width / ratio) }
}

function position(origin: number, span: number, value: number, snap: boolean) {
  const offset = clamp(value - origin, 0, span)
  if (snap && Math.min(offset, span - offset) <= 18) return origin + (offset <= span / 2 ? 0 : span)
  return origin + offset
}

// 松手时才吸附，跨屏幕共用边缘时不吸附。纵向缩放跟随拖动高度，兼容无原生比例锁定的平台。
export function settlePip(area: Rect, aspect: number, box: Rect, locked: boolean, snap: boolean, before?: Rect) {
  const vertical = !!before && Math.abs(box.height - before.height) * videoRatio(aspect) >
    Math.abs(box.width - before.width)
  const { width, height } = size(area, aspect, box, locked, vertical)
  const endX = box.x + box.width
  const endY = box.y + box.height
  const right = Math.abs(endX - (before ? before.x + before.width : area.x + area.width)) <= 2
  const bottom = Math.abs(endY - (before ? before.y + before.height : area.y + area.height)) <= 2
  return {
    x: position(area.x, area.width - width, right ? endX - width : box.x, snap),
    y: position(area.y, area.height - height, bottom ? endY - height : box.y, snap),
    width, height
  }
}

export function pipBounds(area: Rect, aspect: number, previous?: Rect) {
  if (previous && valid(previous)) return settlePip(area, aspect, previous, false, false)
  const pad = Math.min(24, Math.floor(Math.min(area.width, area.height) / 24))
  const { ratio } = pipLimits(area, aspect)
  const initial = Math.min(ratio < 1 ? 328 : 480, (area.height - 2 * pad) * ratio)
  const { width, height } = size(area, aspect, { width: initial, height: 0 }, true)
  return {
    x: area.x + Math.max(0, area.width - width - pad),
    y: area.y + Math.max(0, area.height - height - pad),
    width, height
  }
}

// 按可移动空间重映射，避免依赖全局原点。旋转、移动任务栏、缩放或拔屏后仍贴角。
export function restorePip(displays: PipDisplay[], fallback: PipDisplay, aspect: number, locked: boolean,
  saved?: PipPlacement): PipPlacement {
  if (!saved || !valid(saved.bounds) || !valid(saved.display?.workArea) || !Number.isSafeInteger(saved.display.id))
    return { bounds: pipBounds(fallback.workArea, aspect), display: fallback }
  const display = displays.find(d => d.id === saved.display.id && valid(d.workArea)) ?? fallback
  const area = display.workArea
  const old = saved.display.workArea
  const b = saved.bounds
  const { width, height } = size(area, aspect, b, locked)
  const project = (offset: number, span: number, next: number) => {
    if (span <= 0) return Math.round(next / 2)
    if (offset <= 1) return 0
    if (span - offset <= 1) return next
    return Math.round(offset / span * next)
  }
  return { display, bounds: {
    x: area.x + project(b.x - old.x, old.width - b.width, area.width - width),
    y: area.y + project(b.y - old.y, old.height - b.height, area.height - height),
    width, height
  } }
}
