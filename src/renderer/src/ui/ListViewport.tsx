import { createElement, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type HTMLAttributes, type Ref } from 'react'
import { advanceScroll } from '../../../core/componentMotion'
import { Btn } from './Btn'
import { createIcon } from './createIcon'
import backToTop from '../../../../resources/icon/action/backToTop.svg?inline'
import { Reveal } from './Disclosure'
import { listInsets } from './listInsets'
import './listViewport.css'

const Icon = createIcon({ backToTop })

type Tag = 'div' | 'main' | 'nav' | 'aside' | 'section' | 'ol' | 'ul' | 'article'
type Props<T extends Tag> = HTMLAttributes<HTMLElementTagNameMap[T]> & {
  as?: T
  ref?: Ref<HTMLElementTagNameMap[T]>
  en: boolean
  enabled?: boolean
  sideDock?: boolean
  /** 虚拟列表在恢复滚动位置前同步更新末行占位。 */
  contentHeight?: number
  onReturn?: () => void
}

// 保留原滚动节点和子项，以支持虚拟行、吸顶标题、滚动恢复及无障碍网格。按钮作为锚定的同级节点。
export function ListViewport<T extends Tag = 'div'>({
  as, en, enabled = true, sideDock = false, contentHeight, onReturn, ref, style, ...props
}: Props<T>) {
  const anchorName = '--list-' + useId()
  const viewport = useRef<HTMLElementTagNameMap[T]>(null)
  const shown = useRef(false)
  const anchor = useRef<HTMLDivElement>(null)
  const jump = useRef<() => void>(undefined)
  const [visible, show] = useState(false)
  useImperativeHandle(ref, () => viewport.current!, [as])

  useLayoutEffect(() => {
    const list = viewport.current!
    const host = anchor.current!
    // 抽屉和对话框拥有独立滚动范围，回顶不能越过它们去滚动背景页面。
    const outer = list.parentElement?.closest<HTMLElement>(
      '.content, .hist-page, .queue-full, [data-list-viewport], .reveal-overlay, [role="dialog"], dialog'
    )
    const parent = outer?.hasAttribute('data-list-viewport') ? outer : null
    let distance = 0
    let clearance = 0
    let scrollable = false
    let animation: AbortController | undefined
    function update() {
      let y = list.scrollTop
      let end = list.scrollHeight - list.clientHeight
      // 只有长列表需要末行下的停靠区，判断长度时排除该区域，避免筛选后残留空白。
      const hasSpace = list.hasAttribute('data-return-space')
      const needsSpace = scrollable && distance > 0 && end - (hasSpace ? clearance : 0) >= distance
      if (needsSpace !== hasSpace) {
        list.toggleAttribute('data-return-space', needsSpace)
        const atEnd = end > 0 && y >= end - 1
        end = list.scrollHeight - list.clientHeight
        if (needsSpace && atEnd) list.scrollTop = end
        y = list.scrollTop
      }
      // 使用不同阈值，避免小幅反向滚动时控件闪烁。
      const returning = animation && !animation.signal.aborted
      const threshold = returning ? 40 : distance * (shown.current ? 0.55 : 1)
      const next = needsSpace && y >= threshold
      if (next !== shown.current) {
        if (!next && host.contains(document.activeElement)) list.focus({ preventScroll: true })
        shown.current = next
        show(next)
      }
      if (shown.current) host.style.setProperty('--read', Math.min(1, y / end).toFixed(3) + 'turn')
    }
    function measure() {
      const { height, dock, size, space, overflow, gap, paddingEnd } = listInsets(list)
      // 窄窗改由外层滚动时，原先的内栏不再显示按钮或预留末行空间。
      scrollable = enabled && (overflow === 'auto' || overflow === 'scroll')
      // 矮封面墙从侧边留位，保持虚拟列表末行的滚动终点不变。
      const reserve = sideDock ? Math.max(size + 12, space) : space
      // 回顶按钮与滚动内容边界保持固定间距。底部留位只负责末行和焦点，不再改变横向停靠，避免窄列和普通列的按钮贴边程度不同。
      const gutter = list.offsetWidth - list.clientWidth
      const edgeGap = gutter + 8
      let inset = sideDock ? -(reserve + size) / 2 : Math.min(16, edgeGap, Math.max(0, (list.offsetWidth - size) / 2))
      if (parent) {
        const bounds = listInsets(parent)
        if (bounds.overflow === 'auto' || bounds.overflow === 'scroll') {
          // 内层末项和按钮须能一起进入外层视口。两个按钮靠右停放时沿水平方向错开。
          list.style.setProperty('--list-limit', Math.max(0, bounds.height) + 'px')
          const gapRight = parent.getBoundingClientRect().right - list.getBoundingClientRect().right
          if (!sideDock) inset += Math.min(Math.max(0, list.clientWidth - size - inset), Math.max(0, bounds.size + 8 - gapRight))
        } else list.style.removeProperty('--list-limit')
      }
      clearance = sideDock ? 0 : space + gap
      // 一小段滚动后即可返回，大窗口不必先滚满一屏。
      distance = height > space ? Math.min(144, Math.max(48, height / 3)) : 0
      list.style.setProperty('--return-space', reserve + 'px')
      list.style.setProperty('--return-gutter', gutter + 'px')
      // 表单控件靠右对齐。扣除滚动条和已有内边距，只为按钮与焦点环补足剩余宽度。
      const inline = Math.max(0, inset + size + 4 - gutter - paddingEnd)
      list.style.setProperty('--return-inline', inline + 'px')
      host.style.setProperty('--return-size', size + 'px')
      host.style.setProperty('--return-inset', inset + 'px')
      host.style.setProperty('--clearance', dock + (reserve - size) / 2 + 'px')
      update()
    }
    jump.current = () => {
      animation?.abort()
      // 矮窗口下页面也可能将工具栏滚出视口。
      const targets: HTMLElement[] = [list]
      if (outer?.matches('.content, .hist-page, .queue-full') && outer.scrollTop > 0) targets.push(outer)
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
      list.setAttribute('data-returning', '')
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
      signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame)
        list.removeAttribute('data-returning')
      })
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
      if (parent) resize.observe(parent)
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
  }, [as, enabled, sideDock, contentHeight])

  return (
    <>
      {createElement(as ?? 'div', {
        tabIndex: -1, ...props, ref: viewport, style: { ...style, anchorName },
        'data-list-viewport': '', 'data-return-side': sideDock || undefined
      })}
      <div ref={anchor} className="list-return" style={{ positionAnchor: anchorName }}>
        <Reveal mode="overlay">
          {visible && (
            <Btn
              type="button"
              cls="back-to-top"
              title={en ? 'Back to top' : '回到顶部'}
              click={() => {
                onReturn?.()
                jump.current?.()
              }}
            >
              <Icon name="backToTop" size={20} />
            </Btn>
          )}
        </Reveal>
      </div>
    </>
  )
}
