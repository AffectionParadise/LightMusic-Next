import { useLayoutEffect, useMemo } from 'react'

export type CoverPosition = { key: string; bounds: DOMRect; radius: string; width: number; angle: number; src?: string; clip?: string }
const scrollSelector = '.scroll, [data-cover-viewport]'

// 只记录画面几何和已加载的图片地址，避免跨路由保留已卸载的 DOM。
function paintedBox(cover: HTMLElement, style: CSSStyleDeclaration) {
  const bounds = cover.getBoundingClientRect()
  const angle = parseFloat(style.rotate) || 0
  // 横向榜单封面是旋转的正方形。先还原边长，避免重复旋转外接矩形。
  if (angle) {
    const radians = angle * Math.PI / 180
    const side = bounds.width / (Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians)))
    bounds.x += (bounds.width - side) / 2
    bounds.y += (bounds.height - side) / 2
    bounds.width = bounds.height = side
  }
  return { bounds, angle }
}

export function coverPosition(cover: HTMLElement, key: string, viewport = cover.closest(scrollSelector)) {
  const style = getComputedStyle(cover)
  const { bounds, angle } = paintedBox(cover, style)
  if (!visible(bounds, viewport)) return
  const image = cover instanceof HTMLImageElement ? cover : cover.querySelector('img')
  const src = image?.naturalWidth ? image.currentSrc : undefined
  const frame = angle && cover.closest('.chart-feature > button')
  let clip: string | undefined
  if (frame) {
    const edge = frame.getBoundingClientRect()
    clip = `inset(${edge.top}px ${innerWidth - edge.right}px ${innerHeight - edge.bottom}px ${edge.left}px round ${getComputedStyle(frame).borderRadius})`
  }
  return { key, bounds, angle, src, clip, radius: style.borderRadius, width: parseFloat(style.width) || bounds.width }
}

function visible(bounds: DOMRect, viewport?: Element | null) {
  const clip = viewport?.getBoundingClientRect()
  return (
    bounds.width > 0 &&
    bounds.height > 0 &&
    bounds.bottom > (clip?.top ?? 0) &&
    bounds.top < (clip?.bottom ?? innerHeight) &&
    bounds.right > (clip?.left ?? 0) &&
    bounds.left < (clip?.right ?? innerWidth)
  )
}

// 同一滚动区内也可能有圆形裁切、按钮和独立层叠上下文。保留原命中区，仅移动视觉副本。
function lift(target: HTMLElement, bounds: DOMRect, start: CoverPosition) {
  const copy = target.cloneNode(true) as HTMLElement
  const style = getComputedStyle(target)
  copy.removeAttribute('data-entity-key')
  copy.removeAttribute('id')
  if (copy instanceof HTMLImageElement) copy.removeAttribute('class')
  copy.setAttribute('aria-hidden', 'true')
  copy.inert = true
  copy.dataset.coverFlight = start.key
  Object.assign(copy.style, {
    position: 'fixed',
    pointerEvents: 'none',
    margin: '0',
    boxSizing: 'border-box',
    border: style.border,
    transform: 'none',
    animation: 'none',
    maxWidth: 'none',
    maxHeight: 'none',
    zIndex: '1000',
    left: bounds.left + 'px',
    top: bounds.top + 'px',
    width: bounds.width + 'px',
    height: bounds.height + 'px',
    borderRadius: style.borderRadius,
    boxShadow: style.boxShadow,
    overflow: style.overflow,
    objectFit: style.objectFit,
    color: style.color,
    background: style.background,
    transition: 'none'
  })
  const image = copy instanceof HTMLImageElement ? copy : copy.querySelector('img')
  if (image) {
    image.loading = 'eager'
    if (start.src && image.src !== start.src) image.src = start.src
  }
  document.body.append(copy)
  return copy
}

function artworkMotion(reduce: boolean) {
  let origin: (CoverPosition & { viewport?: Element | null; span?: number }) | undefined
  let moving:
    { key?: string; target: HTMLElement; visual: HTMLElement; span: number; stop: () => void } | undefined
  function cancel() {
    origin = undefined
    moving?.stop()
  }
  function capture(cover?: HTMLElement | CoverPosition | null, routeKey?: string) {
    if (reduce || !cover) return cancel()
    if (!(cover instanceof HTMLElement)) {
      cancel()
      origin = cover
      return
    }
    const key = cover.dataset.entityKey
    const active = moving?.target === cover && moving.key === key ? moving : undefined
    // 反向时副本可能仍在另一栏上方，恢复隐藏目标前先测量当前可见帧。
    const viewport = cover.closest(scrollSelector)
    const visual = active?.visual ?? cover
    const id = routeKey ?? key
    const start = id && coverPosition(visual, id, visual === cover ? viewport : null)
    if (start && active && visual.parentElement?.hasAttribute('data-cover-mask'))
      start.clip = getComputedStyle(visual.parentElement).clipPath
    cancel()
    if (start) origin = { ...start, viewport, span: active?.span }
  }
  function arrive(root: HTMLElement | null, options?: { lift?: boolean; right?: number; target?: HTMLElement; pending?: boolean }) {
    const start = origin
    origin = undefined
    if (moving && (!moving.target.isConnected || moving.target.dataset.entityKey !== moving.key))
      moving.stop()
    if (!start || !root || reduce) return
    const selector = '[data-entity-key="' + CSS.escape(start.key) + '"]'
    const target = options?.target ?? Array.from(root.querySelectorAll<HTMLElement>(selector)).find((el) =>
      visible(el.getBoundingClientRect(), el.closest(scrollSelector))
    )
    if (!target) {
      if (options?.pending) origin = start
      return
    }
    const scroll = target.closest<HTMLElement>(scrollSelector)
    const key = target.dataset.entityKey
    const end = coverPosition(target, start.key, scroll)
    if (!end) return
    const dest = end.bounds
    // 抽屉可能仍在从零宽度展开，测量最终右边界。
    if (options?.right != null) dest.x += options.right - root.getBoundingClientRect().right
    const r = start.bounds
    const x = r.left - dest.left + (r.width - dest.width) / 2
    const y = r.top - dest.top + (r.height - dest.height) / 2
    const distance = Math.hypot(x, y, r.width - dest.width, r.height - dest.height)
    if (distance < 0.5) return
    // 短距离反向应更快收敛，连点时避免叠加加速。
    const span = Math.max(start.span ?? 0, distance)
    const duration = Math.max(100, Math.round(385 * Math.sqrt(distance / span)))
    const clip = scroll !== start.viewport ? scroll?.getBoundingClientRect() : undefined
    const lifted =
      target instanceof HTMLImageElement || target.closest('.tile-art') ||
      options?.lift ||
      (clip && (r.left < clip.left || r.right > clip.right || r.top < clip.top || r.bottom > clip.bottom))
    const visual = lifted ? lift(target, dest, start) : target
    const frame = target.closest<HTMLElement>('.tile') || target
    const z = frame.style.zIndex
    const opacity = target.style.opacity
    if (lifted) target.style.opacity = '0'
    else frame.style.zIndex = '3'
    // 缩放也影响圆角。大卡片缩到小页头或中途反向时保持来源的视觉圆角。
    const frames = (box: DOMRect, angle: number) => [
      {
        translate: `${r.left - box.left + (r.width - box.width) / 2}px ${r.top - box.top + (r.height - box.height) / 2}px`,
        scale: r.width / box.width + ' ' + r.height / box.height,
        rotate: start.angle + 'deg',
        transformOrigin: 'center',
        borderRadius: /^\d+(?:\.\d+)?px$/.test(start.radius)
          ? (parseFloat(start.radius) * box.width) / start.width + 'px'
          : start.radius
      },
      {
        translate: '0px 0px',
        scale: '1',
        rotate: angle + 'deg',
        transformOrigin: 'center',
        borderRadius: end.radius
      }
    ]
    const timing = { duration, fill: 'both' as const, easing: 'cubic-bezier(.2,.72,.22,1)' }
    const flight = visual.animate(frames(dest, end.angle), { id: 'entity-cover', ...timing })
    // 倾斜封面在卡片边缘被裁切，只在起点和终点贴合卡片。
    let mask: HTMLDivElement | undefined
    if (lifted && (start.clip || end.clip)) {
      mask = document.createElement('div')
      mask.dataset.coverMask = ''
      mask.inert = true
      Object.assign(mask.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '1000' })
      document.body.append(mask)
      mask.append(visual)
      const open = 'inset(0px 0px 0px 0px round 0px)'
      mask.animate([
        { clipPath: start.clip ?? open },
        { clipPath: open, offset: 0.25 },
        { clipPath: open, offset: 0.8 },
        { clipPath: end.clip ?? open }
      ], timing)
    }
    // 异步资料、悬停与滚动条可能改变落点，沿当前进度更新目标。
    let raf = 0
    let last = dest
    const follow = () => {
      if (!target.isConnected || target.dataset.entityKey !== key) return stop()
      const { bounds: box, angle } = paintedBox(target, getComputedStyle(target))
      if (!box.width || !box.height) return stop()
      if (box.x !== last.x || box.y !== last.y || box.width !== last.width || box.height !== last.height) {
        Object.assign(visual.style, {
          left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px'
        })
        if (flight.effect instanceof KeyframeEffect) flight.effect.setKeyframes(frames(box, angle))
        last = box
      }
      raf = requestAnimationFrame(follow)
    }
    if (lifted && target instanceof HTMLImageElement) raf = requestAnimationFrame(follow)
    const top = scroll?.scrollTop
    const left = scroll?.scrollLeft
    const onScroll = () => {
      if (scroll?.scrollTop !== top || scroll?.scrollLeft !== left) stop()
    }
    const stop = () => {
      if (moving?.stop !== stop) return
      moving = undefined
      cancelAnimationFrame(raf)
      observer?.disconnect()
      flight.onfinish = flight.oncancel = null
      flight.cancel()
      if (visual !== target) {
        mask?.remove()
        visual.remove()
        target.style.opacity = opacity
      } else frame.style.zIndex = z
      scroll?.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', stop)
    }
    // 筛选等操作可在不触发滚动事件时回收虚拟行。
    const observer = lifted && !(target instanceof HTMLImageElement)
      ? new MutationObserver(() => {
          if (!target.isConnected || target.dataset.entityKey !== key) stop()
        })
      : undefined
    if (observer) {
      observer.observe(target, { attributes: true, attributeFilter: ['data-entity-key'] })
      observer.observe(scroll ?? root, { childList: true, subtree: true })
    }
    scroll?.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', stop)
    flight.onfinish = flight.oncancel = stop
    moving = { key, target, visual, span, stop }
  }
  return { capture, arrive, cancel }
}

// 控制器位于两个视图上方，虚拟网格卸载期间仍保持。
export function useArtworkMotion(reduce: boolean) {
  const motion = useMemo(() => artworkMotion(reduce), [reduce])
  useLayoutEffect(() => motion.cancel, [motion])
  return motion
}
export type ArtworkMotion = ReturnType<typeof useArtworkMotion>
