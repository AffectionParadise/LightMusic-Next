import type { buttonGlass } from './barButtons'

// 在静止轮廓外扩展背景，让边缘随指针抬升而不改变布局或点击目标。
export const bleed = 6

interface LensSize {
  width: number
  height: number
  radius: number
}

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))
const fade = (t: number) => 1 - t * t * (3 - 2 * t)

// 裁剪与高光共用轮廓。抬升段与直边连接处保持水平切线，靠近端点时将压力沿圆角延续到侧面。
export function contour({ width, height, radius }: LensSize, x = 0, y = 0, force = 0) {
  if (width <= 2 * bleed || height <= 2 * bleed) return ''
  const w = width - bleed
  const h = height - bleed
  const r = radius
  const span = Math.min(176, (height - 2 * bleed) * 2.25)
  const anchor = clamp(x, bleed + r, w - r)
  const bias = clamp((2 * y - height) / (height - 2 * bleed), -1, 1)
  const lift = Math.min(2.9, (height - 2 * bleed) * 0.04) * force
  const side = (distance: number) => lift * fade(clamp(distance / span, 0, 1))
  const left = bleed - side(anchor - bleed - r)
  const right = w + side(w - r - anchor)
  const a = left + r
  const b = right - r
  const cx = clamp(anchor, a, b)
  const start = Math.max(a, cx - span)
  const end = Math.min(b, cx + span)
  const top = (u: number) => bleed - (1 - 0.42 * bias) * side(Math.abs(cx - u))
  const bottom = (u: number) => h + (1 + 0.42 * bias) * side(Math.abs(cx - u))
  const arc = `A${r} ${r} 0 0 1`
  const curve = (x1: number, x2: number, edge: (u: number) => number) => {
    const third = (x2 - x1) / 3
    return `C${x1 + third} ${edge(x1)} ${x2 - third} ${edge(x2)} ${x2} ${edge(x2)}`
  }
  return [
    `M${a} ${top(a)}H${start}`,
    curve(start, cx, top),
    curve(cx, end, top),
    `H${b}${arc} ${right} ${top(b) + r}V${bottom(b) - r}${arc} ${b} ${bottom(b)}`,
    `H${end}`,
    curve(end, cx, bottom),
    curve(cx, start, bottom),
    `H${a}${arc} ${left} ${bottom(a) - r}V${top(a) + r}${arc} ${a} ${top(a)}Z`
  ].join('')
}

// 同一纹理的红绿通道记录采样坐标，蓝通道记录边缘清晰度。缩放屏幕下距离和光学深度仍以 CSS 像素表示。
export const displacement = 86

let texture: { key: string; href: string } | undefined

export function lensMap({ width, height, radius }: LensSize) {
  const key = [width, height, radius, devicePixelRatio].join('/')
  if (texture?.key === key) return texture.href
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(Math.round(width * devicePixelRatio), 2560)
  canvas.height = Math.min(Math.round(height * devicePixelRatio), 224)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const image = ctx.createImageData(canvas.width, canvas.height)
  const r = radius + bleed
  const bevel = Math.min(radius, (height - 2 * bleed) * 0.24, 21)
  if (!bevel) return

  // 将透镜轮廓延至抬升边距。边缘法线变陡，再向漫反射中心平滑归零。
  const lip = Math.min(2, bevel * 0.16)
  const depth = bevel * 2.12
  const samples = 256
  const offsets = Array.from({ length: samples + 1 }, (_, i) => {
    const sine = 0.997 * fade(i / samples) ** 1.9
    const bend = Math.asin(sine) - Math.asin(sine / 1.48)
    return (255 / displacement) * Math.min(displacement / 2, depth * Math.tan(bend))
  })
  // 大面板主体平坦，按行批量填充平坦区，仅对斜边和圆角做光学计算。
  const pixels = new Uint32Array(image.data.buffer)
  const insetX = Math.ceil((canvas.width * r) / width)
  for (let y = 0; y < canvas.height; y++) {
    const py = ((y + 0.5) * height) / canvas.height
    const dy = py - clamp(py, r, height - r)
    for (let x = 0; x < canvas.width; x++) {
      const px = ((x + 0.5) * width) / canvas.width
      const dx = px - clamp(px, r, width - r)
      const d = Math.sqrt(dx * dx + dy * dy)
      const t = clamp((radius - d + lip) / (bevel + lip), 0, 1)
      const k = d ? offsets[Math.round(t * samples)] / d : 0
      const i = (y * canvas.width + x) * 4
      image.data[i] = 127.5 - dx * k
      image.data[i + 1] = 127.5 - dy * k
      image.data[i + 2] = 255 * (1 - clamp((radius - d) / bevel, 0, 1)) ** 1.4
      image.data[i + 3] = 255
      // 斜边的直线段与中央一样，同一行内法线恒定。
      if (x === insetX && insetX * 2 < canvas.width) {
        const end = canvas.width - insetX
        pixels.fill(pixels[i / 4], i / 4 + 1, y * canvas.width + end)
        x = end - 1
      }
    }
  }
  ctx.putImageData(image, 0, 0)
  const href = canvas.toDataURL()
  texture = { key, href }
  return href
}

// 按秒精确推进阻尼振子。反向时保留速度，使再次点击能平滑打断释放。
export function advanceLift(value: number, velocity: number, down: boolean, dt: number) {
  const target = down ? 1 : 0
  const damping = down ? 28 : 13
  const frequency = down ? 24 : 21
  const offset = value - target
  const decay = Math.exp(-damping * dt)
  const cos = Math.cos(frequency * dt)
  const sin = Math.sin(frequency * dt)
  const b = (velocity + damping * offset) / frequency
  const next = decay * (offset * cos + b * sin)
  const speed = decay * frequency * (b * cos - offset * sin) - damping * next
  if (Math.abs(next) < 0.002 && Math.abs(speed) < 0.07) return { value: target, velocity: 0 }
  return { value: target + next, velocity: speed }
}

export function followLight(
  bar: HTMLElement,
  light: HTMLElement,
  outline: SVGPathElement,
  size: LensSize,
  buttons: ReturnType<typeof buttonGlass>
) {
  let frame = 0
  let last = 0
  let x = 0,
    y = 0,
    trailX = 0,
    trailY = 0
  let pressure = 0,
    velocity = 0
  let contact: number | undefined
  let pointer: PointerEvent | undefined
  let rail: HTMLElement | undefined

  function clearRail() {
    if (!rail) return
    delete rail.dataset.gripping
    rail.style.removeProperty('--thumb-force')
    rail.style.removeProperty('--thumb-slide')
    rail = undefined
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint)
  }
  function locate(event: PointerEvent) {
    const box = bar.getBoundingClientRect()
    if (!rail || contact === undefined) buttons.point(event.target, box, event.type === 'pointerdown')
    x = clamp(event.clientX - box.left, 0, box.width) + bleed
    y = clamp(event.clientY - box.top, 0, box.height) + bleed
    if (!light.hasAttribute('data-lit')) {
      trailX = x
      trailY = y
      light.dataset.lit = ''
    }
    pointer = undefined
  }
  function paint(now: number) {
    frame = 0
    const dt = last ? clamp((now - last) / 1000, 0.001, 0.064) : 1 / 60
    last = now
    if (pointer) locate(pointer)
    const down = contact !== undefined
    // 指针扫过时窄反光领先宽反光。
    const drag = Math.exp(-dt * 20)
    trailX = x + clamp((trailX - x) * drag, -96, 96)
    trailY = y + (trailY - y) * drag
    if (Math.abs(x - trailX) < 0.25) trailX = x
    if (Math.abs(y - trailY) < 0.25) trailY = y
    const glide = Math.min(1, Math.hypot(x - trailX, y - trailY) / 76)
    light.style.setProperty('--light-x', x + 'px')
    light.style.setProperty('--light-y', y + 'px')
    light.style.setProperty('--trail-x', trailX + 'px')
    light.style.setProperty('--trail-y', trailY + 'px')
    light.style.setProperty('--glide', String(glide))
    let lift = 0
    if (down || pressure || velocity) {
      const state = advanceLift(pressure, velocity, down, dt)
      pressure = state.value
      velocity = state.velocity
      lift = clamp(pressure, -0.25, 1.16)
      // 透镜固定在当前数值，捕获期间水平速度仅影响反光和宽高比。
      if (rail) {
        rail.style.setProperty('--thumb-force', String(lift))
        rail.style.setProperty('--thumb-slide', String(clamp((x - trailX) / 40, -1, 1) * lift))
        if (!down && !pressure && !velocity) clearRail()
      }
      const surfaceLift = rail ? lift * 0.42 : lift
      light.style.setProperty('--lift', String(surfaceLift))
      const center = x + (trailX - x) * 0.55
      const path = surfaceLift ? contour(size, center, trailY, surfaceLift) : contour(size)
      if (outline.getAttribute('d') !== path) outline.setAttribute('d', path)
    }
    const flowing = buttons.paint(dt, rail ? 0 : lift, x - bleed, y - bleed)
    if (flowing || velocity || pressure !== Number(down) || glide) schedule()
    else last = 0
  }
  function move(event: PointerEvent) {
    if (!event.isPrimary || (contact !== undefined && event.pointerId !== contact)) return
    if (event.type === 'pointerover' && document.documentElement.hasAttribute('data-list-keys')) return
    pointer = event
    schedule()
  }
  function press(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || contact !== undefined) return
    // 立即处理接触，包括首个动画帧前已按下并松开的触摸。
    locate(event)
    clearRail()
    const target = event.target
    if (target instanceof HTMLInputElement && target.type === 'range' && !target.disabled) {
      rail = target.closest<HTMLElement>('.seek-rail, .volume') ?? undefined
      if (rail) {
        buttons.reset()
        rail.dataset.gripping = ''
      }
    }
    contact = event.pointerId
    schedule()
    // 用脉冲显示短于一帧的点击。
    velocity = Math.max(velocity, 25 * (1 - pressure))
    light.dataset.pressed = ''
  }
  function release(event?: PointerEvent) {
    if (event && event.pointerId !== contact) return
    contact = undefined
    if (rail) delete rail.dataset.gripping
    delete light.dataset.pressed
    if (!event || event.pointerType === 'touch' || event.type === 'pointercancel') {
      pointer = undefined
      buttons.leave()
      schedule()
      delete light.dataset.lit
    }
    if (pressure || velocity) schedule()
  }
  function leave(event: PointerEvent) {
    if (rail && contact !== undefined) return
    if (event.isPrimary && (contact === undefined || contact === event.pointerId)) release()
  }
  function reset() {
    // 窗口中的导航键不应使空闲播放栏的裁剪、反光和背景滤镜全部失效。
    if (!frame && contact === undefined && !rail && !light.hasAttribute('data-lit')) return
    release()
    clearRail()
    buttons.reset()
    cancelAnimationFrame(frame)
    frame = last = pressure = velocity = 0
    light.style.removeProperty('--lift')
    const path = contour(size)
    if (outline.getAttribute('d') !== path) outline.setAttribute('d', path)
  }
  const controller = new AbortController()
  const options = { signal: controller.signal, capture: true, passive: true }
  bar.addEventListener('pointermove', move, options)
  bar.addEventListener('pointerover', move, options)
  bar.addEventListener('pointerdown', press, options)
  bar.addEventListener('pointerleave', leave, { signal: controller.signal })
  window.addEventListener('pointerup', release, options)
  window.addEventListener('pointercancel', release, options)
  bar.addEventListener('lostpointercapture', release, options)
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') reset()
      else if (!rail && /^(Tab|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown|Enter| )$/.test(event.key)) {
        reset()
      }
    },
    options
  )
  window.addEventListener('blur', reset, { signal: controller.signal })
  return () => {
    controller.abort()
    reset()
  }
}
