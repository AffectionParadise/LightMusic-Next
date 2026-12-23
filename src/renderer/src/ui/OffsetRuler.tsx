import { useEffect, useRef } from 'react'
import './offsetRuler.css'

const limit = 60_000
const clamp = (ms: number) => Math.round(Math.max(-limit, Math.min(limit, ms)))

/** Milliseconds. Dragging the scale to the left brings later time marks to the needle. */
export function OffsetRuler({
  value,
  change,
  en
}: {
  value: number
  change: (ms: number) => void
  en: boolean
}) {
  const element = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; x: number; ms: number } | null>(null)
  const current = useRef(value)
  current.current = value
  const changeRef = useRef(change)
  changeRef.current = change
  function move(next: number) {
    const result = clamp(next)
    if (current.current === result) return
    current.current = result
    changeRef.current(result)
  }
  useEffect(() => {
    const ruler = element.current!
    function adjust(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || drag.current || !ruler.matches(':focus')) return
      const delta = e.deltaY || e.deltaX
      if (!delta) return
      e.preventDefault()
      move(current.current - Math.sign(delta) * (e.shiftKey ? 10 : 1))
    }
    ruler.addEventListener('wheel', adjust, { passive: false })
    return () => ruler.removeEventListener('wheel', adjust)
  }, [])
  const hint = en
    ? 'Drag or focus to use wheel and arrows. Shift for 10 ms, Page Up/Down for 100 ms.'
    : '拖动标尺，或聚焦后用滚轮和方向键调整。按住 Shift 每次 10 ms，翻页键每次 100 ms。'
  const center = Math.round(value / 100) * 100
  return (
    <div
      className="offset-ruler"
      ref={element}
      role="slider"
      tabIndex={0}
      aria-label={en ? 'Offset ruler' : '毫秒标尺'}
      aria-valuemin={-limit}
      aria-valuemax={limit}
      aria-valuenow={value}
      aria-valuetext={value + ' ms'}
      data-tip={hint}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return
        e.currentTarget.focus({ preventScroll: true })
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { pointer: e.pointerId, x: e.clientX, ms: current.current }
      }}
      onPointerMove={(e) => {
        const start = drag.current
        if (!start || start.pointer !== e.pointerId) return
        move(start.ms + start.x - e.clientX)
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 10 : 1
        const offset = (
          {
            ArrowLeft: -step,
            ArrowRight: step,
            ArrowUp: step,
            ArrowDown: -step,
            PageUp: 100,
            PageDown: -100,
            Home: -limit - current.current,
            End: limit - current.current
          } as Record<string, number>
        )[e.key]
        if (typeof offset !== 'number' || e.ctrlKey || e.altKey || e.metaKey) return
        e.preventDefault()
        e.stopPropagation()
        move(current.current + offset)
      }}
    >
      <div aria-hidden>
        {Array.from({ length: 17 }, (_, i) => center + (i - 8) * 100)
          .filter((ms) => Math.abs(ms) <= limit)
          .map((ms) => (
            <span key={ms} style={{ left: 'calc(50% + ' + (ms - value) + 'px)' }}>
              {ms > 0 ? '+' : ''}
              {ms}
            </span>
          ))}
      </div>
    </div>
  )
}
