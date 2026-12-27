// LightMusic implementation of the documented Lyrics Motion controls.
// No Folia-only code or artwork is imported. See MARKET-NOTICE.md.
import { compose, focus, label } from './kinetic.mjs'
import { controls, options } from './motionSettings.mjs'
import { carryWord, clamp, composition, design, ease, place, variation } from './motionDesign.mjs'
import { enter, plate, posterMove, moveBlock } from './motionEffects.mjs'

export function motionStage(folium, id) {
  const custom = id === 'custom'
  return {
    id, label: custom ? label('流动字幕 · 完全自定义', 'Lyrics Motion · Custom') : label('流动字幕 · 简单配置版', 'Lyrics Motion · Presets'),
    settings: controls(custom),
    mount: (host, ctx) => mount(host, ctx, folium, id)
  }
}

const face = {
  narrow: '"Arial Narrow","Bahnschrift Condensed"', black: '"SimHei","Microsoft YaHei"',
  impact: 'Impact,"Arial Black"', serif: '"Noto Serif CJK SC","SimSun",serif', mono: 'Consolas,monospace'
}
const directions = { right: [1,0], down: [0,1], left: [-1,0], up: [0,-1] }

function mount(host, ctx, folium, id) {
  const canvas = document.createElement('canvas')
  canvas.dataset.motion = id
  canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none'
  const pen = canvas.getContext('2d')
  if (!pen) throw Error('Canvas 2D unavailable')
  host.append(canvas)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let width, height, scene, prior, config, theme, still, carry, stack
  let cx, cy, area, available, ink, accent, tint, continuous, follows
  function layout(index) {
    const original = ctx.lines[index]
    if (!original?.fullText || !width || !height) return
    const upper = s => s.replace(/[a-z]/g, c => c.toUpperCase())
    const line = config.upper ? { ...original, fullText: upper(original.fullText),
      words: original.words.map(w => ({ ...w, text: upper(w.text) })) } : original
    const chosen = design(config,index,line.fullText)
    const spec = composition(chosen)
    const zoom = Math.min(config.zoom, follows ? 140 : 100)
    const size = Math.min(width * 0.092, height * 0.13) * ctx.getDisplay().lyricsFontScale *
      (config.fontScale ?? 1) * zoom / 100
    const font = (config.face === 'serif' ? 'italic ' : '') +
      folium.theme.resolveFontWeight(theme,config.face === 'black' ? 900 : spec.weight) + ' ' + size + 'px ' +
      (face[config.face] ? face[config.face] + ',' : '') + stack
    pen.font = font
    const type = compose(pen,line,folium.lyrics,theme,available * spec.width,size,'center')
    if (!type) return
    const pos = place(type,spec.id,size)
    // Reserve space for framing, glyph overshoot and audio pulses, including
    // at the extremes of the camera path. Travel must never crop the last row.
    const frame = chosen.poster === 3 ? 1.14 : 1.04
    const w = (pos.width + size * 0.48) * frame
    const h = (pos.height + size * (spec.id === 17 ? 0.94 : 0.5)) * frame
    const fit = Math.min(chosen.poster === 2 ? 1.65 : 1, available / w, area / h, area / (size * 2.4))
    return { ...pos, ...chosen, id: spec.id, index, type, font, line, size, fit, w, h }
  }
  function camera(frame, time) {
    const fixed = still || config.camera === 'still'
    const point = focus(frame.type.words,time,!fixed,config.smoothing / 200)
    const a = frame.byWord.get(point.previous), b = frame.byWord.get(point.current)
    const strength = config.travel / 100 * (config.reset ? ease((frame.line.endTime - time) / 0.35) : 1)
    const drift = fixed ? 0 : config.camera === 'quiet' ? 0.04 : config.camera === 'pulse' ? 0 : 0.46
    const shift = (start,end,space,span) => {
      const target = (start + (end - start) * point.t) * frame.fit
      const bound = Math.max(0, (space - span * frame.fit) / 2)
      return clamp(-target * strength * drift,-bound,bound)
    }
    const dx = shift(a.x,b.x,available,frame.w)
    const dy = shift(a.y,b.y,area,frame.h)
    return { x: cx + dx, y: cy + dy, current: point.current }
  }
  function position(frame, cam, word) {
    const cell = frame.byWord.get(word)
    return { x: cam.x + cell.x * frame.fit, y: cam.y + cell.y * frame.fit, scale: cell.scale * frame.fit }
  }
  function paint() {
    pen.clearRect(0,0,width,height)
    if (!scene) return
    const { line, size, fit, cells } = scene
    const time = ctx.lyricTime.get()
    const elapsed = Math.max(0, time - line.startTime)
    const span = Math.max(0.01,line.endTime - line.startTime)
    const progress = clamp(elapsed / span)
    const instant = still || line.renderHints?.lineTransitionMode === 'none'
    const travelTime = Math.min((config.travelMs ?? 750) / 1000,span * 0.65)
    const hold = config.waitEnd && prior ? clamp(prior.line.endTime - line.startTime,0,span * 0.28) : 0
    const phase = instant ? 1 : clamp(elapsed / Math.min(0.42,span * 0.5))
    const move = instant ? 1 : ease((elapsed - hold) / travelTime)
    const t = !continuous && config.transition === 'cut' ? 1 : ease(phase)
    const cam = camera(scene,time)
    const power = instant ? 0 : clamp(ctx.audio.getPower() * (config.sensitivity ?? 100) / 100)
    const beat = config.beatMode === 'off' ? 0 : power * config.beat / 100
    const bounce = config.beatMode === 'shake' ? 0 : beat * (config.camera === 'pulse' ? 0.095 : 0.034)
    const shake = config.beatMode === 'bounce' ? 0 : beat
    const swing = continuous && prior ? Math.sin(move * Math.PI) : 0
    const axis = directions[config.direction] ?? Object.values(directions)[Math.floor(variation(scene.index,6) * 4)]
    const travel = config.travel / 100 * (continuous && prior ? 0.74 : 0)
    const shiftX = axis[0] * width * travel, shiftY = axis[1] * height * travel
    const roll = (config.roll ?? 6) * Math.PI / 180 * swing * (axis[0] || axis[1])
    const pullback = (config.pullback ?? 30) * 0.01 * swing
    const backdrop = config.panel && (line.isChorus || line.section === 'chorus' || scene.refrain)
    if (backdrop) {
      pen.fillStyle = accent
      pen.globalAlpha = 0.26
      pen.fillRect(0,0,width,height)
      pen.globalAlpha = 1
    }
    if (config.flash && config.ambient) {
      const light = pen.createRadialGradient(cx,cy,0,cx,cy,Math.max(width,height) * 0.53)
      light.addColorStop(0,accent)
      light.addColorStop(1,'transparent')
      pen.fillStyle = light
      pen.globalAlpha = config.ambient * (0.004 + 0.005 * beat)
      pen.fillRect(0,0,width,height)
      pen.globalAlpha = 1
    }
    pen.save()
    pen.beginPath()
    pen.rect(0,cy - area / 2,width,area)
    pen.clip()
    if (!instant && continuous && prior && config.trail && elapsed < config.duration) {
      const previous = camera(prior,prior.line.endTime)
      const fade = config.exit === 'cut' ? 0 : ease(elapsed / config.duration)
      pen.save()
      pen.globalAlpha = config.trail / 100 * (1 - fade)
      pen.translate(previous.x - shiftX * move,previous.y - shiftY * move)
      const scale = prior.fit * (1 - pullback) * (config.exit === 'shrink' ? 1 - fade * 0.55 : 1)
      pen.scale(scale,scale)
      pen.rotate(-roll)
      if (config.exit === 'blur') pen.filter = 'blur(' + fade * 6 + 'px)'
      pen.font = prior.font
      pen.fillStyle = ink
      for (const cell of prior.cells) {
        pen.save()
        pen.translate(cell.x,cell.y)
        pen.rotate(cell.angle)
        pen.scale(cell.scale,cell.scale)
        pen.fillText(cell.word.text,0,0)
        pen.restore()
      }
      pen.restore()
    }
    const pan = config.camera === 'auto' && !instant ? Math.sin(progress * Math.PI * 2) * width * 0.025 : 0
    const x = cam.x + (1 - move) * shiftX + pan
    const y = cam.y + (1 - move) * shiftY + (!continuous && config.transition === 'rise' ? (1 - t) * size : 0)
    const pulse = 1 + bounce + power * (config.reactivity ?? 60) * 0.0004
    const limit = Math.min((area - 2 * Math.abs(cam.y - cy)) / scene.h, (available - 2 * Math.abs(cam.x - cx)) / scene.w)
    const scale = Math.min(fit * pulse, limit * 1.035) *
      (continuous ? 1 - pullback : config.transition === 'push' ? 0.72 + t * 0.28 : 1)
    const inherit = !instant && carry && elapsed < Math.min(0.68,span * 0.65)
    pen.save()
    pen.translate(x,y)
    pen.scale(scale,scale)
    if (continuous) pen.rotate(roll)
    if (!continuous && config.transition === 'fade') pen.globalAlpha = t
    pen.font = scene.font
    if (scene.poster >= 0) moveBlock(pen,scene,phase,still ? 1 : progress)
    plate(pen,scene,ink,accent,ease(phase),still ? 1 : progress)
    for (const [i,cell] of cells.entries()) {
      const { word } = cell
      const current = word === cam.current
      const sung = clamp((time - word.start) / Math.max(0.01,word.end - word.start))
      const incoming = inherit && word === carry.to
      pen.save()
      const blend = incoming ? ease(elapsed / Math.min(0.68,span * 0.65)) : 1
      if (incoming) {
        const old = carry.origin
        const k = (1 - blend) / scale
        pen.globalAlpha = 1
        pen.translate((old.x - x) * k,(old.y - y) * k)
      }
      if (!incoming && scene.poster < 0 && phase < 1) moveBlock(pen,scene,phase,progress)
      pen.translate(cell.x * blend,cell.y * blend + (current ? shake * cell.side * size * 0.036 : 0))
      pen.rotate(cell.angle * blend)
      const fontScale = incoming ? cell.scale * blend + (1 - blend) * carry.origin.scale * prior.size / (size * scale) : cell.scale
      pen.scale(fontScale,fontScale)
      if (!incoming && scene.poster >= 0) posterMove(pen,scene,i,phase,accent)
      else if (!incoming && phase < 1) enter(pen,scene.enter,phase,word.width,size,i,cells.length)
      pen.fillStyle = pen.strokeStyle = ink
      pen.lineWidth = size * 0.026
      if (scene.id === 16 || scene.id === 20 || scene.id === 17) {
        pen.save()
        pen.globalAlpha *= 0.22
        if (scene.id === 17) pen.scale(1,-0.46)
        pen.strokeText(word.text,scene.id === 20 ? -size * 0.2 : size * 0.08,scene.id === 17 ? -size * 1.64 : size * 0.12)
        pen.restore()
      }
      if (cell.outline && !current) pen.strokeText(word.text,0,0)
      else pen.fillText(word.text,0,0)
      if (current) {
        pen.fillStyle = config.accent && !config.customColor ? word.color : accent
        if (sung < 1) {
          pen.beginPath()
          pen.rect(-word.width * 0.54,-size,Math.max(0.12,sung) * word.width * 1.08,size * 2)
          pen.clip()
        }
        pen.shadowBlur = config.lit ? size * (0.0016 + beat * 0.0012) * config.glow : 0
        pen.shadowColor = pen.fillStyle
        pen.fillText(word.text,0,0)
      }
      pen.restore()
    }
    pen.restore()
    pen.restore()
    const title = config.showSong && [ctx.song?.title, ctx.song?.artist].filter(Boolean).join(' · ')
    const secondary = config.translation && line.translation
    if (secondary || title) {
      pen.save()
      pen.fillStyle = tint
      const base = Math.min(height * 0.04,width * 0.05)
      const bottom = height * (0.93 - (config.safe ?? 0) / 100)
      if (secondary) {
        pen.font = base * (config.translationSize ?? 100) / 100 + 'px ' + stack
        pen.fillText(secondary,width / 2,bottom,width * 0.86)
      }
      if (title) {
        pen.font = base * 0.72 + 'px ' + stack
        pen.fillText(title,width / 2,height * 0.06,width * 0.84)
      }
      pen.restore()
    }
  }
  let source, repeated
  function refresh() {
    width = host.clientWidth
    height = host.clientHeight
    const ratio = Math.min(devicePixelRatio, 2, 4096 / Math.max(1, width, height))
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio)
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio)
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen.textBaseline = 'middle'
    pen.textAlign = 'center'
    theme = ctx.getTheme()
    stack = folium.theme.resolveFontStack(theme)
    config = options(ctx.getSettings())
    still = ctx.staticMode || reduce.matches || theme.animationIntensity === 'calm'
    continuous = config.camera === 'continuous'
    follows = continuous || config.camera === 'follow'
    const light = theme.isDaylight || /^#(?:[a-f][a-f0-9]){3}$/i.test(theme.backgroundColor)
    ink = config.customColor ? config.ink : config.accent || light ? theme.primaryColor : '#fff9f1'
    accent = config.customColor ? config.highlight : config.accent ? theme.accentColor : light ? '#b22450' : '#ff5679'
    tint = config.customColor ? config.tint : ink
    cx = width * (0.5 + (config.horizontal ?? 0) / 100)
    const top = config.showSong ? 0.11 : 0.025
    const bottom = (config.translation ? 0.84 : 0.96) - (config.safe ?? 0) / 100
    cy = height * ((top + bottom) / 2 + (config.vertical ?? 0) * (bottom - top) / 100)
    available = Math.max(1,Math.min(cx,width - cx) * 1.78)
    area = Math.max(1,Math.min(cy - top * height,bottom * height - cy) * 2)
    const index = ctx.staticLineIndex ?? ctx.getLineIndex()
    scene = ctx.getDisplay().showText ? layout(index) : null
    // Expose the active choices to stage diagnostics without leaking lyric text.
    canvas.dataset.design = scene ? [scene.layout, scene.poster, scene.enter].join('/') : ''
    canvas.dataset.camera = config.camera
    if (scene && config.panel) {
      if (source !== ctx.lines) {
        source = ctx.lines
        const seen = new Set()
        repeated = new Set()
        for (const line of source) {
          if (seen.has(line.fullText)) repeated.add(line.fullText)
          seen.add(line.fullText)
        }
      }
      scene.refrain = repeated.has(ctx.lines[index].fullText)
    }
    prior = scene && follows && !still && index > 0 ? layout(index - 1) : null
    carry = null
    if (prior && !continuous && config.inheritWord !== false && variation(index,5) < config.inherit / 100) {
      const previous = camera(prior,prior.line.endTime)
      const old = word => position(prior,previous,word)
      carry = carryWord(prior.type.words,scene.type.words,config.match ?? 'edges',word =>
        Math.abs(old(word).y - cy) <= area / 2 && Math.abs(old(word).x - cx) <= available / 2)
      if (carry) {
        const origin = old(carry.from)
        origin.x = clamp(origin.x,cx - available / 2,cx + available / 2)
        origin.y = clamp(origin.y,cy - area / 2,cy + area / 2)
        carry.origin = origin
      }
    }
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
