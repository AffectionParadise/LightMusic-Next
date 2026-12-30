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

// 每级导航共用一条轨道，溢出控件对同一分段轨道翻页，确保选中标记始终对齐。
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
  const destination = useRef<number | undefined>(undefined)
  const [edges, setEdges] = useState({ overflow: false, first: true, last: true })
  const selected = options.findIndex(([key]) => key === value)
  const signature = options.map(([key]) => key).join('|')
  const previousPage = en ? 'Previous page' : '上一页'
  const nextPage = en ? 'Next page' : '下一页'

  function updateEdges() {
    const row = viewport.current
    if (!row) return
    if (destination.current !== undefined && Math.abs(destination.current - row.scrollLeft) <= 1)
      destination.current = undefined
    // 轨道内容能放入整行后箭头须释放占位。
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
    // 平滑滚动首帧的实际位置可能还在边界。同向累加目标，反向从眼前的位置立即折返。
    const current = row.scrollLeft
    const pending = destination.current ?? current
    const from = (pending - current) * direction > 0 ? pending : current
    const end = row.scrollWidth - row.clientWidth
    const left = Math.min(end, Math.max(0, from + direction * Math.max(80, row.clientWidth * 0.78)))
    const settled = Math.abs(left - current) <= 1
    destination.current = settled ? undefined : left
    row.scrollTo({ left, behavior: settled ? 'instant' : 'auto' })
  }

  useLayoutEffect(() => {
    const row = viewport.current!
    const track = row.firstElementChild!
    const reveal = () => {
      destination.current = undefined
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
    const reset = () => { destination.current = undefined }
    const detach = wheelSteps(row, direction => {
      if (!edges.overflow) return false
      const pending = destination.current ?? row.scrollLeft
      return direction < 0
        ? Math.max(row.scrollLeft, pending) > 1
        : Math.min(row.scrollLeft, pending) < row.scrollWidth - row.clientWidth - 1
    }, page)
    row.addEventListener('scrollend', reset)
    return () => {
      row.removeEventListener('scrollend', reset)
      detach()
    }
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
