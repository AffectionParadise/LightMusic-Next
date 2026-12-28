// Win32 的 RECT 与 MONITORINFO 使用物理像素。不要将显示器原点换算为 DIP，特别是负原点和混合缩放时。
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
  // 允许一物理像素舍入误差。最大化窗口的不可见缩放边框可能越出屏幕，不应误判为游戏。
  return excess <= 1 || (!maximized && !caption && spansDisplays())
}
