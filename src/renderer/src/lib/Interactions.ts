import { useCallback, useEffect, useEffectEvent, useState, type SetStateAction } from 'react'
import { advanceScroll, scrollByStep, type ScrollState } from '../../../core/componentMotion'
import { createPickerHighlight } from '../ui/pickerHighlight'
import { watchTextareaResize } from '../ui/textareaMotion'

// Chromium leaves :hover on the stationary pointer during keyboard scrolling.
// Switch transient row and button fills once per input change. Keep actual selections,
// focus outlines and the playing track independent of the input method.
export function useInputModality(host: Window = window) {
  useEffect(() => {
    // Picture-in-picture renders into a different document. Its pointer
    // exits and keyboard events do not bubble into the main window.
    const root = host.document.documentElement
    const stopTextareas = host === window ? watchTextareaResize() : undefined
    let picker: HTMLSelectElement | null = null
    const highlight = host === window ? createPickerHighlight() : undefined
    let keys = false
    function pointer(e?: Event) {
      if (keys) {
        keys = false
        root.removeAttribute('data-list-keys')
      }
      if (!highlight) return
      picker?.removeAttribute('data-picker-keys')
      picker = null
      if (e?.type === 'pointermove' && e instanceof PointerEvent && e.pointerType !== 'touch')
        highlight.move(e.target)
      else highlight.clear()
    }
    function key(e: KeyboardEvent) {
      if (!keys && !e.isComposing && /^(Arrow(Down|Up|Left|Right)|Home|End|Page(Up|Down)|Tab|Enter|Escape| )$/.test(e.key)) {
        keys = true
        root.setAttribute('data-list-keys', '')
      }
      if (!highlight) return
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
    host.addEventListener('keydown', key, true)
    if (highlight) host.addEventListener('blur', highlight.clear)
    host.addEventListener('pointercancel', pointer, true)
    host.addEventListener('pointerdown', pointer, true)
    host.addEventListener('pointermove', pointer, true)
    // A direct exit from a compact window or a move inside the sandboxed
    // Folia frame does not send a pointermove to this document.
    root.addEventListener('pointerleave', pointer)
    host.addEventListener('folia-pointer', pointer)
    host.addEventListener('wheel', pointer, true)
    return () => {
      stopTextareas?.()
      pointer()
      host.removeEventListener('keydown', key, true)
      if (highlight) host.removeEventListener('blur', highlight.clear)
      host.removeEventListener('pointercancel', pointer, true)
      host.removeEventListener('pointerdown', pointer, true)
      host.removeEventListener('pointermove', pointer, true)
      root.removeEventListener('pointerleave', pointer)
      host.removeEventListener('folia-pointer', pointer)
      host.removeEventListener('wheel', pointer, true)
    }
  }, [host])
}

function watchPreviewExit(reset: () => void, signal: AbortSignal) {
  window.addEventListener('blur', reset, { signal })
  window.addEventListener('pointercancel', reset, { signal, capture: true })
  document.documentElement.addEventListener('pointerleave', reset, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset()
  }, { signal })
}

// After a window switch Chromium can still match :hover until the next move.
// Track pointer and keyboard holds independently, including a move that
// returns to the same element without another pointerenter.
export function bindToastPause(node: HTMLElement, hold: (paused: boolean) => void) {
  const controller = new AbortController()
  const options = { signal: controller.signal }
  let pointer = node.matches('html:not([data-stage-pointer]) :hover')
  let focused = node.matches(':focus-within')
  let paused = false
  function sync() {
    const next = pointer || focused
    if (paused === next) return
    paused = next
    hold(paused)
  }
  function enter(event: PointerEvent) {
    if (event.pointerType === 'touch') return
    pointer = true
    sync()
  }
  function leave() {
    pointer = false
    sync()
  }
  watchPreviewExit(leave, options.signal)
  window.addEventListener('folia-pointer', leave, options)
  node.addEventListener('pointerenter', enter, options)
  node.addEventListener('pointermove', enter, options)
  node.addEventListener('pointerleave', leave, options)
  node.addEventListener('focusin', () => {
    focused = true
    sync()
  }, options)
  node.addEventListener('focusout', (event) => {
    focused = event.relatedTarget instanceof Node && node.contains(event.relatedTarget)
    sync()
  }, options)
  sync()
  return () => {
    controller.abort()
    if (paused) hold(false)
  }
}

// Transient previews also need an exit when capture is cancelled or a
// different window takes over without a final pointerleave. Never blur the
// actual control or reset its keyboard selection.
export function usePreviewExit(enabled: boolean, clear: () => void) {
  const reset = useEffectEvent(clear)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    watchPreviewExit(reset, controller.signal)
    return () => controller.abort()
  }, [enabled])
}

// A partly clipped result is already under the pointer. Scrolling it into
// view on hover moves the list underneath the cursor, especially on reversal.
export function useResultSelection(initial = 0) {
  // A preview can change the current Enter target, but it must not replace
  // the last keyboard choice or scroll the list back when the pointer exits.
  const [cursor, setCursor] = useState({ index: initial })
  const [preview, setPreview] = useState<number | null>(null)
  const hovered = preview !== null
  const clearPreview = useCallback(() => setPreview(null), [])
  usePreviewExit(hovered, clearPreview)
  function select(next: SetStateAction<number>) {
    setCursor((before) => ({ index: typeof next === 'function' ? next(preview ?? before.index) : next }))
    clearPreview()
  }
  function pointerProps(index: number) {
    return {
      onPointerMove: (e: React.PointerEvent) => {
        if (e.pointerType !== 'touch') setPreview(index)
      },
      // Scrolling can move another result under a stationary pointer.
      // A keyboard reveal must never select that result.
      onPointerEnter: () => {
        if (hovered) setPreview(index)
      }
    }
  }
  return { selection: preview ?? cursor.index, cursor, select, pointerProps, hovered, clearPreview }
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
