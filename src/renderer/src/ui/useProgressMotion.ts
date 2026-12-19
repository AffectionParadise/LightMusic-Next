import { nextFrame } from '../../../core/spectrum'
import { useLayoutEffect, useRef, type RefObject } from 'react'

// The audio engine publishes at 25 Hz. Move only the native thumb and its fill
// between confirmed positions. Never extrapolate through a stall or a seek.
export function useProgressMotion(
  input: RefObject<HTMLInputElement | null>,
  session: number,
  position: number,
  total: number,
  enabled: boolean
) {
  const due = useRef(0)
  const last = useRef<{ session: number; position: number; target: number; at: number } | null>(null)
  useLayoutEffect(() => {
    const el = input.current,
      rail = el?.parentElement
    if (!el || !rail) return
    const previous = last.current
    if (!enabled || !total) {
      if (previous) {
        el.valueAsNumber = position
        rail.style.setProperty('--value', String(Math.min(1, Math.max(0, position / (total || 1)))))
        due.current = 0
        last.current = null
      }
      return
    }
    const now = performance.now()
    const next = { session, position, target: position, at: now }
    last.current = next
    if (
      !previous ||
      previous.session !== session ||
      position <= previous.target ||
      position - previous.target > 0.25 ||
      now - previous.at > 150 ||
      document.hidden
    )
      return
    const from = previous.position
    const duration = Math.min(64, Math.max(16, now - previous.at))
    let id = 0
    const paint = (stamp: number) => {
      const t = Math.min(1, Math.max(0, (stamp - now) / duration))
      // The bar is only a few hundred pixels wide. Avoid redundant layout on
      // very fast monitors without capping the rest of the window.
      if (t > 0 && t < 1 && stamp + 0.25 < due.current) {
        id = requestAnimationFrame(paint)
        return
      }
      if (t > 0) due.current = nextFrame(stamp, due.current, 120)
      next.position = from + (position - from) * t
      el.valueAsNumber = next.position
      rail.style.setProperty('--value', String(Math.min(1, Math.max(0, next.position / total))))
      if (t < 1) id = requestAnimationFrame(paint)
    }
    paint(now)
    return () => cancelAnimationFrame(id)
  }, [session, position, total, enabled, input])
}
