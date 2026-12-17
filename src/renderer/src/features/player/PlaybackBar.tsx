import { useLayoutEffect, useRef, type ReactNode } from 'react'

type Mode = 'full' | 'compact' | 'sidebar'

// Keep the controls mounted across all three layouts. Measure the live positions
// before changing layout, including any unfinished travel in the opposite direction.
export function PlaybackBar({
  mode,
  reduce,
  children
}: {
  mode: Mode
  reduce: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const animations = useRef<Animation[]>([])
  useLayoutEffect(() => {
    const bar = ref.current!
    const root = bar.parentElement!
    const slot = root.querySelector<HTMLElement>('.bar-slot')
    const motions = animations.current
    const groups = Array.from(
      bar.querySelectorAll<HTMLElement>(
        '[data-group], .progress, .volume, .rate-button, .quality-trigger, .cover-trigger, .queue-trigger, .dock-card'
      )
    )
    const old = bar.dataset.mode
    const animate = old && old !== mode && !reduce
    const from = animate ? groups.map((el) => el.getBoundingClientRect()) : []
    const glassStyle = getComputedStyle(groups[0])
    const opacity = Number(glassStyle.opacity)
    const radius = parseFloat(glassStyle.borderTopLeftRadius)
    const cancel = () => {
      for (const a of motions) a.cancel()
      motions.length = 0
      delete bar.dataset.moving
    }
    cancel()
    bar.dataset.mode = mode
    bar.classList.toggle('sidecontrols', mode === 'sidebar')
    const position = () => {
      if (slot && mode === 'sidebar') {
        const rect = slot.getBoundingClientRect()
        bar.style.left = rect.left + 'px'
        bar.style.top = rect.top + 'px'
        bar.style.width = rect.width + 'px'
        bar.style.height = rect.height + 'px'
      } else {
        bar.style.cssText = ''
        root.style.setProperty('--bar-space', bar.offsetHeight + 15 + 'px')
      }
    }
    position()
    if (animate) {
      bar.dataset.moving = 'true'
      const to = groups.map((el) => el.getBoundingClientRect())
      const targetOpacity = Number(glassStyle.opacity)
      const targetRadius = parseFloat(glassStyle.borderTopLeftRadius)
      const viewport = document.documentElement.clientWidth
      const travel = Math.abs(from[0].x + from[0].width / 2 - to[0].x - to[0].width / 2)
      groups.forEach((el, i) => {
        const a = from[i],
          b = to[i]
        // The cover has its own flight animation when the card reappears.
        if (!b.width || !b.height || !a.width) return
        const glass = el.dataset.group === 'glass'
        const seek = el.classList.contains('progress')
        const cross = seek ? -1 : el.dataset.group === 'transport' ? 1 : 0
        const frames = Array.from({ length: 18 }, (_, j) => {
          const t = j / 17,
            f = t * t * (3 - 2 * t),
            remaining = 1 - f
          const arc = 0.34 * travel * (4 * f * remaining) ** 2
          const dx = (a.x - b.x + (a.width - b.width) / 2) * remaining + cross * arc
          // Clamp both edges, including the width interpolated during a reverse flight.
          const width = Math.min(viewport - 16, b.width + (a.width - b.width) * remaining)
          const center = b.x + b.width / 2
          const x = seek ? Math.max(8 + width / 2 - center, Math.min(dx, viewport - 8 - width / 2 - center)) : dx
          const y = (a.y - b.y + (a.height - b.height) / 2) * remaining
          const frame: Keyframe = { translate: x + 'px ' + y + 'px' }
          if (glass || seek) {
            const sx = seek ? width / b.width : 1 + (a.width / b.width - 1) * remaining
            const sy = glass ? 1 + (a.height / b.height - 1) * remaining : 1
            frame.scale = sx + ' ' + sy
          }
          if (glass) {
            frame.opacity = opacity * remaining + targetOpacity * f
            frame.borderRadius = radius * remaining + targetRadius * f + 'px'
          }
          return frame
        })
        motions.push(el.animate(frames, { duration: 280 }))
      })
      if (motions.length) motions[0].onfinish = cancel
      else cancel()
    }
    const resize = new ResizeObserver(position)
    resize.observe(root)
    if (slot) {
      resize.observe(slot)
      resize.observe(slot.parentElement!)
      resize.observe(slot.closest('.album')!)
    } else resize.observe(bar)
    return () => resize.disconnect()
  }, [mode, reduce])
  return (
    <footer className="playback-bar" ref={ref}>
      <div className="bar-glass" data-group="glass" aria-hidden="true" />
      {children}
    </footer>
  )
}
