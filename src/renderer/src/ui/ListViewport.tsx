import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentPropsWithRef } from 'react'
import { advanceScroll } from '../../../core/componentMotion'
import { Btn } from './Btn'
import { Icon } from './Controls'
import { Reveal } from './Disclosure'
import { listInsets } from './useBrowsePosition'
import './listViewport.css'

// 保留原滚动节点和子项，以支持虚拟行、吸顶标题、滚动恢复及无障碍网格。按钮作为锚定的同级节点。
export function ListViewport({ en, ref, style, ...props }: ComponentPropsWithRef<'div'> & { en: boolean }) {
  const anchorName = '--list-' + useId()
  const viewport = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const jump = useRef<() => void>(undefined)
  const [visible, show] = useState(false)
  useImperativeHandle(ref, () => viewport.current!, [])

  useLayoutEffect(() => {
    const list = viewport.current!
    const host = anchor.current!
    let distance = 0
    let clearance = 0
    let shown = false
    let animation: AbortController | undefined
    function update() {
      let y = list.scrollTop
      let end = list.scrollHeight - list.clientHeight
      // 只有长列表需要末行下的停靠区，判断长度时排除该区域，避免筛选后残留空白。
      const hasSpace = list.hasAttribute('data-return-space')
      const needsSpace = distance > 0 && end - (hasSpace ? clearance : 0) >= distance
      if (needsSpace !== hasSpace) {
        list.toggleAttribute('data-return-space', needsSpace)
        const atEnd = end > 0 && y >= end - 1
        end = list.scrollHeight - list.clientHeight
        if (needsSpace && atEnd) list.scrollTop = end
        y = list.scrollTop
      }
      // 使用不同阈值，避免小幅反向滚动时控件闪烁。
      const returning = animation && !animation.signal.aborted
      const threshold = returning ? 40 : distance * (shown ? 0.55 : 1)
      const next = needsSpace && y >= threshold
      if (next !== shown) {
        if (!next && host.contains(document.activeElement)) list.focus({ preventScroll: true })
        shown = next
        show(next)
      }
      if (shown) host.style.setProperty('--read', Math.min(1, y / end).toFixed(3) + 'turn')
    }
    function measure() {
      const { height, dock, size, space } = listInsets(list)
      clearance = space
      distance = height > space ? Math.max(96, height * 0.9) : 0
      list.style.setProperty('--return-space', space + 'px')
      host.style.setProperty('--return-size', size + 'px')
      host.style.setProperty('--clearance', dock + (space - size) / 2 + 'px')
      update()
    }
    jump.current = () => {
      animation?.abort()
      // 矮窗口下页面也可能将工具栏滚出视口。
      const outer = list.parentElement?.closest<HTMLElement>('.content, .hist-page, .queue-full')
      const targets: HTMLElement[] = [list]
      if (outer && outer.scrollTop > 0) targets.push(outer)
      const motion = matchMedia('(prefers-reduced-motion: reduce)')
      const reduced = () => motion.matches || !!list.closest('.reduce, .still-lists')
      if (reduced()) {
        for (const el of targets) el.scrollTop = 0
        update()
        return
      }
      const entries = targets.map(el => ({
        el, last: el.scrollTop, initial: { position: el.scrollTop, destination: 0, velocity: 0 }
      }))
      const start = performance.now()
      const run = new AbortController()
      animation = run
      const stop = () => run.abort()
      const { signal } = run
      for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown', 'blur'])
        window.addEventListener(event, stop, { signal, capture: event !== 'blur', passive: true })
      function tick(now: number) {
        // 即使没有滚轮事件，也须响应新路由、虚拟跳转或滚动条拖动。
        if (!list.clientHeight || entries.some(({ el, last }) => Math.abs(el.scrollTop - last) > 1))
          return stop()
        const dt = Math.max(0, now - start) / 1000
        const instant = reduced()
        for (const item of entries) {
          const y = instant ? 0 : advanceScroll(item.initial, dt, item.initial.position).position
          item.el.scrollTop = y < 1 ? 0 : y
          item.last = item.el.scrollTop
        }
        if (entries.some(item => item.last > 0)) frame = requestAnimationFrame(tick)
        else stop()
      }
      let frame = requestAnimationFrame(tick)
      signal.addEventListener('abort', () => cancelAnimationFrame(frame))
    }
    // 浮动按钮位于滚动元素外，将其上的滚轮输入转给当前列表，保留触控板高精度增量。
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY) return
      event.preventDefault()
      list.scrollTop += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientHeight : 1)
    }
    // 筛选和分页可能只替换虚拟占位而不改变视口尺寸。只观察其边界，不监听内部行。
    const resize = new ResizeObserver(measure)
    function observe() {
      resize.disconnect()
      resize.observe(list)
      if (list.firstElementChild) resize.observe(list.firstElementChild)
      if (list.lastElementChild) resize.observe(list.lastElementChild)
    }
    const children = new MutationObserver(observe)
    children.observe(list, { childList: true })
    observe()
    list.addEventListener('scroll', update, { passive: true })
    host.addEventListener('wheel', wheel, { passive: false })
    measure()
    return () => {
      animation?.abort()
      jump.current = undefined
      children.disconnect()
      resize.disconnect()
      list.removeEventListener('scroll', update)
      host.removeEventListener('wheel', wheel)
    }
  }, [])

  return (
    <>
      <div tabIndex={-1} {...props} ref={viewport} style={{ ...style, anchorName }} data-list-viewport="" />
      <div ref={anchor} className="list-return" style={{ positionAnchor: anchorName }}>
        <Reveal mode="overlay">
          {visible && (
            <Btn cls="back-to-top" title={en ? 'Back to top' : '回到顶部'} click={() => jump.current?.()}>
              <Icon name="backToTop" size={20} />
            </Btn>
          )}
        </Reveal>
      </div>
    </>
  )
}
