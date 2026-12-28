interface Drop {
  x: number
  y: number
  rx: number
  ry: number
}

const clamp = (n: number) => Math.max(-1, Math.min(1, n))
const oval = ({ x, y, rx, ry }: Drop) =>
  `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`

// 两段圆弧与同一对三次曲线相切。较小水滴退去时连接处变窄，最终分为两个闭合轮廓。
export function buttonContour(a: Drop, b?: Drop) {
  if (!b) return oval(a)
  const [l, r] = a.x < b.x ? [a, b] : [b, a]
  const d = r.x - l.x
  const small = Math.min(l.ry, r.ry)
  const gap = d - l.rx - r.rx
  const join = Math.min(1, (small - 6) / 9, (38 - gap) / 17)
  if (join <= 0 || Math.abs(l.y - r.y) > 5) return oval(l) + oval(r)
  // 断开时两条三次曲线在中点相交，按各自半径缩放控制柄，让大播放键也能自然分离。
  const angle = 0.52 + 0.74 * join
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  const x1 = l.x + l.rx * cos
  const x2 = r.x - r.rx * cos
  const handle = Math.min(((x2 - x1) * 0.94) / ((l.rx + r.rx) * sin), 0.76 + 0.34 * join)
  const dx1 = l.rx * handle * sin
  const dx2 = r.rx * handle * sin
  const ly = l.ry * sin
  const ry = r.ry * sin
  const left = l.ry * (sin - handle * cos)
  const right = r.ry * (sin - handle * cos)
  return [
    `M${x1} ${l.y - ly}`,
    `C${x1 + dx1} ${l.y - left} ${x2 - dx2} ${r.y - right} ${x2} ${r.y - ry}`,
    `A${r.rx} ${r.ry} 0 1 1 ${x2} ${r.y + ry}`,
    `C${x2 - dx2} ${r.y + right} ${x1 + dx1} ${l.y + left} ${x1} ${l.y + ly}`,
    `A${l.rx} ${l.ry} 0 1 1 ${x1} ${l.y - ly}Z`
  ].join('')
}

interface Contact {
  button: HTMLButtonElement
  x: number
  y: number
  radius: number
  value: number
}

// 两张透镜纹理和轮廓在按钮后方，原节点、键盘焦点及点击区保持静止。
export function buttonGlass(layer: HTMLElement) {
  const [front, back] = layer.querySelectorAll('i')
  const path = layer.querySelector('path')!
  const shine = layer.querySelector('radialGradient')!
  let active: Contact | undefined
  let tail: Contact | undefined
  let hovering = false
  let pressed: HTMLButtonElement | undefined

  function point(target: EventTarget | null, bar: DOMRect, down = false) {
    const button =
      target instanceof Element ? target.closest<HTMLButtonElement>('button.btn:enabled') : null
    hovering = !!button
    if (down) pressed = button ?? undefined
    else if (pressed !== button) pressed = undefined
    if (!button) return
    const box = button.getBoundingClientRect()
    const x = box.x + box.width / 2 - bar.x
    const y = box.y + box.height / 2 - bar.y
    const radius = Math.min(box.width, box.height) / 2 + 2.5
    if (active?.button === button) {
      Object.assign(active, { x, y, radius })
      return
    }
    const returning = tail?.button === button ? tail : undefined
    // 跨行、跨时间线或跳过按键时不能绘制连接。
    const adjacent =
      active &&
      Math.abs(active.y - y) < 2 &&
      Math.abs(active.x - x) <= active.radius + radius + 20 &&
      active.button.closest('.center, .right, .now-actions') ===
        button.closest('.center, .right, .now-actions')
    tail = adjacent ? active : undefined
    active = {
      button,
      x,
      y,
      radius,
      value: returning?.value ?? 0
    }
  }

  function reset() {
    active = tail = undefined
    hovering = false
    pressed = undefined
    layer.hidden = true
  }

  function advance(item: Contact, grow: boolean, dt: number) {
    // 反向时各半径保持连续，离开的按键即使刚开始入场也要当帧缩小。
    item.value = Math.min(1, Math.max(0, item.value + dt * (grow ? 15 : -10)))
    return item.value > 0
  }

  function refract(el: HTMLElement, { x, y, rx, ry }: Drop, alpha: number) {
    el.style.transform = `translate(${x}px,${y}px) scale(${rx / 24},${ry / 24})`
    el.style.opacity = String(alpha)
  }

  function paint(dt: number, force: number, px: number, py: number) {
    if (!active) return false
    // 即使单帧占去大部分交接时间，也保留相连轮廓。普通指针移出仍按实际时间释放。
    if (tail && hovering) dt = Math.min(dt, 1 / 40)
    if (!active.button.isConnected || active.button.disabled || !advance(active, hovering, dt)) {
      reset()
      return false
    }
    if (tail && (!tail.button.isConnected || tail.button.disabled || !advance(tail, false, dt))) {
      tail = undefined
    }
    if (force <= 0) pressed = undefined
    force = pressed === active.button ? Math.min(1, force) : 0
    const { x, y, value, radius } = active
    const u = clamp((px - x) / radius)
    const v = clamp((py - y) / radius)
    // 按面积插值，反向时保持各水滴中心不变。
    const size = radius * Math.sqrt(value)
    const head = {
      x: x + u * (1.4 + 1.6 * force),
      y: y + v * (1 + force),
      rx: size * (1 + 0.19 * force),
      ry: size * (1 + 0.07 * force)
    }
    let previous: Drop | undefined
    if (tail) {
      const r = tail.radius * Math.sqrt(tail.value)
      previous = { x: tail.x, y: tail.y, rx: r, ry: r }
      refract(back, previous, tail.value)
    }
    back.hidden = !previous
    refract(front, head, value)
    layer.hidden = false
    path.setAttribute('d', buttonContour(head, previous))
    shine.setAttribute('cx', String(head.x + (u * 0.75 - 0.37) * head.rx))
    shine.setAttribute('cy', String(head.y + (v * 0.6 - 0.88) * head.ry))
    layer.style.setProperty('--bloom', String(Math.min(1, value + (tail?.value ?? 0))))
    layer.style.setProperty('--force', String(force))
    return !!tail || value !== 1 || !hovering
  }

  return {
    point,
    paint,
    reset,
    leave: () => {
      hovering = false
      pressed = undefined
    }
  }
}
