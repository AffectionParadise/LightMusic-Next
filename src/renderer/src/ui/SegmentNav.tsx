import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Segments } from './Controls'
import './segmentNav.css'

type Props<K extends string> = {
  label: string
  level?: 'primary' | 'secondary'
  options: readonly (readonly [K, string])[]
  value?: K
  disabled?: readonly K[]
  icons?: ReactNode[]
  onReselect?: () => void
  onChange: (key: K, label: string) => void
}

// Keep a single track for a navigation level. Scrolling the wrapper leaves the
// shared Segments indicator in the same coordinate system as its buttons.
export function SegmentNav<K extends string>({
  label,
  level = 'secondary',
  options,
  value,
  disabled,
  icons,
  onChange,
  onReselect
}: Props<K>) {
  const viewport = useRef<HTMLDivElement>(null)
  const selected = options.findIndex(([key]) => key === value)
  useLayoutEffect(() => {
    const row = viewport.current!
    const track = row.firstElementChild!
    const reveal = () => {
      const active = track.querySelector<HTMLElement>('button[aria-pressed="true"]')
      if (!active || row.scrollWidth <= row.clientWidth) return
      const box = row.getBoundingClientRect()
      const item = active.getBoundingClientRect()
      if (item.left < box.left + 3) row.scrollLeft += item.left - box.left - 3
      else if (item.right > box.right - 3) row.scrollLeft += item.right - box.right + 3
    }
    reveal()
    const resize = new ResizeObserver(reveal)
    resize.observe(row)
    resize.observe(track)
    return () => resize.disconnect()
  }, [selected, options.length])
  return (
    <div className="segment-nav" data-level={level} ref={viewport}>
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
  )
}
