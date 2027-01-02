import { createElement, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type HTMLAttributes, type Ref } from 'react'
import { advanceScroll } from '../../../core/componentMotion'
import { canScrollVertically, forwardedWheel, verticalWheel, wheelPixels } from '../lib/wheel'
import { Btn } from './Btn'
import { createIcon } from './createIcon'
import backToTop from '../../../../resources/icon/action/backToTop.svg?inline'
import { Reveal } from './Disclosure'
import { listInsets, returnOverlap, returnPlacement } from './listInsets'
import './listViewport.css'

const Icon = createIcon({ backToTop })

type Tag = 'div' | 'main' | 'nav' | 'aside' | 'section' | 'ol' | 'ul' | 'article'
type Props<T extends Tag> = HTMLAttributes<HTMLElementTagNameMap[T]> & {
  as?: T
  ref?: Ref<HTMLElementTagNameMap[T]>
  en: boolean
  enabled?: boolean
  /** 标题复用原图标，工具栏复用列表外的操作位，两者均不占用滚动区。 */
  returnDock?: 'side' | 'header' | 'toolbar'
  /** 虚拟列表在恢复滚动位置前同步更新末行占位。 */
  contentHeight?: number
  /** 列表和回顶停靠位共用，手动滚动时中断分区定位或跟随播放。 */
  onManualScroll?: () => void
  onReturn?: () => void
}

// 保留原滚动节点和子项，以支持虚拟行、吸顶标题、滚动恢复及无障碍网格。按钮作为锚定的同级节点。
export function ListViewport<T extends Tag = 'div'>({
  as, en, enabled = true, returnDock, contentHeight, onManualScroll, onReturn, ref, style, ...props
}: Props<T>) {
  const anchorName = '--list-' + useId()
  const viewport = useRef<HTMLElementTagNameMap[T]>(null)
  const shown = useRef(false)
  const anchor = useRef<HTMLDivElement>(null)
  const jump = useRef<() => void>(undefined)
  const refresh = useRef<() => void>(undefined)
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
    const inHeader = returnDock === 'header' || returnDock === 'toolbar'
    const page = !inHeader && outer?.matches('.content, .hist-page, .queue-full') ? outer : null
    // 抽屉只接管自身滚动，但外层滚动会改变抽屉与播放栏的相交高度。
    const scrollFrame = page ?? (!inHeader && outer?.matches('.reveal-overlay')
      ? outer.closest('.content, .hist-page, .queue-full') : null)
    let distance = 0
    let clearance = 0
    let scrollable = false
    let fits = false
    let animation: AbortController | undefined
    function update() {
      let y = list.scrollTop
      let end = list.scrollHeight - list.clientHeight
      // 只有长列表需要末行下的停靠区，判断长度时排除该区域，避免筛选后残留空白。
      const hasSpace = list.hasAttribute('data-return-space')
      // 标题内的按钮不遮挡内容。只剩一行可滚动时，触底仍能回顶，留出分数缩放的取整误差。
      const trigger = inHeader && end >= 40 ? Math.min(distance, end - 1) : distance
      const needsSpace = scrollable && trigger > 0 && end - (hasSpace ? clearance : 0) >= trigger
      if (needsSpace !== hasSpace) {
        list.toggleAttribute('data-return-space', needsSpace)
        const atEnd = end > 0 && y >= end - 1
        end = list.scrollHeight - list.clientHeight
        if (needsSpace && atEnd) list.scrollTop = end
        y = list.scrollTop
      }
      // 使用不同阈值，避免小幅反向滚动时控件闪烁。
      const returning = animation && !animation.signal.aborted
      const threshold = returning ? 40 : trigger * (shown.current ? 0.55 : 1)
      const next = needsSpace && fits && y >= threshold
      if (next !== shown.current) {
        if (!next && host.contains(document.activeElement)) list.focus({ preventScroll: true })
        shown.current = next
        show(next)
      }
      if (shown.current) host.style.setProperty('--read', Math.min(1, y / end).toFixed(3) + 'turn')
    }
    function measure() {
      const bounds = listInsets(list)
      const { height, size, overflow, gap } = bounds
      const covered = bounds.dock > 0 ? returnOverlap(list) : 0
      const placement = returnPlacement(list, parent, bounds, covered)
      const { tail } = placement
      // 窗口变窄后滚动权可能换层，不能把仅负责裁切的对话框当作接力滚动区。
      list.toggleAttribute('data-list-nested', !!parent && /^(auto|scroll)$/.test(getComputedStyle(parent).overflowY))
      // 窄窗改由外层滚动时，原先的内栏不再显示按钮或预留末行空间。
      scrollable = enabled && (overflow === 'auto' || overflow === 'scroll')
      clearance = tail ? tail + gap : 0
      // 标题按钮不覆盖行，即使只显示一行也能回顶。其余列表按实际可见高度显示，避免遮挡变化引发反复换行。
      const minHeight = inHeader ? 1 : size + 8
      fits = list.clientHeight - covered >= minHeight
      distance = list.clientHeight >= minHeight && list.clientWidth >= size
        ? Math.min(144, Math.max(48, height / 3)) : 0
      list.toggleAttribute('data-return-short', bounds.short)
      if (placement.limit === null) list.style.removeProperty('--list-limit')
      else list.style.setProperty('--list-limit', placement.limit + 'px')
      list.style.setProperty('--return-space', placement.reserve + 'px')
      list.style.setProperty('--return-inline', placement.inline + 'px')
      list.toggleAttribute('data-return-tail', tail > 0)
      list.style.setProperty('--return-tail', tail + 'px')
      list.style.setProperty('--return-size', size + 'px')
      host.style.setProperty('--return-size', size + 'px')
      host.style.setProperty('--return-inset', placement.inset + 'px')
      host.style.setProperty('--clearance', placement.clearance + 'px')
      update()
    }
    jump.current = () => {
      animation?.abort()
      // 矮窗口下页面也可能将工具栏滚出视口。
      const targets: HTMLElement[] = [list]
      if (page && page.scrollTop > 0) targets.push(page)
      const motion = matchMedia('(prefers-reduced-motion: reduce)')
      const reduced = () => motion.matches || !!list.closest('.reduce, .still-lists')
      if (reduced()) {
        for (const el of targets) el.scrollTop = 0
        update()
        return
      }
      const entries = targets.map(el => ({
        el, last: el.scrollTop, state: { position: el.scrollTop, destination: 0, velocity: 0 }
      }))
      list.setAttribute('data-returning', '')
      let stamp = performance.now()
      const run = new AbortController()
      animation = run
      const stop = () => run.abort()
      const { signal } = run
      for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown', 'blur'])
        window.addEventListener(event, stop, { signal, capture: event !== 'blur', passive: true })
      function tick(now: number) {
        if (!list.clientHeight) return stop()
        for (const item of entries) {
          const { el, last } = item
          const top = el.scrollTop
          if (Math.abs(top - last) <= 1) continue
          // 删除行或扩大窗口会把滚动位置压到新的末端。沿新位置继续，不能在撤销后跳回旧轨迹。
          // 其他位置变化来自滚动条、路由或虚拟定位，交还滚动权。
          if (top >= last || Math.abs(el.scrollHeight - el.clientHeight - top) > 1) return stop()
          item.state.position = top
          item.state.velocity = 0
        }
        const dt = Math.max(0, now - stamp) / 1000
        stamp = now
        const instant = reduced()
        for (const item of entries) {
          item.state = advanceScroll(item.state, dt, item.state.position)
          const y = item.state.position
          item.el.scrollTop = instant || y < 1 ? 0 : y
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
    const scroll = forwardedWheel(list)
    function wheel(event: WheelEvent) {
      if (!verticalWheel(event)) return
      // 按钮与列表是兄弟节点，边界也要沿用列表本身的滚动方向。
      if (list.hasAttribute('data-list-nested') && !canScrollVertically(list, event.deltaY)) return
      event.preventDefault()
      scroll(wheelPixels(event, list.clientHeight))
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
    // 显隐或滚动方式切换时，稳定滚动条可能使内容尺寸保持不变。忽略自身写入的布局变量。
    let overflowY = list.style.overflowY
    const main = list.closest('.library-wrap')?.closest('main')
    const children = new MutationObserver(records => {
      if (records.some(record => record.type === 'childList' && record.target === list)) observe()
      if (overflowY !== list.style.overflowY || records.some(record => record.target === main || record.attributeName !== 'style')) {
        overflowY = list.style.overflowY
        measure()
      }
    })
    children.observe(list, { childList: true, attributes: true, attributeFilter: ['class', 'style'] })
    if (parent) children.observe(parent, { attributeFilter: ['data-return-space', 'data-return-dock', 'class'] })
    // 播放栏抬升、引导条收起时滚动容器的外框尺寸可能不变。
    if (main) children.observe(main, { attributeFilter: ['style'], childList: true })
    observe()
    // 缩窗后整个列表可能随外层页面移出播放栏，列表本身的尺寸没有变化。
    scrollFrame?.addEventListener('scroll', measure, { passive: true })
    list.addEventListener('scroll', update, { passive: true })
    host.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('resize', measure)
    refresh.current = measure
    measure()
    return () => {
      animation?.abort()
      jump.current = undefined
      refresh.current = undefined
      children.disconnect()
      resize.disconnect()
      scrollFrame?.removeEventListener('scroll', measure)
      list.removeEventListener('scroll', update)
      list.removeAttribute('data-list-nested')
      host.removeEventListener('wheel', wheel)
      window.removeEventListener('resize', measure)
    }
  }, [as, enabled, returnDock])

  // 虚拟行增删需要同步更新占位，但不能拆掉正在执行的回顶和滚轮监听。
  useLayoutEffect(() => {
    if (contentHeight !== undefined) refresh.current?.()
  }, [contentHeight])

  return (
    <>
      {createElement(as ?? 'div', {
        tabIndex: -1, onWheelCapture: onManualScroll, ...props, ref: viewport, style: { ...style, anchorName },
        'data-list-viewport': '', 'data-return-dock': returnDock
      })}
      <div ref={anchor} className="list-return" style={{ positionAnchor: returnDock === 'toolbar' ? 'var(--return-anchor, --list-toolbar)' : anchorName }} onWheelCapture={onManualScroll}>
        <Reveal mode="overlay">
          {visible && (
            <Btn
              type="button"
              cls="back-to-top"
              title={en ? 'Back to top' : '回到顶部'}
              click={() => {
                onManualScroll?.()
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
