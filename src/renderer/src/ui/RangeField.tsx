import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { snapValue } from '../../../core/componentMotion'
import { rangeStyle, thumbDiameter } from './rangeStyle'

export function rangePosition(
  e: Pick<PointerEvent<HTMLInputElement>, 'currentTarget' | 'clientX' | 'clientY'>,
  vertical = false
) {
  const r = e.currentTarget.getBoundingClientRect()
  const length = vertical ? r.height : r.width
  const position = vertical ? r.bottom - e.clientY : e.clientX - r.left
  const thumbSize = thumbDiameter()
  return Math.max(0, Math.min(1, (position - thumbSize / 2) / Math.max(1, length - thumbSize)))
}

type RangeProps = {
  label?: string
  labelledBy?: string
  describedBy?: string
  className?: string
  value: number
  min: number
  max: number
  step?: number
  neutral?: number
  resetValue?: number
  disabled?: boolean
  vertical?: boolean
  scale?: readonly number[]
  unit?: string
  active?: (on: boolean) => void
  change: (n: number) => void
  inputRef?: RefObject<HTMLInputElement | null>
  format?: (n: number) => string
  snapDrag?: (n: number, travel: number) => number
}

// The player settings and the sandboxed effect inspector format their own
// readouts, but share one hit area, capture, cancellation and keyboard model.
export function useRangeField({
  label, labelledBy, describedBy, className = 'lm-slider', value, min, max, step = 1,
  neutral, resetValue = neutral, disabled, vertical, scale, unit = '', active, change, inputRef, format, snapDrag
}: RangeProps) {
  const [draft, preview] = useState<number>()
  const drag = useRef<
    { pointer: number; start: number; last: number; sent: number; timer: number } | undefined
  >(undefined)
  const handler = useRef(change)
  handler.current = change
  const local = useRef<HTMLInputElement>(null)
  const el = inputRef ?? local
  const read = (e: PointerEvent<HTMLInputElement>) => {
    const fraction = rangePosition(e, vertical)
    const next = snapValue(min + fraction * (max - min), min, max, step)
    return snapDrag ? snapDrag(next, Math.max(1, e.currentTarget.offsetWidth - thumbDiameter())) : next
  }
  function flush() {
    const d = drag.current
    if (!d) return
    clearTimeout(d.timer)
    d.timer = 0
    if (d.sent !== d.last) {
      d.sent = d.last
      handler.current(d.last)
    }
  }
  function move(n: number) {
    const d = drag.current
    if (!d || n === d.last) return
    d.last = n
    preview(n)
    if (!d.timer) d.timer = window.setTimeout(flush, 32)
  }
  function finish(cancel: boolean) {
    const d = drag.current
    if (!d) return
    if (cancel) d.last = d.start
    flush()
    drag.current = undefined
    preview(undefined)
    if (el.current?.hasPointerCapture(d.pointer)) el.current.releasePointerCapture(d.pointer)
  }
  useEffect(() => {
    const blur = () => finish(true)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('blur', blur)
      if (drag.current) clearTimeout(drag.current.timer)
    }
  }, [])
  const n = draft ?? value
  const displayed = scale?.[Math.round(n)] ?? n
  const fraction = (x: number) => Math.max(0, Math.min(1, (x - min) / (max - min)))
  const field = (
    <input
      ref={el}
      type="range"
      disabled={disabled}
      className={className}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-label={label}
      step={step}
      aria-valuetext={format ? format(displayed) : displayed + unit}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      min={min}
      max={max}
      value={n}
      style={rangeStyle(fraction(n), fraction(neutral ?? min))}
      data-neutral={neutral !== undefined || undefined}
      data-dragging={draft !== undefined || undefined}
      onPointerEnter={() => active?.(true)}
      onFocus={() => active?.(true)}
      onPointerLeave={(e) => {
        if (!drag.current && !e.currentTarget.matches(':focus-visible')) active?.(false)
      }}
      onBlur={() => {
        finish(true)
        active?.(false)
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        e.preventDefault()
        e.currentTarget.focus({ preventScroll: true })
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { pointer: e.pointerId, start: value, last: value, sent: value, timer: 0 }
        preview(value)
        move(read(e))
      }}
      onPointerMove={(e) => {
        if (e.pointerId === drag.current?.pointer) move(read(e))
      }}
      onPointerUp={(e) => {
        if (e.pointerId === drag.current?.pointer) {
          move(read(e))
          finish(false)
        }
      }}
      onPointerCancel={() => finish(true)}
      onLostPointerCapture={() => finish(true)}
      onDoubleClick={() => {
        if (resetValue !== undefined) change(resetValue)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && drag.current) {
          e.preventDefault()
          e.stopPropagation()
          finish(true)
          return
        }
        const steps: Record<string, number> = {
          ArrowUp: 1,
          ArrowRight: 1,
          ArrowLeft: -1,
          ArrowDown: -1,
          PageUp: 10,
          PageDown: -10
        }
        if (e.key in steps || e.key === 'Home' || e.key === 'End') {
          active?.(true)
          e.preventDefault()
          e.stopPropagation()
          if (!drag.current)
            change(
              e.key === 'Home'
                ? min
                : e.key === 'End'
                  ? max
                  : snapValue(value + steps[e.key] * step, min, max, step)
            )
        }
      }}
      onChange={(e) => {
        if (!drag.current) change(+e.currentTarget.value)
      }}
    />
  )
  return { field, displayed }
}
