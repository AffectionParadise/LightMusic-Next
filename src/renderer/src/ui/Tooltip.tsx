import { hintTitles } from './hintTitles'
import { useCallback, useId, useLayoutEffect, useRef } from 'react'
import { parseHintRegions } from '../../../shared/hintRegions'
import { numberDraftForm, validationHint } from './ValidatedForm'
import './tooltip.css'
import {
  type Trigger,
  blocked,
  hoveredTrigger,
  openMenu,
  content,
  triggers,
  pressTargets
} from './hintContent'
import { type Viewport, viewport, position, inView } from './hintLayout'

/** 即使提示关闭也为图标按钮保留永久无障碍名称。 */
export function iconHint(label: string) {
  return { 'aria-label': label, 'data-tip': label }
}

/** 裁切文字增加键盘焦点和与悬停相同的提示。同一标题可能同时在多种尺寸下出现。 */
export function useOverflowHint(text: string) {
  return useCallback((label: HTMLElement | null) => {
    if (!label) return
    // 展宽后立即移除当前节点的 tabindex 会让 Chromium 把焦点交给文档。
    // 先收起提示，等用户离开再退出 Tab 顺序，期间重新变窄则保留入口。
    const release = () => {
      if (!label.hasAttribute('data-tip')) label.removeAttribute('tabindex')
    }
    const observer = new ResizeObserver(() => {
      if (text && (label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1)) {
        label.dataset.tip = text
        label.tabIndex = 0
      } else {
        delete label.dataset.tip
        if (label.ownerDocument.activeElement !== label) release()
      }
    })
    label.addEventListener('blur', release)
    observer.observe(label)
    return () => {
      label.removeEventListener('blur', release)
      observer.disconnect()
    }
  }, [text])
}

// 各文档独立管理计时器、提示和输入方式。仅跟踪当前控件的几何信息及说明。
function connect(tip: HTMLDivElement, firstDelay: () => number) {
  // 视频窗口的传送门有独立视口、焦点和文档节点构造器。
  const document = tip.ownerDocument
  const window = document.defaultView!
  const {
    Element,
    HTMLElement,
    HTMLInputElement,
    HTMLTextAreaElement,
    PointerEvent,
    InputEvent,
    EventTarget
  } = window
  let owner: Trigger | null = null
  let timer = 0,
    warmUntil = 0
  let described: Element | null = null
  let shown = true
  let pointer = false
  let x = -1,
    y = -1,
    blockedAt: [number, number] | null = null
  let frame = 0
  let lastRect: DOMRect | undefined
  let lastView: Viewport | undefined
  let regions = readRegions()
  let originX = 0,
    originY = 0,
    density = 0
  // 跨屏后像素比例可能改变而布局尺寸不变，旧客户区坐标已无法定位指针。
  function stalePoint() {
    return (
      pointer &&
      (originX !== window.screenX ||
        originY !== window.screenY ||
        Math.abs(density - window.devicePixelRatio) > 0.0001)
    )
  }

  function place() {
    if (!owner || tip.hidden) return
    lastRect = owner.getBoundingClientRect()
    lastView = viewport(window)
    if (stalePoint() || !position(tip, lastRect, lastView, regions)) reset()
  }
  const resize = new ResizeObserver(place)
  const changes = new MutationObserver(update)

  function valid(target: Trigger) {
    if (
      !shown ||
      stalePoint() ||
      document.hidden ||
      !target.isConnected ||
      !target.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
      target.closest(blocked) ||
      target.matches('[aria-expanded=true]')
    )
      return false
    if (pointer) return target.contains(document.elementFromPoint(x, y))
    return target.contains(document.activeElement)
  }

  // 变换、虚拟行重用和面板重叠可能在没有滚动或尺寸事件时移动控件，仅跟踪当前可见提示。
  function follow() {
    if (!owner || tip.hidden) return
    if (!valid(owner) || !tip.matches(':popover-open')) return reset()
    if (tip.dataset.kind === 'validation' && !owner.matches(':invalid')) return reset()
    const rect = owner.getBoundingClientRect()
    const view = viewport(window)
    if (!inView(rect, view)) return reset()
    if (
      !lastRect ||
      lastRect.left !== rect.left ||
      lastRect.top !== rect.top ||
      lastRect.width !== rect.width ||
      lastRect.height !== rect.height ||
      !lastView ||
      view.left !== lastView.left ||
      view.top !== lastView.top ||
      view.width !== lastView.width ||
      view.height !== lastView.height ||
      view.density !== lastView.density
    )
      place()
    if (owner) frame = window.requestAnimationFrame(follow)
  }

  function unlink() {
    if (!described) return
    const ids = (described.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== tip.id)
    if (ids.length) described.setAttribute('aria-describedby', ids.join(' '))
    else described.removeAttribute('aria-describedby')
    described = null
  }
  function hide(exit: 'normal' | 'fast' | 'now' = 'normal') {
    window.clearTimeout(timer)
    window.cancelAnimationFrame(frame)
    if (exit === 'now' && tip.dataset.exit !== 'now') tip.dataset.exit = 'now'
    if (!owner) return
    owner = null
    changes.disconnect()
    resize.disconnect()
    lastRect = undefined
    unlink()
    if (tip.hidden) return
    warmUntil = exit === 'now' ? 0 : performance.now() + 360
    tip.dataset.exit = exit
    tip.hidePopover()
    tip.hidden = true
  }
  const { migrateTitle, migrateSvg, disconnectTitles } = hintTitles(document, resumeHint)
  function resumeHint(target: Trigger) {
    if (owner || blockedAt) return
    if (target.matches(':focus-visible')) schedule(target, false)
    else if (target.matches(hoveredTrigger)) {
      const hit = document.elementFromPoint(x, y)
      if (hit && target.contains(hit)) schedule(hit, true)
    }
  }
  function update() {
    if (owner) migrateTitle(owner)
    // 首次停留时小幅入场动画可能仍在运行，尤其迷你模式，待移动稳定后复查悬停和命中。
    if (owner && tip.hidden && stalePoint()) {
      const rect = owner.getBoundingClientRect()
      if (
        Math.abs(density - window.devicePixelRatio) > 0.0001 ||
        Math.abs(originX - window.screenX) >= rect.width ||
        Math.abs(originY - window.screenY) >= rect.height ||
        !owner.matches(hoveredTrigger) ||
        !owner.contains(document.elementFromPoint(x, y))
      )
        return reset()
      originX = window.screenX
      originY = window.screenY
      timer = window.setTimeout(update, 85)
      return
    }
    if (!owner || !valid(owner) || document.querySelector(openMenu) || !content(tip, owner))
      return hide('now')
    // 保留无障碍名称和显式帮助，只补充控件尚未提供的信息。
    unlink()
    const text = owner.dataset.tip?.trim()
    if (
      tip.dataset.kind === 'validation' ||
      (text &&
        !owner.hasAttribute('aria-description') &&
        text !== owner.getAttribute('aria-label') &&
        text !== owner.textContent?.trim())
    ) {
      described = owner
      const ids = described.getAttribute('aria-describedby')
      described.setAttribute('aria-describedby', ids ? ids + ' ' + tip.id : tip.id)
    }
    if (tip.hidden) {
      delete tip.dataset.exit
      tip.hidden = false
      tip.showPopover()
      resize.observe(owner)
      resize.observe(tip)
      frame = window.requestAnimationFrame(follow)
    }
    changes.disconnect()
    changes.observe(owner, {
      attributes: true,
      attributeFilter: [
        'data-tip',
        'data-tip-key',
        'min',
        'max',
        'step',
        'aria-expanded',
        'aria-label',
        'aria-labelledby',
        'aria-description',
        'aria-keyshortcuts'
      ]
    })
    // Folia 开关可在编号不变时更换外部标签语言，仅观察相关标签，不监视整个设置文档。
    for (const id of owner.getAttribute('aria-labelledby')?.split(/\s+/) ?? []) {
      const ref: HTMLElement | null = document.getElementById(id)
      if (ref && ref !== owner && !ref.contains(tip))
        changes.observe(ref, { childList: true, characterData: true, subtree: true })
    }
    place()
  }
  function invalid(event: Event) {
    const field = event.target
    if (!(field instanceof HTMLElement)) return
    // 内嵌控件同样屏蔽 Chromium 原生提示，保留自身校验事件处理和有效性状态。
    event.preventDefault()
    if (!validationHint(field)) return
    if (field !== document.activeElement) {
      // 浏览器提交通常聚焦首个无效字段，同一表单后续无效事件不能移走焦点。
      if (validating() || !field.closest('form:not([novalidate])')) return
      field.focus()
      if (field !== document.activeElement) return
    }
    hide('fast')
    owner = field
    pointer = false
    update()
  }
  function editing(event: Event) {
    const field = event.target
    if (
      field === owner &&
      (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
      !pointer
    )
      reset()
    // 输入停顿后再提示错误，避免负号或中间数字触发闪烁。粘贴或键入修正时取消同一计时器。
    if (
      !(field instanceof HTMLInputElement) ||
      field.type !== 'number' ||
      field !== document.activeElement ||
      (event instanceof InputEvent && event.isComposing) ||
      !validationHint(field)
    )
      return
    hide('fast')
    owner = field
    pointer = false
    timer = window.setTimeout(update, 300)
  }
  // 校验等待期间布局变化可能触发指针和滚动事件，仍由聚焦的无效草稿持有待显示或已显示的提示。
  function validating() {
    return owner && !pointer && owner === document.activeElement && validationHint(owner)
  }
  function point(event: PointerEvent | FocusEvent) {
    const source = event.target
    if (!(source instanceof Element)) return hide()
    // 渲染器可能在插入节点前就设置标题属性。
    if (event.type !== 'pointermove') {
      disconnectTitles()
      migrateSvg(source)
      for (
        let node = source.closest<Trigger>('[title]');
        node;
        node = node.parentElement?.closest<Trigger>('[title]') ?? null
      ) {
        migrateTitle(node)
      }
    }
    if (event instanceof PointerEvent) {
      if (event.pointerType === 'touch' || event.buttons) return hide('now')
      if (validating()) return
      x = event.clientX
      y = event.clientY
      if (blockedAt && x === blockedAt[0] && y === blockedAt[1]) return
      blockedAt = null
    } else if (!source.matches(':focus-visible')) return hide()
    schedule(source, event instanceof PointerEvent)
  }
  function schedule(source: Element, byPointer: boolean) {
    let target =
      byPointer && source instanceof HTMLElement && validationHint(source)
        ? source
        : source.closest<Trigger>(triggers)
    // 保留可编辑数字外层显式设置的范围。
    if (target?.matches('.exact-readout')) target = target.closest<Trigger>('[data-tip]')
    if (!shown || !target || source.closest(blocked) || target.matches('[aria-expanded=true]'))
      return hide()
    if (owner === target && pointer === byPointer) return
    hide('fast')
    owner = target
    pointer = byPointer
    if (pointer) {
      originX = window.screenX
      originY = window.screenY
      density = window.devicePixelRatio
    }
    const delay = !pointer ? 110 : performance.now() < warmUntil ? 85 : validationHint(target) ? 420 : firstDelay()
    timer = window.setTimeout(update, delay)
  }
  function reset() {
    blockedAt = [x, y]
    hide('now')
    warmUntil = 0
  }
  // 点击通过 Tab 聚焦的同一按钮后，Chromium 仍可能保留可见焦点。鼠标移动时不要失焦或抑制键盘焦点。
  let pressedByPointer: Element | undefined
  function clearPress() {
    pressedByPointer?.removeAttribute('data-pointer-focus')
    pressedByPointer = undefined
  }
  function dismiss(event: Event) {
    if (event.type === 'pointerdown') {
      clearPress()
      const active = document.activeElement
      if (active?.matches(pressTargets) && event.target instanceof Element && active.contains(event.target)) {
        pressedByPointer = active
        active.setAttribute('data-pointer-focus', '')
      }
    } else if (['keydown', 'focusout', 'pointercancel', 'blur'].includes(event.type)) clearPress()
    // 新露出的行可能先于滚动事件收到指针经过事件。所有者已为空时也取消上一行的退场。
    if (event.type === 'scroll' && owner) {
      if (validating()) return
      if (event.target instanceof Element) {
        if (!event.target.contains(owner)) return
        // Tab 进入屏外行后先聚焦再自动滚动。保留待显示的键盘提示，已显示的仍关闭。
        if (!pointer && tip.hidden && owner.contains(document.activeElement) &&
          inView(owner.getBoundingClientRect(), event.target.getBoundingClientRect())) return
      }
    }
    // 被动提示不能拦截 Esc 或改变焦点。
    reset()
  }
  function viewportChanged() {
    if (!owner || pointer) return reset()
    // 原生最大化和还原保留焦点，绘制前重定位同一图层，不重启入场动画。
    if (!valid(owner)) return reset()
    place()
  }
  // 显示器移除或主屏切换时未必改变窗口尺寸、缩放或位置。焦点提示跟随锚点，丢弃旧指针命中。
  function readRegions() {
    return parseHintRegions(document.documentElement.dataset.hintRegions)
  }
  const layout = new MutationObserver(() => {
    regions = readRegions()
    viewportChanged()
  })
  layout.observe(document.documentElement, { attributes: true, attributeFilter: ['data-hint-regions'] })
  // 悬停后属性展开或插件仍可设置标题。仅观察该属性，忽略节点插入、歌词、样式和播放时钟。
  const titles = new MutationObserver((records) => {
    for (const { target } of records) {
      if (!(target instanceof HTMLElement || target instanceof window.SVGElement)) continue
      if (!target.isConnected || !target.hasAttribute('title')) continue
      migrateTitle(target)
      resumeHint(target)
    }
  })
  for (const node of document.body.querySelectorAll<Trigger>('[title]')) migrateTitle(node)
  titles.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['title'] })
  const controller = new AbortController()
  const { signal } = controller
  const unsubscribe = window.light?.onMainVisible?.((visible) => {
    shown = visible
    if (!visible) reset()
  })
  if (window.screen instanceof EventTarget)
    window.screen.addEventListener('change', viewportChanged, { signal })
  window.addEventListener('resize', viewportChanged, { signal })
  window.addEventListener('desktop-paused', viewportChanged, { signal })
  window.addEventListener('desktop-changing', viewportChanged, { signal })
  window.visualViewport?.addEventListener('resize', viewportChanged, { signal })
  window.visualViewport?.addEventListener('scroll', viewportChanged, { signal })
  document.addEventListener('pointerover', point, { signal, capture: true })
  document.addEventListener(
    'pointermove',
    (e) => {
      // 键盘焦点打开提示时光标可能停在其他元素上，继续移动未必收到经过事件。无效字段编辑期间始终保留校验反馈。
      if (!pointer && owner && e.target instanceof Element && !owner.contains(e.target) && !validating())
        hide('now')
      if (pointer && owner) {
        x = e.clientX
        y = e.clientY
      }
      if (blockedAt && (e.clientX !== blockedAt[0] || e.clientY !== blockedAt[1])) {
        blockedAt = null
        if (!owner && !e.buttons) point(e)
      }
    },
    { signal, capture: true, passive: true }
  )
  document.addEventListener('focusin', point, { signal, capture: true })
  document.addEventListener('invalid', invalid, { signal, capture: true })
  document.addEventListener('input', editing, { signal, capture: true })
  document.documentElement.addEventListener('pointerleave', () => {
    // 原生窗口还原时可能补发离开事件。键盘和校验提示由焦点持有，失焦时再关闭。
    if (pointer) hide()
  }, { signal })
  window.addEventListener('folia-pointer', () => hide(), { signal })
  for (const event of [
    'pointerdown',
    'pointercancel',
    'keydown',
    'scroll',
    'focusout',
    'blur',
    'dragstart',
    'contextmenu',
    'fullscreenchange',
    'visibilitychange',
    'pagehide'
  ])
    window.addEventListener(event, dismiss, { signal, capture: true })
  return () => {
    unsubscribe?.()
    layout.disconnect()
    titles.disconnect()
    disconnectTitles()
    clearPress()
    controller.abort()
    reset()
  }
}

export function Hints({ delay = 420 }: { delay?: number }) {
  const tip = useRef<HTMLDivElement>(null)
  const id = useId()
  // 更新下一次首次悬停，不重建当前提示、读屏关联或已经开始的延迟。
  const first = useRef(delay)
  useLayoutEffect(() => { first.current = delay }, [delay])
  useLayoutEffect(() => connect(tip.current!, () => first.current), [])
  return (
    <>
      <div ref={tip} role="tooltip" dir="auto" popover="manual" id={id} className="control-hint" hidden />
      <form id={numberDraftForm} hidden noValidate onSubmit={(event) => event.preventDefault()} />
    </>
  )
}
