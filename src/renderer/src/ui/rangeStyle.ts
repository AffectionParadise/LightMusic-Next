import type { CSSProperties } from 'react'

// 直径折合非整数设备像素时 Chromium 会分别取整两个移动边缘，
// 例如 125% 时在 17 和 18 像素间变化。绘制和命中检测须同步。
export function snapToDevicePixel(size: number) {
  return Math.round(size * devicePixelRatio) / devicePixelRatio
}
export function thumbDiameter() {
  const size = location.hash === '#island-card' ? 9 : location.hash === '#mini' ? 12 : 14
  return snapToDevicePixel(size)
}
export function rangeStyle(fraction: number, origin = 0): CSSProperties {
  return { '--knob': thumbDiameter() + 'px', '--value': fraction, '--origin': origin } as CSSProperties
}
