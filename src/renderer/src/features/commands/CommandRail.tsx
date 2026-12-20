import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'

type Choice = {
  key: string
  label: string
  shortLabel?: string
  icon?: ReactNode
  pressed?: boolean
  run: () => void
}

type Props = {
  en: boolean
  label: string
  categories?: boolean
  items: Choice[]
}

// The rail stays inside the modal. Browsing another page never changes the
// current filter or sends a command, even for the timer and queue actions.
export function CommandRail({ en, label, categories, items }: Props) {
  const row = useRef<HTMLDivElement>(null)
  const destination = useRef<number | undefined>(undefined)
  const [edges, setEdges] = useState({ first: true, last: true })
  const keys = items.map((item) => item.key).join('|')
  const selected = items.findIndex((item) => item.pressed)
  const current = items[selected]?.key

  function updateEdges() {
    const el = row.current!
    const first = el.scrollLeft < 1
    const last = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
    setEdges((old) => (old.first === first && old.last === last ? old : { first, last }))
  }

  function move(direction: number, page: boolean) {
    const el = row.current!
    const buttons = el.querySelectorAll('button')
    const slots = Number(el.style.getPropertyValue('--slots'))
    const last = buttons.length - slots
    if (!slots || last <= 0) return
    // Continue from the intended stop even if the previous slide is still running.
    const start =
      destination.current ?? Math.round((el.scrollLeft * last) / (el.scrollWidth - el.clientWidth))
    let next = start + direction
    if (page) {
      // Spread the overlap across pages so the last click isn't a one-item nudge.
      const steps = Math.ceil(last / slots)
      const stops = Array.from({ length: steps + 1 }, (_, i) => Math.round((i * last) / steps))
      next =
        direction > 0 ? (stops.find((i) => i > start) ?? last) : (stops.findLast((i) => i < start) ?? 0)
    }
    if (next < 0 || next > last || next === start) return
    destination.current = next
    el.scrollTo({ left: buttons[next].offsetLeft })
  }

  useLayoutEffect(() => {
    const el = row.current!
    const rail = el.parentElement!
    const cells = Array.from(el.querySelectorAll<HTMLElement>('.command-choice'))
    function measure() {
      if (!rail.clientWidth || !cells.length) return
      const css = getComputedStyle(rail)
      const available = rail.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
      const gap = parseFloat(getComputedStyle(el).columnGap)
      // Measure the natural icon and label widths, independent of the slots.
      const widths = cells.map((cell) => cell.offsetWidth + gap)
      const paged = widths.reduce((sum, width) => sum + width, 0) > available + gap - 1
      rail.toggleAttribute('data-paged', paged)
      const slots = Math.max(1, Math.floor((el.clientWidth + gap) / Math.max(...widths)))
      el.style.setProperty('--slots', String(slots))
      destination.current = undefined
      const active = el.querySelector('button:focus') ?? el.querySelector('button[aria-pressed=true]')
      active?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      updateEdges()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(rail)
    cells.forEach((cell) => observer.observe(cell))
    return () => observer.disconnect()
  }, [keys, en])

  useLayoutEffect(() => {
    destination.current = undefined
    row.current
      ?.querySelector('[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [current])

  useLayoutEffect(() => {
    const rail = row.current!.parentElement!
    let distance = 0
    let last = 0
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey || !rail.hasAttribute('data-paged')) return
      // Native horizontal gestures use scroll snap. A vertical wheel advances
      // one whole item, accumulating small touchpad deltas without changing focus.
      if (!e.deltaY || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
      e.preventDefault()
      if (e.timeStamp - last > 160 || Math.sign(e.deltaY) !== Math.sign(distance)) distance = 0
      last = e.timeStamp
      distance += e.deltaMode ? Math.sign(e.deltaY) * 40 : e.deltaY
      if (Math.abs(distance) < 40) return
      move(Math.sign(distance), false)
      distance = 0
    }
    rail.addEventListener('wheel', wheel, { passive: false })
    return () => rail.removeEventListener('wheel', wheel)
  }, [])

  function arrow(direction: -1 | 1) {
    const back = direction < 0
    const Glyph = back ? ChevronLeft : ChevronRight
    const name = en ? (back ? 'Previous page' : 'Next page') : back ? '上一页' : '下一页'
    return (
      <button
        type="button"
        className="command-page"
        aria-label={label + ' · ' + name}
        data-tip={name}
        tabIndex={-1}
        disabled={back ? edges.first : edges.last}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => move(direction, true)}
      >
        <Glyph size={17} aria-hidden />
      </button>
    )
  }

  return (
    <div className="command-rail">
      {arrow(-1)}
      <div
        ref={row}
        className={'page-tabs ' + (categories ? 'command-groups' : 'command-options')}
        role="group"
        aria-label={label}
        onScroll={updateEdges}
        onScrollEnd={() => (destination.current = undefined)}
        onFocus={() => (destination.current = undefined)}
        onKeyDown={moveTabFocus}
      >
        <SlidingMark />
        {items.map(({ key, label: text, shortLabel, icon, pressed, run }, i) => (
          <button
            key={key}
            type="button"
            aria-label={shortLabel ? text : undefined}
            data-tip={shortLabel ? text : undefined}
            aria-pressed={pressed}
            tabIndex={i === Math.max(0, selected) ? 0 : -1}
            onClick={run}
          >
            <span className="command-choice">
              {icon}
              {shortLabel ?? text}
            </span>
          </button>
        ))}
      </div>
      {arrow(1)}
    </div>
  )
}
