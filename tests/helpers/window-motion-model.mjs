// 同一窗口不同状态的静态取样仍全部执行，只有下列稳定状态额外进行移动和缩放。
export const scenes = {
  startup: '普通主窗口',
  compatibility: '兼容圆角主窗口',
  'player acrylic': '亚克力播放页',
  'player transparent': '透明播放页',
  'pip animated resize': '画中画',
  'mini opaque': '兼容迷你播放器',
  'mini alpha': '透明迷你播放器',
  'desktop lyrics': '桌面歌词',
  island: '音乐岛条带',
  'island card': '音乐岛卡片',
  'island menu': '音乐岛菜单',
  tray: '托盘面板',
  'OBS preview': 'OBS 预览',
  'official account': '官网登录子窗',
  'QQ confirmation': '收藏确认子窗',
  wallpaper: '独立壁纸'
}

// 锚定浮层和独立壁纸没有可拖动的标题栏，只检查系统重定位，不声称做过手势。
export function capabilities(name, native) {
  const fixed = ['island menu', 'tray', 'wallpaper', 'island card'].includes(name)
  return {
    drag: !fixed && native.movable,
    resize: !fixed && native.resizable,
    maximize: !fixed && native.maximizable
  }
}

export function itinerary(route) {
  return route.length > 1 ? [...route, route[0]] : route
}

// 取各屏工作区中能完整放下的逻辑尺寸。给静态检查的外沿和反向缩放留出空间。
export function testSize(route, size, minimum) {
  return size.map((current, axis) => {
    const room = Math.min(...route.map(({ work, dpi }) => {
      const extent = axis ? work.bottom - work.top : work.right - work.left
      return Math.floor(extent * 96 / dpi) - 32
    }))
    if (room < minimum[axis]) throw Error('屏幕工作区放不下窗口最小尺寸和测试边距')
    return Math.min(current, room)
  })
}

export function pathBetween(from, to, steps) {
  return Array.from({ length: steps }, (_, i) =>
    from.map((value, k) => Math.round(value + (to[k] - value) * (i + 1) / steps)))
}

function sides(stride, width, height) {
  return [[0, 1, width, stride], [(height - 1) * stride, 1, width, -stride],
    [0, stride, height, 1], [width - 1, stride, height, -1]]
}

// 音乐岛的短边可能不足 64 像素。保留中间至少一半，四条边均逐像素统计。
export function motionBands(pixels, stride, width, height) {
  return sides(stride, width, height).map(([start, step, length]) => {
    const margin = Math.min(32, Math.floor(length / 4))
    let white = 0, black = 0, backdrop = 0
    for (let i = margin; i < length - margin; i++) {
      const k = (start + i * step) * 4
      const light = (pixels[k] + 2 * pixels[k + 1] + pixels[k + 2]) / 4
      if (light > 242) white++
      if (light < 3) black++
      if (Math.abs(pixels[k] - 73) < 4 && Math.abs(pixels[k + 1] - 118) < 4 &&
          Math.abs(pixels[k + 2] - 39) < 4) backdrop++
    }
    return [white, black, backdrop].map(n => 100 * n / (length - 2 * margin))
  })
}

// 过渡中的黑白边与测试画面中心失色分别记录。
export function frameDefect(bands, middle) {
  if (middle.length && middle.every(value => value > 242)) return '白帧'
  if (middle.length && middle.every(value => value < 3)) return '黑帧'
  for (const [index, [white, black]] of bands.entries()) {
    if (white > 95 || black > 95)
      return ['上', '下', '左', '右'][index] + (white > 95 ? '白边' : '黑边')
  }
}

// 测试画面向内四个 CSS 像素有一圈蓝色定位线。窗口移动、最大化和连续缩放时，
// 先找出同一合成帧上的四条定位线，再确认采到的是实际外沿，而非标题栏或露出的桌面。
export function registration(pixels, stride, width, height, expected) {
  const marks = sides(stride, width, height).map(([start, step, length, inset]) => {
    const offsets = [0.3, 0.5, 0.7].map(position => {
      const base = start + step * Math.floor(length * position)
      for (let i = 0; i < Math.min(24, width / 2, height / 2); i++) {
        const k = 4 * (base + i * inset)
        if (pixels[k] > 140 && pixels[k + 1] > 65 && pixels[k + 2] < 55) return i
      }
      return -1
    })
    return offsets.sort((a, b) => a - b)[1]
  })
  // 系统最大化动画可能四边对称地各差一像素。还要核对定位线距物理边缘的实际深度。
  const low = Math.min(...marks), high = Math.max(...marks)
  return { marks, aligned: low > 0 && high - low <= 1 && low <= expected && high >= expected }
}

export function checkEvidence(item, route, manual) {
  const reasons = []
  const expected = itinerary(route)
  if (item.visits.length !== expected.length) reasons.push('未完成屏幕往返')
  for (const [i, screen] of expected.entries()) {
    const visit = item.visits[i]
    if (!visit) continue
    if (visit.display !== screen.name || visit.dpi !== screen.dpi || !visit.corners)
      reasons.push('目标屏幕、DPI 或静态边缘不符')
    if (i > 0 && !visit.notices.includes(screen.dpi)) reasons.push('缺少 DPI 切换通知')
    if (i > 0 && manual && item.caps.drag && !visit.dragged) reasons.push('缺少实际拖动证据')
    if (!(visit.moveFrames >= 2)) reasons.push('移窗采样不足')
    if (item.caps.resize && !(visit.resizeFrames >= 4 && visit.sizes >= 3 && visit.reversed))
      reasons.push('连续缩放或反向尺寸证据不足')
    if (item.caps.maximize && (!visit.maximized || !visit.restored ||
        !visit.maxFrames || !visit.restoreFrames)) reasons.push('最大化或还原未完成')
  }
  if (item.defects.length) reasons.push('检测到异常帧')
  return [...new Set(reasons)]
}
