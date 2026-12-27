import { useEffect, useState, type SetStateAction } from 'react'
import { advanceScroll, scrollByStep, type ScrollState } from '../../../core/componentMotion'
import { createPickerHighlight } from '../ui/pickerHighlight'
import { watchTextareaResize } from '../ui/textareaMotion'

// Chromium leaves :hover on the stationary pointer during keyboard scrolling.
// Switch transient row and button fills once per input change. Keep actual selections,
// focus outlines and the playing track independent of the input method.
export function useInputModality() {
  useEffect(() => {
    const stopTextareas = watchTextareaResize()
    let picker: HTMLSelectElement | null = null
    const highlight = createPickerHighlight()
    let keys = false
    function pointer(e?: Event) {
      if (keys) {
        keys = false
        document.documentElement.removeAttribute('data-list-keys')
      }
      picker?.removeAttribute('data-picker-keys')
      picker = null
      if (e?.type === 'pointermove' && e instanceof PointerEvent && e.pointerType !== 'touch')
        highlight.move(e.target)
      else highlight.clear()
    }
    function key(e: KeyboardEvent) {
      if (!keys && !e.isComposing && /^(Arrow(Down|Up|Left|Right)|Home|End|Page(Up|Down)|Tab|Enter|Escape| )$/.test(e.key)) {
        keys = true
        document.documentElement.setAttribute('data-list-keys', '')
      }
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
    // A direct exit from a compact window or a move inside the sandboxed
    // Folia frame does not send a pointermove to this document.
    document.documentElement.addEventListener('pointerleave', pointer)
    window.addEventListener('folia-pointer', pointer)
    window.addEventListener('wheel', pointer, true)
    return () => {
      stopTextareas()
      pointer()
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', highlight.clear)
      window.removeEventListener('pointercancel', highlight.clear, true)
      window.removeEventListener('pointerdown', pointer, true)
      window.removeEventListener('pointermove', pointer, true)
      document.documentElement.removeEventListener('pointerleave', pointer)
      window.removeEventListener('folia-pointer', pointer)
      window.removeEventListener('wheel', pointer, true)
    }
  }, [])
}

// A partly clipped result is already under the pointer. Scrolling it into
// view on hover moves the list underneath the cursor, especially on reversal.
export function useResultSelection(initial = 0) {
  const [selection, setSelection] = useState(initial)
  const [hovered, setHovered] = useState(false)
  function select(next: SetStateAction<number>) {
    setHovered(false)
    setSelection(next)
  }
  function hover(index: number) {
    setHovered(true)
    setSelection(index)
  }
  function pointerProps(index: number) {
    return {
      onPointerMove: (e: React.PointerEvent) => {
        if (e.pointerType !== 'touch') hover(index)
      },
      // Scrolling can move another result under a stationary pointer.
      // A keyboard reveal must never select that result.
      onPointerEnter: () => {
        if (hovered) hover(index)
      }
    }
  }
  return { selection, select, pointerProps, hovered }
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
      // A long edit owns its scroll boundaries. A field that already fits
      // must still let the surrounding page scroll.
      if (
        e.target instanceof HTMLTextAreaElement &&
        e.target === document.activeElement &&
        !e.ctrlKey && !e.shiftKey && !e.metaKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)
      ) {
        const field = e.target
        const end = field.scrollHeight - field.clientHeight
        if (end > 0 && (e.deltaY < 0 ? field.scrollTop <= 0 : field.scrollTop >= end - 1))
          e.preventDefault()
        return stop()
      }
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
