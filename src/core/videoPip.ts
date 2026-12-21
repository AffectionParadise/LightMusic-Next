type Bounds = { x: number; y: number; width: number; height: number }
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

// Electron's work areas and window bounds are both in display-independent pixels.
// Keep a draggable title and usable transport even with portrait or panoramic media.
export function pipBounds(area: Bounds, aspect: number, previous?: Bounds) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? clamp(aspect, 9 / 16, 21 / 9) : 16 / 9
  const pad = Math.min(24, Math.floor(Math.min(area.width, area.height) / 24))
  const maxWidth = area.width - 2 * pad
  const maxHeight = area.height - 2 * pad
  const initialWidth = ratio < 1 ? 328 : 480
  const width = Math.round(clamp(previous?.width ?? Math.min(initialWidth, maxHeight * ratio), 320, maxWidth))
  const height = Math.round(clamp(previous?.height ?? width / ratio, 180, maxHeight))
  const right = area.x + area.width - width
  const bottom = area.y + area.height - height
  return {
    x: clamp(previous?.x ?? right - pad, area.x, right),
    y: clamp(previous?.y ?? bottom - pad, area.y, bottom),
    width, height
  }
}
