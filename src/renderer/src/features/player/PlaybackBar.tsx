import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { BarStyle } from '../../../../shared/appearance'
import { BarSurface } from './BarSurface'

type Mode = 'full' | 'compact' | 'sidebar'

// Keep the controls mounted across all three layouts. Measure the live positions
// before changing layout, including any unfinished travel in the opposite direction.
export function PlaybackBar({
  mode,
  finish,
  lightTheme,
  powerSave,
  autoHide,
  cursor, persist, lift, layout, hideTools,
  reduce,
  children
}: {
  mode: Mode
  finish: BarStyle
  lightTheme: boolean
  powerSave: boolean
  autoHide: boolean
  cursor: string
  persist: boolean
  lift: number
  layout: string
  hideTools: boolean
  reduce: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const animations = useRef<Animation[]>([])
  useLayoutEffect(() => {
    const fade = autoHide && mode === 'compact'
    if (!fade && cursor!=='idle') return
    const bar = ref.current!
    const controller = new AbortController()
    let timer: number
    const root = bar.parentElement!
    const pressed = new Set<number>()
    const wake = (event?: Event) => {
      delete root.dataset.idleCursor
      if (bar.hasAttribute('data-idle')) delete bar.dataset.idle
      clearTimeout(timer)
      if (event?.type === 'blur') pressed.clear()
      if (event instanceof PointerEvent) {
        if (event.type === 'pointerdown') pressed.add(event.pointerId)
        else if (!event.buttons || event.type === 'pointercancel') pressed.delete(event.pointerId)
      }
      if (pressed.size) return
      timer = window.setTimeout(() => {
        // Esc restores focus to the separate Folia launcher. It remains visible
        // while idle and must not pin the transport open after the pointer moves.
        if (bar.matches('html:not([data-stage-pointer]) :hover, [data-list-keys] :has(:focus-visible), :has(.exact-editor, :active)') ||
            document.querySelector('.popup-menu, .exact-editor, button:active, input:active, input:focus-visible, textarea:focus-visible')) return
        if (fade) bar.dataset.idle = ''
        if (cursor === 'idle' || (cursor === 'bar' && fade)) root.dataset.idleCursor = ''
      }, 2600)
    }
    for (const event of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'keydown', 'focusin', 'focusout', 'wheel', 'folia-activity'])
      window.addEventListener(event, wake, { signal: controller.signal, capture: true })
    window.addEventListener('blur', wake, { signal: controller.signal })
    bar.addEventListener('pointerleave', wake, { signal: controller.signal })
    wake()
    return () => {
      controller.abort()
      clearTimeout(timer)
      delete bar.dataset.idle
      delete root.dataset.idleCursor
    }
  }, [autoHide, mode,cursor])
  useLayoutEffect(() => {
    const bar = ref.current!
    const volume = bar.querySelector<HTMLElement>('.volume')
    const speaker = volume?.querySelector<HTMLButtonElement>('.btn')
    if (!volume || !speaker || mode === 'sidebar') return
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const show = () => {
      delete volume.dataset.dismissed
    }
    const dismiss = () => {
      if (volume.contains(document.activeElement)) speaker.focus({ preventScroll: true })
      volume.dataset.dismissed = ''
    }
    volume.addEventListener(
      'pointerenter',
      () => {
        // Closing a menu over the speaker must not open a second popup.
        if (document.querySelector('.popup-menu')) volume.dataset.dismissed = ''
        else show()
      },
      options
    )
    volume.addEventListener('pointerdown', show, options)
    volume.addEventListener('focusin', show, options)
    volume.addEventListener(
      'pointerleave',
      (event) => {
        // A mouse drag can leave focus on the range. Don't dismiss an editor
        // or interrupt keyboard navigation when the pointer moves away.
        if (event.pointerType === 'mouse' && !volume.querySelector(':focus-visible, .exact-editor'))
          dismiss()
      },
      options
    )
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Tab' && document.activeElement === speaker) show()
        if (
          event.key !== 'Escape' ||
          event.isComposing ||
          bar.inert ||
          volume.querySelector('.exact-editor') ||
          !volume.querySelector('output')?.offsetWidth ||
          volume.hasAttribute('data-dismissed') ||
          document.querySelector('.popup-menu')
        )
          return
        event.preventDefault()
        event.stopPropagation()
        dismiss()
      },
      { ...options, capture: true }
    )
    return () => {
      controller.abort()
      show()
    }
  }, [mode,layout,hideTools])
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
      const inset = Math.min(lift,Math.max(0,Math.floor(root.clientHeight/5)))
      root.style.setProperty('--bar-lift',inset+'px')
      if (slot && mode === 'sidebar') {
        const rect = slot.getBoundingClientRect()
        bar.style.left = rect.left + 'px'
        bar.style.top = rect.top + 'px'
        bar.style.width = rect.width + 'px'
        bar.style.height = rect.height + 'px'
      } else {
        bar.style.cssText = ''
        root.style.setProperty('--bar-space', bar.offsetHeight + inset + 15 + 'px')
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
    // A resize can move a focused row behind the dock without changing focus.
    // Let virtual lists remeasure first, then reveal the same keyboard target.
    let frame = 0
    const resize = new ResizeObserver(() => {
      position()
      cancelAnimationFrame(frame)
      const active = document.activeElement
      if (mode !== 'full' || !active?.matches(':focus-visible') || !active.closest('.library, .cover-browser')) return
      frame = requestAnimationFrame(() => {
        if (document.activeElement !== active) return
        const target = active.ariaActiveDescendantElement ?? active
        target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      })
    })
    resize.observe(root)
    if (slot) {
      resize.observe(slot)
      resize.observe(slot.parentElement!)
      resize.observe(slot.closest('.album')!)
    } else resize.observe(bar)
    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      root.style.removeProperty('--bar-lift')
    }
  }, [mode, reduce, lift, layout, hideTools])
  return (
    <footer className="playback-bar" ref={ref} data-custom={layout?'':undefined} data-persist={persist?'':undefined}>
      <BarSurface
        finish={finish}
        lightTheme={lightTheme}
        refract={!powerSave && mode !== 'sidebar'}
        reduce={reduce}
      />
      {children}
    </footer>
  )
}
