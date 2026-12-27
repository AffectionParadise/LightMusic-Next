// LightMusic implementation based on public feature descriptions. The original
// Folia-only clients are neither imported nor evaluated. See MARKET-NOTICE.md.
import { choice, compose, focus, label } from './kinetic.mjs'

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const smooth = t => t * t * (3 - 2 * t)
const number = (key, zh, en, defaultValue, min = 0, max = 100, step = 1) =>
  ({ key, type: 'number', label: label(zh, en), min, max, step, defaultValue })
const toggle = (key, zh, en, defaultValue) => ({ key, type: 'boolean', label: label(zh, en), defaultValue })

// A layout describes line alignment, measure, slant, leading and lateral rhythm.
// Each family has a spacious and a tightly set version.
const families = [
  ['中轴', 'Axis', 'center', 0, 0],
  ['书页', 'Page', 'flush', 0, 0],
  ['错落', 'Stairs', 'offset', 0, 0],
  ['斜桥', 'Incline', 'center', -0.09, 0],
  ['潮汐', 'Tide', 'flush', 0.06, 0.42],
  ['钟摆', 'Pendulum', 'offset', -0.06, 0.32],
  ['阶梯', 'Steps', 'flush', -0.04, 0.85],
  ['航线', 'Flight', 'center', 0.1, 0.33],
  ['窄栏', 'Column', 'flush', 0, 0.16],
  ['画报', 'Editorial', 'offset', 0.04, 0],
  ['切片', 'Slice', 'center', -0.13, 0.65],
  ['回廊', 'Arcade', 'flush', -0.08, 0.2],
  ['双岸', 'Banks', 'offset', 0.11, 0.15],
  ['电台', 'Radio', 'center', 0.04, 0.5],
  ['风帆', 'Sail', 'flush', 0.1, 0],
  ['唱片', 'Record', 'offset', -0.12, 0],
  ['镜像', 'Mirror', 'center', 0, 0.74],
  ['剪贴', 'Collage', 'flush', -0.12, 0.5],
  ['分屏', 'Split', 'offset', 0, 0.68]
]
export const layouts = families.flatMap(([zh, en, align, tilt, swing], i) =>
  [false, true].map(dense => ({
    zh: zh + (dense ? ' · 紧凑' : ''), en: en + (dense ? ' · Tight' : ''),
    align, tilt, swing, leading: dense ? 1.04 : 1.36, weight: dense ? 900 : 700,
    measure: (dense ? 0.58 : 0.73) - (i % 5) * 0.035
  })))
const posters = [
  ['轨道', 'Orbits'], ['涟漪', 'Ripples'], ['星环', 'Halo'], ['年轮', 'Growth rings'], ['日蚀', 'Eclipse'],
  ['音柱', 'Meters'], ['栅格', 'Grid'], ['琴键', 'Piano'], ['脉冲', 'Pulse'], ['雨帘', 'Rain'],
  ['套印', 'Overprint'], ['画框', 'Frame'], ['磁带', 'Tape'], ['棱镜', 'Prism'], ['纸片', 'Paper']
]
const entries = [
  ['升起', 'Rise'], ['落下', 'Fall'], ['向右', 'Right'], ['向左', 'Left'],
  ['右上', 'North east'], ['左上', 'North west'], ['右下', 'South east'], ['左下', 'South west'],
  ['拉近', 'Grow'], ['拉远', 'Shrink'], ['掀开', 'Unfold'], ['舒展', 'Stretch'],
  ['顺旋', 'Clockwise'], ['逆旋', 'Counterclockwise'], ['右倾', 'Lean right'], ['左倾', 'Lean left'],
  ['从左擦入', 'Wipe right'], ['从右擦入', 'Wipe left'], ['上揭', 'Reveal up'], ['下揭', 'Reveal down'],
  ['聚焦', 'Focus'], ['淡入', 'Fade']
]
const options = list => list.map((entry, i) => [String(i), entry.zh ?? entry[0], entry.en ?? entry[1]])
const auto = ['auto', '自动搭配', 'Automatic']
function controls(custom) {
  const shared = [
    choice('camera', '运镜', 'Camera', [['continuous', '一镜到底', 'Continuous'], ['follow', '跟随唱词', 'Follow words']]),
    number('trail', '前句留影不透明度', 'Afterimage opacity', 25),
    number('duration', '留影时间（秒）', 'Afterimage duration (s)', 1, 0, 4, 0.1),
    choice('exit', '留影退场', 'Exit', [['fade','渐隐','Fade'], ['blur','模糊渐隐','Blur'], ['shrink','缩小渐隐','Shrink'], ['cut','直接消失','Cut']]),
    number('inherit', '跟随时继承共词概率', 'Shared word chance', 30),
    choice('transition', '跟随时换句', 'Line change', [['fade','淡入淡出','Fade'], ['cut','直接切换','Cut'], ['rise','上推','Slide up'], ['push','推近','Push in']]),
    number('variety', '构图变化', 'Layout variation', 75),
    number('smoothing', '镜头平滑度', 'Camera smoothing', 64),
    number('travel', '移动强度', 'Camera travel', 58),
    number('zoom', '画布大小', 'Canvas scale', 100, 60, 140),
    number('beat', '鼓点力度', 'Beat response', 40),
    number('ambient', '环境光', 'Ambient light', 30),
    toggle('translation', '显示译文', 'Translation', true),
    number('glow', '唱词发光', 'Word glow', 35),
    toggle('accent', '使用主题强调色', 'Use theme accent', true)
  ]
  if (!custom) return shared
  return [
    ...shared,
    choice('layout', '文字构图', 'Composition', [auto, ...options(layouts)]),
    choice('poster', '动效海报', 'Motion poster', [auto, ['none', '关闭', 'Off'], ...options(posters)]),
    choice('entrance', '文字进场', 'Entrance', [auto, ...options(entries)]),
    number('offset', '歌词垂直位置', 'Vertical position', 45, 25, 65),
    number('safe', '底部留白', 'Bottom margin', 12, 0, 30),
    number('translationSize', '译文字号', 'Translation size', 100, 50, 150),
    toggle('reset', '句末回正', 'Recenter at line end', false),
    toggle('customColor', '自定义配色', 'Custom colors', false),
    { key: 'ink', type: 'color', label: label('歌词颜色', 'Lyric color'), defaultValue: '#f5f6fb' },
    { key: 'tint', type: 'color', label: label('译文颜色', 'Translation color'), defaultValue: '#ccd7ec' }
  ]
}
export function motionStage(folium, id) {
  const custom = id === 'custom'
  return {
    id, label: custom ? label('流动字幕 · 完全自定义', 'Lyrics Motion · Custom') : label('流动字幕 · 简单配置版', 'Lyrics Motion · Presets'),
    settings: controls(custom),
    mount: (host, ctx) => mount(host, ctx, folium, id)
  }
}

// Stable per lyric line. Seeking back to a line restores its exact design.
function variation(index, salt) {
  const n = Math.sin((index + 1) * 29.71 + salt * 73.37) * 8573.314
  return n - Math.floor(n)
}
function pick(value, list, seed, salt) {
  if (value === 'none') return -1
  return value != null && value !== 'auto' ? Number(value) : Math.floor(variation(seed, salt) * list.length)
}
function poster(pen, id, r, angle, pulse) {
  if (id < 0) return
  pen.save()
  const variant = id % 5
  pen.rotate(angle + variant * 0.25)
  pen.lineWidth = r * 0.008
  if (id < 5) {
    for (let i = 0; i < 6 + variant * 2; i++) {
      pen.beginPath()
      const radius = r * (0.21 + i * 0.06 + pulse * 0.08)
      pen.ellipse(0, 0, radius, radius * (0.46 + variant * 0.13), i * angle, i * 0.13, 4.5 + variant * 0.4)
      pen.stroke()
    }
  } else if (id < 10) {
    for (let i = -16; i <= 16; i++) {
      const bar = r * (0.43 + 0.35 * Math.sin(i * (variant + 1) * 0.23 + angle * 4) + pulse * 0.15)
      pen.fillRect(i * r / 15, -bar, r * (0.013 + 0.009 * variant), bar * 2)
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const size = r * (1 - i * 0.065 + pulse * 0.06)
      pen.rotate((variant - 2) * 0.09 + angle * 0.08)
      pen.strokeRect(-size, -size * 0.68, size * 2, size * 1.36)
    }
  }
  pen.restore()
}
function entrance(pen, id, t, width, size) {
  const left = 1 - t
  if (id < 8) {
    const [x, y] = [[0,1],[0,-1],[-1,0],[1,0],[-1,1],[1,1],[-1,-1],[1,-1]][id]
    pen.translate(size * left * x, size * left * y)
  } else if (id < 12) {
    const scale = [1 - left * 0.65, 1 + left * 0.45, 0.05 + t * 0.95, 0.05 + t * 0.95][id - 8]
    pen.scale(id === 10 ? 1 : scale, id === 11 ? 1 : scale)
  } else if (id < 14) pen.rotate(left * (id === 12 ? -0.41 : 0.41))
  else if (id < 16) pen.transform(1, 0, left * (id === 14 ? -0.6 : 0.6), 1, 0, 0)
  else if (id < 20) {
    pen.beginPath()
    if (id < 18) pen.rect(id === 16 ? 0 : width * left, -size, width * t, size * 2)
    else pen.rect(0, id === 18 ? size * (1 - 2 * t) : -size, width, size * 2 * t)
    pen.clip()
  } else if (id === 20) pen.filter = 'blur(' + left * 7 + 'px)'
  pen.globalAlpha *= t
}

// Carry the last matching word into the next caption. The old word and its
// successor share one draw call during the move so their outlines never double.
function sharedWord(before, after) {
  const last = before?.type.words.at(-1)
  if (!last) return
  const current = after.type.words
  return [current.at(-1), current[0]].find(word => word.text === last.text)
}
function mount(host, ctx, folium, id) {
  const canvas = document.createElement('canvas')
  canvas.dataset.motion = id
  canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none'
  const pen = canvas.getContext('2d')
  if (!pen) throw Error('Canvas 2D unavailable')
  host.append(canvas)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let width, height, scene, prior, config, theme, still
  function layout(index) {
    const line = ctx.lines[index]
    if (!line?.fullText || !width || !height) return
    const seed = Math.floor(index * config.variety / 100)
    const variant = layouts[pick(config.layout, layouts, seed, 1)]
    const size = Math.min(width * 0.094, height * 0.13) * ctx.getDisplay().lyricsFontScale * config.zoom / 100
    const font = folium.theme.resolveFontWeight(theme, variant.weight) + ' ' + size + 'px ' + folium.theme.resolveFontStack(theme)
    pen.font = font
    const type = compose(pen, line, folium.lyrics, theme, width * variant.measure, size, variant.align)
    if (!type) return
    const pitch = variant.leading * size
    const available = height * (0.88 - (config.safe ?? 12) / 100)
    const y = clamp((config.offset ?? 45) / 100 * height, height * 0.18, available - size / 2)
    const area = Math.max(1, Math.min(y - height * 0.04, available - y) * 2)
    const fit = Math.min(1, area / (pitch * (still ? type.rows.length : Math.min(3, type.rows.length))))
    const positions = new Map()
    for (const word of type.words) {
      const side = word.row % 2 ? 1 : -1
      const x = word.x + side * Math.min(size * variant.swing, width * 0.07)
      positions.set(word, { x, y: word.row * pitch + x * variant.tilt })
    }
    return { index, type, font, line, size, positions, fit, y, pitch, area, variant,
      poster: pick(config.poster, posters, seed, 2), enter: pick(config.entrance, entries, seed, 3) }
  }
  function camera(frame, time) {
    const { type, size, pitch, fit, area, positions } = frame
    const point = focus(type.words, time, !still, config.smoothing / 240)
    const start = positions.get(point.previous)
    const end = positions.get(point.current)
    const mid = (type.rows.length - 1) / 2
    const edge = Math.max(0, Math.min(mid, (Math.floor(area / (pitch * fit)) - 1) / 2))
    const anchor = still ? mid : clamp(point.row, edge, 2 * mid - edge)
    const center = start.x + (end.x - start.x) * point.t + point.width / 2
    const recentre = config.reset ? smooth(clamp((frame.line.endTime - time) / 0.35)) : 1
    const shift = still ? 0 : clamp(-center * config.travel / 260, -width * 0.055, width * 0.055) * recentre
    return { x: width / 2 + shift, y: frame.y - anchor * pitch * fit, point, size }
  }
  function paint() {
    pen.clearRect(0, 0, width, height)
    if (!scene) return
    const { line, size, fit, positions, area } = scene
    const time = ctx.lyricTime.get()
    const elapsed = Math.max(0, time - line.startTime)
    const span = Math.max(0.01, line.endTime - line.startTime)
    const progress = clamp(elapsed / span)
    const continuous = config.camera === 'continuous'
    const instant = still || line.renderHints?.lineTransitionMode === 'none' || (!continuous && config.transition === 'cut')
    const t = instant ? 1 : smooth(clamp(elapsed / Math.min(0.42, span * 0.5)))
    const cam = camera(scene, time)
    const beat = still ? 0 : ctx.audio.getPower() * config.beat / 100
    const ink = config.customColor ? config.ink : theme.primaryColor
    const active = config.accent ? theme.accentColor : ink
    const direction = scene.index % 2 ? 1 : -1
    const travel = direction * width * config.travel / 600
    pen.save()
    pen.translate(width * 0.5 - direction * width * 0.13, height * 0.48)
    pen.strokeStyle = pen.fillStyle = active
    pen.globalAlpha = config.ambient / 210
    poster(pen, scene.poster, Math.min(width, height) * 0.43, still ? 0 : progress * 0.6, beat)
    pen.restore()
    const previous = !instant && prior && elapsed < Math.max(0.42, config.duration) ? camera(prior, prior.line.endTime) : null
    const carry = previous && !continuous && variation(scene.index, 5) < config.inherit / 100 ? sharedWord(prior, scene) : null
    pen.save()
    pen.beginPath()
    pen.rect(0, scene.y - area / 2, width, area)
    pen.clip()
    if (previous) {
      const dt = continuous ? clamp(elapsed / Math.max(0.001, config.duration)) : t
      const opacity = continuous ? config.trail / 100 : 1
      if (dt < 1 && opacity && (!continuous || config.exit !== 'cut')) {
        pen.save()
        pen.globalAlpha = opacity * (1 - dt)
        pen.translate(previous.x - (continuous ? dt * travel : 0), previous.y - dt * prior.size)
        const shrink = continuous && config.exit === 'shrink' ? 1 - dt * 0.45 : 1
        pen.scale(prior.fit * shrink, prior.fit * shrink)
        if (continuous && config.exit === 'blur') pen.filter = 'blur(' + dt * 5 + 'px)'
        pen.font = prior.font
        pen.fillStyle = active
        for (const [word, pos] of prior.positions) {
          if (carry && word === prior.type.words.at(-1)) continue
          if (Math.abs(previous.y + pos.y * prior.fit - scene.y) <= area * 0.6) pen.fillText(word.text, pos.x, pos.y)
        }
        pen.restore()
      }
    }
    const x = cam.x + (continuous ? (1 - t) * travel : 0)
    const y = cam.y + (!continuous && config.transition === 'rise' ? (1 - t) * size : 0)
    const scale = fit * (!continuous && config.transition === 'push' ? 0.72 + t * 0.28 : 1)
    pen.font = scene.font
    for (const [word, pos] of positions) {
      let wx = x + pos.x * scale
      let wy = y + pos.y * scale
      if (Math.abs(wy - scene.y) > area / 2 + size * scale) continue
      const isCurrent = word === cam.point.current
      const sung = clamp((time - word.start) / Math.max(0.01, word.end - word.start))
      const inherited = carry === word && t < 1
      if (inherited) {
        const old = prior.positions.get(prior.type.words.at(-1))
        wx = wx * t + (previous.x + old.x * prior.fit) * (1 - t)
        wy = wy * t + (previous.y + old.y * prior.fit) * (1 - t)
      }
      pen.save()
      pen.translate(wx, wy)
      pen.scale(scale, scale)
      if (!inherited && t < 1) entrance(pen, scene.enter, t, word.width, size)
      pen.fillStyle = ink
      pen.globalAlpha *= isCurrent || sung ? 1 : 0.68
      pen.fillText(word.text, 0, 0)
      if (sung && config.accent) {
        if (sung < 1) {
          pen.beginPath()
          pen.rect(0, -size, sung * word.width, 2 * size)
          pen.clip()
        }
        pen.fillStyle = word.color
        if (isCurrent) {
          pen.shadowBlur = size * (0.003 + beat * 0.004) * config.glow
          pen.shadowColor = word.color
        }
        pen.fillText(word.text, 0, 0)
      }
      pen.restore()
    }
    pen.restore()
    if (config.translation && line.translation) {
      pen.save()
      pen.font = Math.min(height * 0.042, width * 0.05) * (config.translationSize ?? 100) / 100 + 'px ' + folium.theme.resolveFontStack(theme)
      pen.fillStyle = config.customColor ? config.tint : ink
      pen.textAlign = 'center'
      pen.fillText(line.translation, width / 2, height * (0.96 - (config.safe ?? 12) / 100), width * 0.86)
      pen.restore()
    }
  }
  function refresh() {
    width = host.clientWidth
    height = host.clientHeight
    const ratio = Math.min(devicePixelRatio, 2, 4096 / Math.max(1, width, height))
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio)
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio)
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen.textBaseline = 'middle'
    theme = ctx.getTheme()
    config = ctx.getSettings()
    still = ctx.staticMode || reduce.matches || theme.animationIntensity === 'calm'
    const index = ctx.staticLineIndex ?? ctx.getLineIndex()
    scene = ctx.getDisplay().showText ? layout(index) : null
    prior = scene && !still && index > 0 ? layout(index - 1) : null
    paint()
  }
  const resize = new ResizeObserver(refresh)
  resize.observe(host)
  const off = ctx.onChange(refresh)
  const tick = ctx.staticMode ? undefined : ctx.onLyricTime(paint)
  reduce.addEventListener('change', refresh)
  document.fonts.addEventListener('loadingdone', refresh)
  refresh()
  return () => {
    tick?.()
    off()
    resize.disconnect()
    reduce.removeEventListener('change', refresh)
    document.fonts.removeEventListener('loadingdone', refresh)
    canvas.remove()
  }
}
