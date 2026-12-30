import { useCallback, useEffect, useEffectEvent, useState, type SetStateAction } from 'react'
import { advanceScroll, scrollByStep, type ScrollState } from '../../../core/componentMotion'
import { createPickerHighlight } from '../ui/pickerHighlight'
import { watchTextareaResize } from '../ui/textareaMotion'

const previewExit = 'lightmusic-preview-exit'

// 键盘滚动时 Chromium 会保留静止指针处的悬停。仅输入方式切换时更新临时填色，实际选择、
// 焦点轮廓和播放曲目独立维护。
export function useInputModality(host: Window = window) {
  useEffect(() => {
    // 画中画渲染于独立文档，指针离开和键盘事件不会冒泡至主窗口。
    const root = host.document.documentElement
    const stopTextareas = host === window ? watchTextareaResize() : undefined
    let picker: HTMLSelectElement | null = null
    const highlight = host === window ? createPickerHighlight() : undefined
    const floating = host === window && (host.location.hash === '#desktop' || host.location.hash === '#mini')
    let keys = false
    let syntheticExit = false
    let pendingExit = 0
    let dismissal: MutationObserver | undefined
    function clearReturn() {
      dismissal?.disconnect()
      dismissal = undefined
      if (pendingExit) host.clearTimeout(pendingExit)
      pendingExit = 0
    }
    function pointer(e?: Event) {
      syntheticExit = false
      clearReturn()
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
    function keepHint() {
      clearReturn()
      pendingExit = host.setTimeout(() => {
        pendingExit = 0
        if (syntheticExit && !root.matches(':hover')) {
          pointer()
          // 临时键盘提示可能晚于工具栏的移出检查结束。指针仍在窗外时，再通知预览收起。
          host.dispatchEvent(new Event(previewExit))
        }
      }, 450)
    }
    function leave(e: PointerEvent) {
      // 收起工具栏时原生窗口会同步缩小，Chromium 可能把边界改变报告为无位移的移出。
      // 给启动按钮留出退场期间的键盘提示。真实移动、按下及后续按键始终优先。
      const boundary = floating && e.clientX === -1 && e.clientY === -1 && !e.movementX && !e.movementY
      if (!boundary || !keys || !pendingExit) pointer(e)
      syntheticExit = boundary
    }
    function key(e: KeyboardEvent) {
      if (floating && !e.isComposing) {
        clearReturn()
        const layer = e.key === 'Escape' && root.querySelector('.desk-choices, .mini-drawer')?.closest('.popup-layer')
        if (layer && layer.parentElement) {
          // 原生边界可能在 Esc 之前移走，之后直接移出不会再触发第二次离开。
          // 从弹层实际卸载时算起给用户看清焦点的时间，兼容关闭动画和慢帧。
          dismissal = new MutationObserver(() => {
            if (layer.isConnected) return
            keepHint()
          })
          dismissal.observe(layer.parentElement, { childList: true })
          // 编辑框消费 Esc 时弹层不会卸载。
          pendingExit = host.setTimeout(clearReturn, 1500)
        } else {
          syntheticExit = false
          keepHint()
        }
      }
      if (!keys && !e.isComposing && /^(Arrow(Down|Up|Left|Right)|Home|End|Page(Up|Down)|Tab|Enter|Escape| )$/.test(e.key)) {
        keys = true
        root.setAttribute('data-list-keys', '')
      }
      if (!highlight) return
      const select = e.target instanceof Element ? e.target.closest('select') : null
      // 单独按修饰键不移动选择器，真正开始导航或键入查找前保留指针预览。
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
    // 直接离开紧凑窗口或在 Folia 沙箱内移动时本文档不会收到指针移动事件。
    root.addEventListener('pointerleave', leave)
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
      root.removeEventListener('pointerleave', leave)
      host.removeEventListener('folia-pointer', pointer)
      host.removeEventListener('wheel', pointer, true)
    }
  }, [host])
}

function watchPreviewExit(reset: () => void, signal: AbortSignal) {
  window.addEventListener('blur', reset, { signal })
  window.addEventListener(previewExit, reset, { signal })
  window.addEventListener('pointercancel', reset, { signal, capture: true })
  document.documentElement.addEventListener('pointerleave', reset, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset()
  }, { signal })
}

// 切换窗口后悬停可能持续到下次移动。分别跟踪指针和键盘状态，包括未再次触发进入事件就回到同一元素的情况。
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

// 捕获取消或其他窗口接管时可能没有离开事件，也须结束临时预览。保留真实焦点和键盘选择。
export function usePreviewExit(enabled: boolean, clear: () => void) {
  const reset = useEffectEvent(clear)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    watchPreviewExit(reset, controller.signal)
    return () => controller.abort()
  }, [enabled])
}

// 部分裁切的结果已位于指针下，悬停时滚动会移走列表，反向时尤为明显。
export function useResultSelection(initial = 0) {
  // 预览可以更改回车目标，但不能覆盖上次键盘选择，也不能在指针离开时滚回列表。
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
      // 滚动会让新的结果出现在静止指针下，键盘定位不能误选该项。
      onPointerEnter: () => {
        if (hovered) setPreview(index)
      }
    }
  }
  return { selection: preview ?? cursor.index, cursor, select, pointerProps, hovered, clearPreview }
}

// 直接使用高精度增量。滚轮每格按配置推进，仅同向时累加上次目标。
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
      // 长文本编辑器自行处理滚动边界，内容已完整显示的输入框仍应允许外层页面滚动。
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
      // 遇到内层原生列表就把滚动链交给浏览器，不能越过字体、日志等列表直接滚动外层表单。
      const smooth = '.lyric-scroll,.scroll,.pref-page,.body,.jobs,aside,.pref-grid nav'
      const el = e.target.closest<HTMLElement>(smooth + ',[data-list-viewport]')
      if (!el?.matches(smooth) || el.hasAttribute('data-list-nested') || el.scrollHeight <= el.clientHeight)
        return stop()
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
