export type Rect = { x: number; y: number; width: number; height: number }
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
