// 状态只属于这次实测。连续点击只接收最后一次的位置，不能在恢复后重放旧坐标。
export function createPreviewSession() {
  let locked = false
  let suspended = false
  let phase = 'baseline'
  let current
  return {
    event(name) {
      if (name === 'lock-screen') {
        if (!suspended && !locked) phase = 'unlock'
        locked = true
      } else if (name === 'suspend') {
        suspended = true
        phase = 'wake'
      } else if (name === 'unlock-screen' && locked) locked = false
      else if (name === 'resume' && suspended) suspended = false
      else if (name === 'scale') phase = 'baseline'
      else if (name !== 'restore') return
      current = undefined
    },
    click() {
      if (locked || suspended) return null
      current = { phase }
      return current
    },
    valid(ticket) {
      return !!ticket && ticket === current
    }
  }
}

// 唤醒或切换缩放时，资源管理器可能在读帧过程中替换窗口或移动任务栏。
// 设备上下文只属于当前帧；跨边界的结果不能参与下一次点击的统计。
export function measurePreview(click, locate, openProbe) {
  const region = locate(click)
  if (!region) return
  const { x, y, width, height, scale } = region
  const probe = openProbe()
  try {
    const frame = probe.read([x, y, width, height])
    const after = locate(click)
    if (!after || Object.keys(region).some((key) => region[key] !== after[key])) return
    return previewColors(frame, width, height, scale)
  } finally {
    probe.close()
  }
}

// Windows 11 默认任务栏中，三个图标的中心间距约为 28 DIP。用字形定位，
// 使偏心点击和按钮底色本身的异常都不会把参考点挪进相邻的间隙。
export function previewColors({ pixels, stride }, width, height, scale) {
  const y = Math.floor(height / 2)
  function gray(x, dy) {
    const i = 4 * ((y + Math.round(dy * scale)) * stride + x)
    return Math.round((pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) / 4)
  }
  function band(x) {
    const values = []
    for (let i = -2; i <= 2; i++)
      for (let j = -1; j <= 1; j++) values.push(gray(Math.round(x + i * scale), -10 + j))
    return values.sort((a, b) => a - b)[7]
  }
  const ink = []
  for (let x = 0; x < width; x++) {
    const top = gray(x, -10)
    let count = 0
    for (let dy = -6; dy <= 6; dy++) if (Math.abs(gray(x, dy) - top) >= 40) count++
    if (count >= 2) ink.push(x)
  }
  if (!ink.length) return null
  const center = (ink[0] + ink.at(-1)) / 2
  if (Math.abs(center - width / 2) > 14 * scale) return null
  const keys = [-28, 0, 28].map((offset) => center + offset * scale)
  if (keys.some((key) => !ink.some((x) => Math.abs(x - key) < 7 * scale))) return null
  const left = band(4 * scale)
  const right = band(width - 1 - 4 * scale)
  const tiles = keys.map(band)
  // 底板随窗口后方内容和强调色变化。保留绝对值以及三键相对同帧底板的差值。
  return { left, tiles, right, delta: tiles.map((value) => value - (left + right) / 2) }
}
