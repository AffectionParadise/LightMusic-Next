import type { CSSProperties } from 'react'

// A fractional device-pixel diameter makes Chromium round the two moving
// edges independently (17/18px at 125%). Keep paint and hit testing in sync.
export function thumbDiameter() {
  const size = location.hash === '#island-card' ? 9 : location.hash === '#mini' ? 12 : 14
  return Math.round(size * devicePixelRatio) / devicePixelRatio
}
export function rangeStyle(fraction: number, origin = 0): CSSProperties {
  return { '--knob': thumbDiameter() + 'px', '--value': fraction, '--origin': origin } as CSSProperties
}
