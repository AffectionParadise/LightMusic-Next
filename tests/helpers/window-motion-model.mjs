// 仅验收实例接收强制渲染倍率。物理显示器和系统标题栏继续使用本机 DPI。
export const scaleSteps = [100, 125, 150, 175, 200]

export function stressPlan(args, target) {
  const flags = args.filter(a => a.startsWith('--stress='))
  if (!flags.length) return [{ rounds: 0 }]
  const rounds = Number(flags[0].slice(9))
  if (target !== 'local' || flags.length !== 1 || !Number.isInteger(rounds) || rounds < 2 || rounds > 20)
    throw Error('模拟压力测试仅接受 --target=local 与 2 至 20 轮的 --stress=次数')
  return scaleSteps.map(percent => ({ percent, rounds }))
}

export function scaleArgs(audit) {
  if (!audit) return []
  const { percent } = JSON.parse(audit)
  if (percent === undefined) return []
  if (!scaleSteps.includes(percent)) throw Error('不支持的模拟缩放比例')
  return ['--force-device-scale-factor=' + percent / 100]
}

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
export function testSize(route, size, minimum, percent) {
  return size.map((current, axis) => {
    const room = Math.min(...route.map(({ work, dpi }) => {
      const extent = axis ? work.bottom - work.top : work.right - work.left
      return Math.floor(extent / (percent ? percent / 100 : dpi / 96)) - 32
    }))
    if (room < minimum[axis]) throw Error('屏幕工作区放不下窗口最小尺寸和测试边距')
    return Math.min(current, room)
  })
}

export function pathBetween(from, to, steps) {
  return Array.from({ length: steps }, (_, i) =>
    from.map((value, k) => Math.round(value + (to[k] - value) * (i + 1) / steps)))
}

// 每次穿过中心后反向。小浮层和全屏壁纸同样要发生位移，不能重复采集静止画面。
export function stressPath(begin, target, work, [width, height], rounds) {
  const span = (free, max) => Math.max(20, Math.min(max, Math.floor(free * 0.4)))
  const dx = span(work.right - work.left - width, 300)
  const dy = span(work.bottom - work.top - height, 180)
  const points = []
  for (let i = 0; i < rounds * 2; i++) {
    const next = [target[0] + (i % 2 ? dx : -dx), target[1] + (i % 4 < 2 ? dy : -dy)]
    points.push(...pathBetween(points.at(-1) ?? begin, next, 6))
  }
  return [...points, ...pathBetween(points.at(-1), target, 6)]
}

export function reversals(values) {
  let count = 0, direction = 0
  for (let i = 1; i < values.length; i++) {
    const next = Math.sign(values[i] - values[i - 1])
    if (!next) continue
    if (direction && next !== direction) count++
    direction = next
  }
  return count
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

// 在四条边和四角找突变的单像素。两侧都必须是同一测试底色，排除抗锯齿、阴影和外露的桌面。
export function rimSpeck(pixels, stride, width, height, depth) {
  const fill = k => Math.abs(pixels[k] - 27) <= 3 && Math.abs(pixels[k + 1] - 58) <= 3 &&
    Math.abs(pixels[k + 2] - 75) <= 3
  const radius = Math.ceil(26 * depth / 4)
  for (const [side, [start, step, length, inset]] of sides(stride, width, height).entries()) {
    const limit = Math.min(radius, Math.floor((side < 2 ? height : width) / 2))
    for (let offset = 0; offset < limit; offset++) {
      for (let i = 1; i < length - 1; i++) {
        if (offset >= 3 && i >= radius && i < length - radius) {
          i = length - radius - 1
          continue
        }
        const k = 4 * (start + i * step + offset * inset)
        if (pixels[k] > 3 && pixels[k] < 242) continue
        const white = pixels[k] >= 242 && pixels[k + 1] >= 242 && pixels[k + 2] >= 242
        const black = pixels[k] <= 3 && pixels[k + 1] <= 3 && pixels[k + 2] <= 3
        if ((white || black) && fill(k - 4 * step) && fill(k + 4 * step))
          return '上下左右'[side] + '边' + (white ? '白点' : '黑点') + ' ' + [i, offset]
      }
    }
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

export function checkEvidence(item, route, manual, { percent, rounds } = {}) {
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
    if (rounds) {
      if (item.percent !== percent || item.rounds !== rounds ||
          !(Math.abs(visit.pixelRatio / visit.zoom - percent / 100) < 0.01))
        reasons.push('模拟倍率或轮数不符')
      if (!(visit.moveReversals >= rounds * 2 - 1 && visit.moveFrames >= rounds * 2))
        reasons.push('快速移窗往返不足')
      if (item.caps.resize && !(visit.resizeReversals >= rounds * 2 - 1 && visit.resizeFrames >= rounds * 2))
        reasons.push('反向缩放次数不足')
      if (item.caps.maximize && (visit.cycles?.length !== rounds ||
          !visit.cycles.every(c => c.maxFrames > 0 && c.restoreFrames > 0)))
        reasons.push('最大化还原轮次不足')
      if (item.name === 'player transparent' && item.caps.maximize && visit.cycles) {
        const { left, top, right, bottom } = screen.work
        const area = [left, top, right - left, bottom - top]
        if (!visit.cycles.every(c => area.every((edge, i) => c.maxBounds?.[i] === edge)))
          reasons.push('透明窗口最大化未贴合物理工作区')
      }
    }
    if (item.caps.resize && !(visit.resizeFrames >= 4 && visit.sizes >= 3 && visit.reversed))
      reasons.push('连续缩放或反向尺寸证据不足')
    if (item.caps.maximize && (!visit.maximized || !visit.restored ||
        !visit.maxFrames || !visit.restoreFrames)) reasons.push('最大化或还原未完成')
  }
  if (item.defects.length) reasons.push('检测到异常帧')
  return [...new Set(reasons)]
}
