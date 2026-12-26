// Win32 RECT and MONITORINFO use physical pixels. Do not convert display
// origins to DIP, especially for negative origins and mixed scale factors.
export function coversOutput(
  rect: Buffer,
  info: Buffer,
  maximized: boolean,
  caption: boolean,
  spansDisplays: () => boolean
) {
  let excess = 0
  for (let i = 0; i < 16; i += 4) {
    const delta = (rect.readInt32LE(i) - info.readInt32LE(i + 4)) * (i < 8 ? -1 : 1)
    if (delta < -1) return false
    excess = Math.max(excess, delta)
  }
  // Accept a pixel of physical rounding. A maximized window's invisible
  // resize borders can overhang the monitor; do not treat that as a game.
  return excess <= 1 || (!maximized && !caption && spansDisplays())
}
