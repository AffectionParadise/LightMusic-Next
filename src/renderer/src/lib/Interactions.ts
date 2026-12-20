import { useEffect, useLayoutEffect, useRef } from 'react'
import { advanceScroll, scrollByStep, type ScrollState } from '../../../core/componentMotion'
import { createPickerHighlight } from '../ui/pickerHighlight'

// A single marker stays in the scrolling coordinate system of the menu.
// CSS can retarget a running transition if the user selects another item.
export function useSlidingSelection(key: string | number) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const menu = ref.current
    const selected = menu?.querySelector<HTMLElement>('.nav.selected, button.chosen')
    const marker = menu?.querySelector<HTMLElement>('.slide-mark')
    if (!menu || !selected || !marker) {
      if (menu) delete menu.dataset.placed
      return
    }
    const align = () => {
      if (!selected.offsetHeight) return
      const s = marker.style
      s.transform = 'translate(' + selected.offsetLeft + 'px,' + selected.offsetTop + 'px)'
      s.width = selected.offsetWidth + 'px'
      s.height = selected.offsetHeight + 'px'
      menu.dataset.placed = 'true'
      if (menu.matches('aside')) selected.scrollIntoView({ block: 'nearest' })
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(menu)
    observer.observe(selected)
    return () => observer.disconnect()
  }, [key])
  return ref
}

// A stationary pointer can still match :hover after keyboard navigation.
export function useInputModality() {
  useEffect(() => {
    let picker: HTMLSelectElement | null = null
    const highlight = createPickerHighlight()
    function pointer(e?: PointerEvent | WheelEvent) {
      picker?.removeAttribute('data-picker-keys')
      picker = null
      if (e?.type === 'pointermove' && e instanceof PointerEvent && e.pointerType !== 'touch')
        highlight.move(e.target)
      else highlight.clear()
    }
    function key(e: KeyboardEvent) {
      const select = e.target instanceof Element ? e.target.closest('select') : null
      // Modifiers alone don't move a picker. Leave the pointer preview in
      // place until navigation or type-ahead actually takes over.
      if (select && (e.isComposing || /^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key))) return
      highlight.clear()
      if (select === picker) return
      picker?.removeAttribute('data-picker-keys')
      picker = select
      picker?.setAttribute('data-picker-keys', '')
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', highlight.clear)
    window.addEventListener('pointercancel', highlight.clear, true)
    window.addEventListener('pointerdown', pointer, true)
    window.addEventListener('pointermove', pointer, true)
    window.addEventListener('wheel', pointer, true)
    return () => {
      pointer()
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', highlight.clear)
      window.removeEventListener('pointercancel', highlight.clear, true)
      window.removeEventListener('pointerdown', pointer, true)
      window.removeEventListener('pointermove', pointer, true)
      window.removeEventListener('wheel', pointer, true)
    }
  }, [])
}

// Use high resolution deltas directly. A wheel notch advances the configured
// distance and accumulates with the previous destination only in the same direction.
export function useScrollMotion(step: number, reduced: boolean) {
  useEffect(() => {
    let target: HTMLElement | undefined,
      state: ScrollState | undefined,
      frame = 0,
      stamp = 0,
      last = 0
    function stop() {
      cancelAnimationFrame(frame)
      frame = 0
      state = undefined
      target = undefined
    }
    function tick(now: number) {
      if (
        !target?.isConnected ||
        !state ||
        target.dataset.following ||
        Math.abs(target.scrollTop - last) > 1
      )
        return stop()
      state = advanceScroll(
        state,
        Math.max(0, (now - stamp) / 1000),
        target.scrollHeight - target.clientHeight
      )
      stamp = now
      target.scrollTop = state.position
      last = target.scrollTop
      if (state.position === state.destination) stop()
      else frame = requestAnimationFrame(tick)
    }
    function wheel(e: WheelEvent) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.shiftKey ||
        e.deltaX ||
        !e.deltaY ||
        (!e.deltaMode && Math.abs(e.deltaY) < 40) ||
        !(e.target instanceof Element) ||
        e.target.closest('select,textarea,input[type="number"],.popup-menu')
      )
        return stop()
      const el = e.target.closest<HTMLElement>(
        '.lyric-scroll,.scroll,.pref-page,.body,.jobs,aside,.pref-grid nav'
      )
      if (!el || el.scrollHeight <= el.clientHeight) return stop()
      e.preventDefault()
      if (target !== el || Math.abs(el.scrollTop - last) > 1) stop()
      const preview = el.matches('.pref-page') && el.querySelector<HTMLElement>('.desk-preview')
      const distance = preview
        ? Math.min(step, Math.max(40, el.clientHeight - preview.offsetHeight - 44))
        : step
      const next = scrollByStep(
        state,
        el.scrollTop,
        Math.sign(e.deltaY) * distance,
        el.scrollHeight - el.clientHeight
      )
      if (reduced) {
        el.scrollTop = next.destination
        return
      }
      target = el
      last = el.scrollTop
      state = next
      if (!frame) {
        stamp = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('pointerdown', stop, true)
    window.addEventListener('keydown', stop, true)
    return () => {
      stop()
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('pointerdown', stop, true)
      window.removeEventListener('keydown', stop, true)
    }
  }, [step, reduced])
}
