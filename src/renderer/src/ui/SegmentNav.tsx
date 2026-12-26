import { wheelSteps } from './wheelSteps'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Segments } from './Controls'
import './segmentNav.css'

type Props<K extends string> = {
  label: string
  en?: boolean
  level?: 'primary' | 'secondary'
  options: readonly (readonly [K, string])[]
  value?: K
  disabled?: readonly K[]
  icons?: ReactNode[]
  onReselect?: () => void
  onChange: (key: K, label: string) => void
}

// Keep a single track for a navigation level. The overflow controls page the
// same track used by Segments, so its selection marker never leaves alignment.
export function SegmentNav<K extends string>({
  label,
  en = false,
  level = 'secondary',
  options,
  value,
  disabled,
  icons,
  onChange,
  onReselect
}: Props<K>) {
  const viewport = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ overflow: false, first: true, last: true })
  const selected = options.findIndex(([key]) => key === value)
  const signature = options.map(([key]) => key).join('|')
  const previousPage = en ? 'Previous page' : '上一页'
  const nextPage = en ? 'Next page' : '下一页'

  function updateEdges() {
    const row = viewport.current
    if (!row) return
    // Once the track fits the whole row, the arrows must release their space.
    const overflow = row.scrollWidth > row.parentElement!.clientWidth + 1
    const first = row.scrollLeft <= 1
    const last = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1
    setEdges((old) =>
      old.overflow === overflow && old.first === first && old.last === last
        ? old
        : { overflow, first, last }
    )
  }

  function page(direction: -1 | 1) {
    const row = viewport.current
    if (!row) return
    row.scrollBy({ left: direction * Math.max(80, row.clientWidth * 0.78) })
  }

  useLayoutEffect(() => {
    const row = viewport.current!
    const track = row.firstElementChild!
    const reveal = () => {
      const active = track.querySelector<HTMLElement>('button[aria-pressed="true"]')
      updateEdges()
      if (!active || row.scrollWidth <= row.clientWidth) return
      const box = row.getBoundingClientRect()
      const item = active.getBoundingClientRect()
      if (item.left < box.left + 3) row.scrollBy({ left: item.left - box.left - 3, behavior: 'smooth' })
      else if (item.right > box.right - 3) row.scrollBy({ left: item.right - box.right + 3, behavior: 'smooth' })
    }
    reveal()
    const resize = new ResizeObserver(reveal)
    resize.observe(row)
    resize.observe(track)
    return () => resize.disconnect()
  }, [selected, signature])

  useEffect(() => {
    const row = viewport.current
    if (!row) return
    return wheelSteps(row, () => edges.overflow, page)
  }, [edges.overflow])

  return (
    <div className="segment-nav" data-level={level} data-overflow={edges.overflow || undefined}>
      <button
        type="button"
        className="segment-page segment-page-prev"
        aria-label={label + ' · ' + previousPage}
        data-tip={previousPage}
        tabIndex={edges.overflow ? 0 : -1}
        disabled={!edges.overflow || edges.first}
        onClick={() => page(-1)}
      >
        <ChevronLeft size={16} aria-hidden />
      </button>
      <div className="segment-viewport" ref={viewport} onScroll={updateEdges}>
        <Segments
          label={label}
          keys={options.map(([key]) => key)}
          items={options.map(([, name]) => name)}
          disabled={disabled && options.map(([key]) => disabled.includes(key))}
          icons={icons}
          value={selected}
          change={(index) => {
            if (index === selected) onReselect?.()
            else onChange(...options[index])
          }}
        />
      </div>
      <button
        type="button"
        className="segment-page segment-page-next"
        aria-label={label + ' · ' + nextPage}
        data-tip={nextPage}
        tabIndex={edges.overflow ? 0 : -1}
        disabled={!edges.overflow || edges.last}
        onClick={() => page(1)}
      >
        <ChevronRight size={16} aria-hidden />
      </button>
    </div>
  )
}
