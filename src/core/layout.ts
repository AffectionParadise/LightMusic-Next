export type Rect = { x: number; y: number; width: number; height: number }
export const defaultMainSize = { width: 1190, height: 770 } as const
// 保持 Java 偏好索引稳定，数值单位为 Electron 设备独立像素。
export const windowPresets = ['1040', '1200', '1360', '1520', '1680', '1920', 'auto']
export function mainBounds(preset: string, area: Rect, current?: Rect) {
  const fixed = windowPresets.includes(preset) && preset !== 'auto' ? Number(preset) : 0
  const auto = preset === 'auto'
  const width = Math.min(
    Math.max(690, area.width - 24),
    auto ? Math.min(1920, Math.round(area.width * 0.88)) : fixed || defaultMainSize.width
  )
  const height = Math.min(
    Math.max(490, area.height - 24),
    auto ? Math.min(1200, Math.round(area.height * 0.9)) : fixed ? (fixed * 5) / 8 : defaultMainSize.height
  )
  const center = current ?? area
  const box = {
    width,
    height,
    x: Math.round(center.x + (center.width - width) / 2),
    y: Math.round(center.y + (center.height - height) / 2)
  }
  return fitWindow(box, area, [area], 690, 490)!
}
export function fitWindow(
  saved: Rect | undefined,
  primary: Rect,
  screens: Rect[],
  minWidth: number,
  minHeight: number,
  fixed = false
) {
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger)) return
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi))
  const overlap = (a: Rect) =>
    Math.max(0, Math.min(a.x + a.width, saved.x + saved.width) - Math.max(a.x, saved.x)) *
    Math.max(0, Math.min(a.y + a.height, saved.y + saved.height) - Math.max(a.y, saved.y))
  const best = screens.reduce((a, b) => (overlap(b) > overlap(a) ? b : a), primary)
  const width = clamp(saved.width, Math.min(minWidth, best.width), best.width)
  const height = fixed ? minHeight : clamp(saved.height, Math.min(minHeight, best.height), best.height)
  return {
    width,
    height,
    x: clamp(saved.x, best.x, best.x + best.width - width),
    y: clamp(saved.y, best.y, best.y + best.height - height)
  }
}
