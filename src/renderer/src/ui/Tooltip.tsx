import { useCallback, useId, useLayoutEffect, useRef } from 'react'
import { hintRegion, parseHintRegions, type Region } from '../../../shared/hintRegions'
import { numberDraftForm, validationHint } from './ValidatedForm'
import './tooltip.css'

type Trigger = HTMLElement | SVGElement

/** Give icon buttons a permanent accessible name, even while the hint is closed. */
export function iconHint(label: string) {
  return { 'aria-label': label, 'data-tip': label }
}

/** Give clipped text a keyboard stop and the same hint as pointer hover.
 * A title can appear in several differently sized places at once. */
export function useOverflowHint(text: string) {
  return useCallback((label: HTMLElement | null) => {
    if (!label) return
    const observer = new ResizeObserver(() => {
      if (text && (label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1)) {
        label.dataset.tip = text
        label.tabIndex = 0
      } else {
        delete label.dataset.tip
        label.removeAttribute('tabindex')
      }
    })
    observer.observe(label)
    return () => observer.disconnect()
  }, [text])
}

const bounded = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))

// A DOMRect and the visual viewport share layout CSS coordinates. Screen
// coordinates are only used to invalidate a hover, never to place a popover.
function viewport(window: Window) {
  const { innerWidth, innerHeight } = window
  const v = window.visualViewport
  const left = v?.offsetLeft ?? 0
  const top = v?.offsetTop ?? 0
  const width = Math.min(v?.width ?? innerWidth, innerWidth - left)
  const height = Math.min(v?.height ?? innerHeight, innerHeight - top)
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    density: window.devicePixelRatio * (v?.scale ?? 1)
  }
}

type Viewport = ReturnType<typeof viewport>

function inView(rect: DOMRect, view: Viewport | DOMRect) {
  return (
    rect.right > view.left && rect.bottom > view.top && rect.left < view.right && rect.top < view.bottom
  )
}

function position(tip: HTMLElement, rect: DOMRect, view: Viewport, regions: Region[] | null) {
  const { innerWidth, innerHeight } = tip.ownerDocument.defaultView!
  if (!inView(rect, view)) return false
  if (regions) {
    const slice = hintRegion(view, rect, regions, innerWidth, innerHeight)
    if (!slice) return false
    view = {
      ...slice,
      width: slice.right - slice.left,
      height: slice.bottom - slice.top,
      density: view.density
    }
  }
  const narrow = view.height <= 96
  const inset = narrow ? 4 : 8,
    gap = 9
  const width = Math.floor(view.width - inset * 2)
  const height = Math.floor(view.height - inset * 2)
  if (width < 48 || height < 24) return false
  const snap = (v: number) => Math.round(v * view.density) / view.density
  const above = rect.top - gap - view.top - inset
  const below = view.bottom - inset - rect.bottom - gap
  const left = rect.left - gap - view.left - inset
  const right = view.right - inset - rect.right - gap
  const across = Math.floor(Math.max(left, right))
  const center = (Math.max(view.left, rect.left) + Math.min(view.right, rect.right)) / 2
  const maxWidth = Math.min(width, narrow ? 240 : 336)
  tip.style.setProperty('--tip-space', maxWidth + 'px')
  tip.style.removeProperty('--tip-lines')
  // offsetWidth is rounded, and getBoundingClientRect includes the entrance
  // transform. Use fractional, untransformed border-box dimensions instead.
  const size = getComputedStyle(tip)
  const fullWidth = parseFloat(size.width),
    fullHeight = parseFloat(size.height)
  let side: 'top' | 'bottom' | 'left' | 'right'
  if (above >= fullHeight) side = 'top'
  else if (below >= fullHeight) side = 'bottom'
  else if (across >= Math.min(64, fullWidth) && (across >= fullWidth || Math.max(above, below) < 64)) {
    side = left > right ? 'left' : 'right'
    if (across < fullWidth) tip.style.setProperty('--tip-space', across + 'px')
  } else side = above > below ? 'top' : 'bottom'

  const room = side === 'top' ? above : side === 'bottom' ? below : height
  if (parseFloat(size.height) > room) {
    const copy = tip.querySelector<HTMLElement>('.hint-copy')
    if (!copy) return false
    const textStyle = getComputedStyle(copy)
    const free = room - parseFloat(size.height) + parseFloat(textStyle.height)
    const lines = Math.floor(free / parseFloat(textStyle.lineHeight))
    if (lines < 1) return false
    tip.style.setProperty('--tip-lines', String(lines))
  }
  const w = parseFloat(size.width),
    h = parseFloat(size.height)
  if (h > room || w > width) return false
  const idealX =
    side === 'left' ? rect.left - gap - w : side === 'right' ? rect.right + gap : center - w / 2
  const idealY =
    side === 'top'
      ? rect.top - gap - h
      : side === 'bottom'
        ? rect.bottom + gap
        : rect.top + (rect.height - h) / 2
  const x = bounded(snap(idealX), view.left + inset, view.right - inset - w)
  const y = bounded(snap(idealY), view.top + inset, view.bottom - inset - h)
  tip.style.left = x + 'px'
  tip.style.top = y + 'px'
  tip.style.setProperty('--tip-anchor', bounded(center - x, 14, w - 14) + 'px')
  tip.dataset.side = side
  return true
}

const actions = 'button,[role="button"],[role="switch"],[role="tab"],[role="link"],a[href],summary'
const pressTargets = actions + ',[tabindex]:not(input,textarea,select,[contenteditable])'
const triggers = '[data-tip],:is(' + actions + '):is([aria-label],[aria-labelledby])'

// The about:blank picture window can use quirks mode. In that document
// a bare :hover misses buttons even when button:hover and hit testing agree.
const hoveredTrigger = ':is(' + triggers + ',input,textarea):hover'

function accessibleName(target: Trigger) {
  const ids = target.getAttribute('aria-labelledby')?.trim().split(/\s+/)
  const external = ids
    ?.map((id) => target.ownerDocument.getElementById(id)?.textContent?.trim())
    .filter(Boolean)
    .join(' ')
  return external || target.getAttribute('aria-label')?.trim()
}

function hintText(target: Trigger) {
  if (target.dataset.tip !== undefined) return target.dataset.tip.trim()
  if (!target.matches(actions)) return
  // A badge, a glyph or a caption hidden at this breakpoint is not a
  // visible label. Read layout only once the dwell timer has fired.
  const caption = 'innerText' in target ? target.innerText.trim() : target.textContent?.trim()
  if (caption && !/^(?:\d+\+?|[×+−…⋯←→↑↓])$/.test(caption)) return
  return accessibleName(target)
}

function copyBlock(text: string) {
  const copy = document.createElement('span')
  copy.className = 'hint-copy'
  copy.textContent = text
  return copy
}

function content(tip: HTMLElement, target: Trigger) {
  const issue = validationHint(target)
  if (issue) {
    tip.dataset.kind = 'validation'
    tip.replaceChildren(copyBlock(issue))
    return true
  }
  const text = hintText(target)
  if (!text) return false
  const label = accessibleName(target)
  const detail = target.getAttribute('aria-description')?.trim()
  const key = (target.dataset.tipKey || target.getAttribute('aria-keyshortcuts'))?.trim()
  const heading = label && detail && text === label + ' · ' + detail
  tip.dataset.kind = key ? 'shortcut' : heading ? 'help' : 'label'
  if (key) {
    const caption = target.dataset.tipKey && label ? label : text
    const keys = target.dataset.tipKey ? [key] : key.trim().split(/\s+/)
    const badges = keys.map((value) => {
      const badge = document.createElement('kbd')
      badge.textContent = value.replace(
        /Arrow(Left|Right|Up|Down)/g,
        (_, direction: string) =>
          (({ Left: '←', Right: '→', Up: '↑', Down: '↓' }) as Record<string, string>)[direction]
      )
      return badge
    })
    const shortcuts = document.createElement('span')
    shortcuts.className = 'hint-keys'
    shortcuts.dir = 'ltr'
    shortcuts.append(...badges)
    tip.replaceChildren(copyBlock(caption), shortcuts)
  } else if (heading && label && detail && detail !== label) {
    if (/^\d{1,9}\+?$/.test(detail)) {
      tip.dataset.kind = 'count'
      const count = document.createElement('b')
      count.textContent = detail
      tip.replaceChildren(copyBlock(label), count)
      return true
    }
    const title = document.createElement('strong')
    title.textContent = label
    tip.replaceChildren(title, copyBlock(detail))
  } else tip.replaceChildren(copyBlock(text))
  return true
}

const openMenu =
  'select:open, .popup-menu:not([inert]), [role="menu"]:popover-open, #lookup-suggestions, .desk-choices'
const blocked =
  openMenu + ', option, optgroup, [role="menu"], .menu-exit, .folia-ai-model-options, [inert], .volume output:not(:has(.exact-editor))'

// Each document owns its timers, tooltip and input modality. Track geometry
// and descriptive text only for the active control.
function connect(tip: HTMLDivElement) {
  // A portal in a video window has its own viewport, focus and DOM constructors.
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
  // A move between monitors may change the backing scale without a DOM
  // resize. An old client point then no longer identifies the pointer.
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

  // Transforms, virtual row reuse and overlapping panels can move a control
  // without a resize or a scroll event. Only follow the single visible hint.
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
  const importedLabels = new WeakMap<Trigger, string>()
  function adopt(node: Trigger, text: string) {
    const previous = importedLabels.get(node)
    // Never overwrite an explicit label or hint provided by the application.
    if (node.dataset.tip === previous) {
      if (text) node.dataset.tip = text
      else delete node.dataset.tip
    }
    if (
      node.matches(actions) &&
      !node.textContent?.trim() &&
      !node.hasAttribute('aria-labelledby') &&
      (node.getAttribute('aria-label') ?? undefined) === previous
    ) {
      if (text) node.setAttribute('aria-label', text)
      else node.removeAttribute('aria-label')
    }
    if (text) importedLabels.set(node, text)
    else importedLabels.delete(node)
  }
  function migrateTitle(node: Trigger) {
    const text = node.getAttribute('title')
    if (text === null) return
    node.removeAttribute('title')
    adopt(node, text.trim())
  }
  function resumeHint(target: Trigger) {
    if (owner || blockedAt) return
    if (target.matches(':focus-visible')) schedule(target, false)
    else if (target.matches(hoveredTrigger)) {
      const hit = document.elementFromPoint(x, y)
      if (hit && target.contains(hit)) schedule(hit, true)
    }
  }
  // An icon may finish loading after the pointer stops. Watch insertions only
  // on the current action or graphic, and character changes only on its titles.
  const svgTitles = new MutationObserver((records) => {
    for (const { target, addedNodes } of records) {
      const title = target instanceof Element ? target : target.parentElement
      if (title instanceof window.SVGTitleElement) {
        if (title.isConnected) adoptSvgTitle(title, true)
        continue
      }
      for (const node of addedNodes) {
        if (!(node instanceof Element) || !node.isConnected) continue
        if (node instanceof window.SVGTitleElement) adoptSvgTitle(node, true)
        else for (const child of node.querySelectorAll('title'))
          if (child instanceof window.SVGTitleElement) adoptSvgTitle(child, true)
      }
    }
  })
  function adoptSvgTitle(title: SVGTitleElement, late = false) {
    svgTitles.observe(title, { childList: true, characterData: true, subtree: true })
    const parent = title.parentElement
    const text = title.textContent?.trim()
    if (!(parent instanceof window.SVGElement) || !text) return
    // Retain the node for renderers that own its lifecycle and for IDREFs.
    title.textContent = ''
    if (title.id) title.setAttribute('aria-label', text)
    const button = parent.closest<Trigger>(actions)
    const target = parent.localName === 'svg' && button ? button : parent
    adopt(target, text)
    if (target === parent && !parent.hasAttribute('aria-hidden') && !accessibleName(parent))
      parent.setAttribute('aria-label', text)
    if (late) resumeHint(target)
  }
  function migrateSvg(source: Element) {
    // Icons can ignore pointer events. Keyboard focus also lands on the action.
    const graphic = source.closest(actions) ?? source.closest('svg')
    if (!graphic) return
    for (const title of graphic.querySelectorAll('title'))
      if (title instanceof window.SVGTitleElement) adoptSvgTitle(title)
    svgTitles.observe(graphic, { childList: true, subtree: true })
  }
  function update() {
    if (owner) migrateTitle(owner)
    // A small entry animation (notably mini mode) can finish during the
    // first dwell. Require fresh hover and hit tests after movement settles.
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
    // Keep accessible names and explicit help intact. Only describe
    // information that the control has not provided already.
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
    // Folia switches can keep their ID while their external label changes
    // language. Watch only those labels, never the full settings document.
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
    // Suppress Chromium's callout even for embedded controls. Their own
    // invalid event handlers and validity state remain intact.
    event.preventDefault()
    if (!validationHint(field)) return
    if (field !== document.activeElement) {
      // A browser submit would normally focus the first invalid field.
      // Keep it there if the same form dispatches more invalid events.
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
    // Wait for a pause so a minus sign or an intermediate digit doesn't
    // flash an error. Pasting or typing a correction cancels the same timer.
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
  // A layout change can send pointerover and scroll during the validation
  // delay. A focused invalid draft still owns its pending or visible hint.
  function validating() {
    return owner && !pointer && owner === document.activeElement && validationHint(owner)
  }
  function point(event: PointerEvent | FocusEvent) {
    const source = event.target
    if (!(source instanceof Element)) return hide()
    // A renderer may have assigned the title before inserting its node.
    if (event.type !== 'pointermove') {
      svgTitles.disconnect()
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
    // Preserve an explicit range on the wrapper of an editable numeric value.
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
    timer = window.setTimeout(update, !pointer ? 110 : performance.now() < warmUntil ? 85 : 420)
  }
  function reset() {
    blockedAt = [x, y]
    hide('now')
    warmUntil = 0
  }
  // Chromium retains :focus-visible if a pointer clicks the very button
  // reached by Tab. Do not blur it or suppress keyboard focus on mouse move.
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
    // Chromium can dispatch pointerover on the newly exposed row before
    // scroll. Also cancel the previous row's exit when owner is already null.
    if (event.type === 'scroll' && owner) {
      if (validating()) return
      if (event.target instanceof Element) {
        if (!event.target.contains(owner)) return
        // Tabbing into an off-screen row scrolls it into view after focusin.
        // Keep the pending keyboard hint, but still dismiss an already visible one.
        if (!pointer && tip.hidden && owner.contains(document.activeElement) &&
          inView(owner.getBoundingClientRect(), event.target.getBoundingClientRect())) return
      }
    }
    // A passive hint must not consume Escape or change focus.
    reset()
  }
  function viewportChanged() {
    if (!owner || pointer) return reset()
    // Focus survives native maximize/restore. Reposition the same layer
    // before paint without restarting the entrance animation.
    if (!valid(owner)) return reset()
    place()
  }
  // A monitor may be removed or become primary without a resize, zoom
  // or move. Keep a focused hint on its anchor, discard stale pointer hits.
  function readRegions() {
    return parseHintRegions(document.documentElement.dataset.hintRegions)
  }
  const layout = new MutationObserver(() => {
    regions = readRegions()
    viewportChanged()
  })
  layout.observe(document.documentElement, { attributes: true, attributeFilter: ['data-hint-regions'] })
  // A title can arrive from a spread or plugin after hover. Observe that
  // attribute alone, not insertions, lyric text, styles or playback ticks.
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
  window.visualViewport?.addEventListener('resize', viewportChanged, { signal })
  window.visualViewport?.addEventListener('scroll', viewportChanged, { signal })
  document.addEventListener('pointerover', point, { signal, capture: true })
  document.addEventListener(
    'pointermove',
    (e) => {
      // Keyboard focus can open a hint while the cursor is parked on a
      // different element. Resuming there fires no pointerover. Keep
      // validation feedback as long as the invalid field is being edited.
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
  document.documentElement.addEventListener('pointerleave', () => hide(), { signal })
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
    svgTitles.disconnect()
    clearPress()
    controller.abort()
    reset()
  }
}

export function Hints() {
  const tip = useRef<HTMLDivElement>(null)
  const id = useId()
  useLayoutEffect(() => connect(tip.current!), [])
  return (
    <>
      <div ref={tip} role="tooltip" dir="auto" popover="manual" id={id} className="control-hint" hidden />
      <form id={numberDraftForm} hidden noValidate onSubmit={(event) => event.preventDefault()} />
    </>
  )
}
