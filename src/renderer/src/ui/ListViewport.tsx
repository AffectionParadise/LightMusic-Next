import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentPropsWithRef } from 'react'
import { advanceScroll } from '../../../core/componentMotion'
import { Btn } from './Btn'
import { Icon } from './Controls'
import { Reveal } from './Disclosure'
import { listInsets } from './useBrowsePosition'
import './listViewport.css'

// Keep the original scroll node and its children intact for virtual rows, sticky
// headings, scroll restoration and ARIA grids. The button is an anchored sibling.
export function ListViewport({ en, ref, style, ...props }: ComponentPropsWithRef<'div'> & { en: boolean }) {
  const anchorName = '--list-' + useId()
  const viewport = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const jump = useRef<() => void>(undefined)
  const [visible, show] = useState(false)
  useImperativeHandle(ref, () => viewport.current!, [])

  useLayoutEffect(() => {
    const list = viewport.current!
    const host = anchor.current!
    let distance = 0
    let clearance = 0
    let shown = false
    let animation: AbortController | undefined
    function update() {
      let y = list.scrollTop
      let end = list.scrollHeight - list.clientHeight
      // Only long lists need a landing area below the last row. Exclude it
      // from the length check so filtering down never leaves an empty tail.
      const hasSpace = list.hasAttribute('data-return-space')
      const needsSpace = distance > 0 && end - (hasSpace ? clearance : 0) >= distance
      if (needsSpace !== hasSpace) {
        list.toggleAttribute('data-return-space', needsSpace)
        const atEnd = end > 0 && y >= end - 1
        end = list.scrollHeight - list.clientHeight
        if (needsSpace && atEnd) list.scrollTop = end
        y = list.scrollTop
      }
      // Separate thresholds keep small wheel reversals from flashing the control.
      const returning = animation && !animation.signal.aborted
      const threshold = returning ? 40 : distance * (shown ? 0.55 : 1)
      const next = needsSpace && y >= threshold
      if (next !== shown) {
        if (!next && host.contains(document.activeElement)) list.focus({ preventScroll: true })
        shown = next
        show(next)
      }
      if (shown) host.style.setProperty('--read', Math.min(1, y / end).toFixed(3) + 'turn')
    }
    function measure() {
      const { height, dock, size, space } = listInsets(list)
      clearance = space
      distance = height > space ? Math.max(96, height * 0.9) : 0
      list.style.setProperty('--return-space', space + 'px')
      host.style.setProperty('--return-size', size + 'px')
      host.style.setProperty('--clearance', dock + (space - size) / 2 + 'px')
      update()
    }
    jump.current = () => {
      animation?.abort()
      // On short windows the page can scroll its toolbar offscreen too.
      const outer = list.parentElement?.closest<HTMLElement>('.content, .hist-page, .queue-full')
      const targets: HTMLElement[] = [list]
      if (outer && outer.scrollTop > 0) targets.push(outer)
      const motion = matchMedia('(prefers-reduced-motion: reduce)')
      const reduced = () => motion.matches || !!list.closest('.reduce, .still-lists')
      if (reduced()) {
        for (const el of targets) el.scrollTop = 0
        update()
        return
      }
      const entries = targets.map(el => ({
        el, last: el.scrollTop, initial: { position: el.scrollTop, destination: 0, velocity: 0 }
      }))
      const start = performance.now()
      const run = new AbortController()
      animation = run
      const stop = () => run.abort()
      const { signal } = run
      for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown', 'blur'])
        window.addEventListener(event, stop, { signal, capture: event !== 'blur', passive: true })
      function tick(now: number) {
        // Respect a new route, virtual jump or scrollbar drag even without a wheel event.
        if (!list.clientHeight || entries.some(({ el, last }) => Math.abs(el.scrollTop - last) > 1))
          return stop()
        const dt = Math.max(0, now - start) / 1000
        const instant = reduced()
        for (const item of entries) {
          const y = instant ? 0 : advanceScroll(item.initial, dt, item.initial.position).position
          item.el.scrollTop = y < 1 ? 0 : y
          item.last = item.el.scrollTop
        }
        if (entries.some(item => item.last > 0)) frame = requestAnimationFrame(tick)
        else stop()
      }
      let frame = requestAnimationFrame(tick)
      signal.addEventListener('abort', () => cancelAnimationFrame(frame))
    }
    // The floating button sits outside the scrolling element. Keep wheel input
    // over it local to this list, including high resolution trackpad deltas.
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY) return
      event.preventDefault()
      list.scrollTop += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientHeight : 1)
    }
    // Filtering and pagination can replace a virtual spacer without resizing
    // the viewport. Watch its edges, never the rows inside that spacer.
    const resize = new ResizeObserver(measure)
    function observe() {
      resize.disconnect()
      resize.observe(list)
      if (list.firstElementChild) resize.observe(list.firstElementChild)
      if (list.lastElementChild) resize.observe(list.lastElementChild)
    }
    const children = new MutationObserver(observe)
    children.observe(list, { childList: true })
    observe()
    list.addEventListener('scroll', update, { passive: true })
    host.addEventListener('wheel', wheel, { passive: false })
    measure()
    return () => {
      animation?.abort()
      jump.current = undefined
      children.disconnect()
      resize.disconnect()
      list.removeEventListener('scroll', update)
      host.removeEventListener('wheel', wheel)
    }
  }, [])

  return (
    <>
      <div tabIndex={-1} {...props} ref={viewport} style={{ ...style, anchorName }} data-list-viewport="" />
      <div ref={anchor} className="list-return" style={{ positionAnchor: anchorName }}>
        <Reveal mode="overlay">
          {visible && (
            <Btn cls="back-to-top" title={en ? 'Back to top' : '回到顶部'} click={() => jump.current?.()}>
              <Icon name="backToTop" size={20} />
            </Btn>
          )}
        </Reveal>
      </div>
    </>
  )
}
