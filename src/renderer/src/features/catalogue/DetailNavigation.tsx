import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import './detailNavigation.css'

// A filter or issue belongs to the original chart, even when the data
// request uses another operation and a non-numeric parameter.
export function detailRank(source: string, kind: string, term: string) {
  if (kind === 'rankId') return term
  if (source !== 'KG') return
  if (kind === 'kgPeriodId') return /^(\d+)_\d+$/.exec(term)?.[1]
  if (kind !== 'kgChartsId') return
  if (term === 'salesAll') return '67149'
  if (/^wave(?:_\d+)?$/.test(term)) return '33911'
  if (/^ai_\d+$/.test(term)) return '82754'
  if (/^physical_(week|month|year)(?:_\d+)?$/.test(term)) return '141931'
  if (/^rings_\d+$/.test(term)) return '44687'
}

// Keep any visible part of the card in place. Once pinned, the next list
// starts directly below the tabs, regardless of how deep the old list was.
export function detailOffset(view: HTMLElement | null) {
  const origin = view?.querySelector<HTMLElement>('.detail-origin')
  return view && origin ? Math.min(view.scrollTop, origin.offsetTop) : 0
}

// Leave activation to Enter or Space. Moving through a long row should not fetch each list.
function navigateViews(event: KeyboardEvent<HTMLDivElement>) {
  if (
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.nativeEvent.isComposing
  )
    return
  const button = event.target
  if (!(button instanceof HTMLButtonElement) || !button.matches('.profile-tabs > button')) return
  const { key } = event
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
  const group = button.parentElement!
  const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>(':scope > button:enabled'))
  const index = buttons.indexOf(button)
  if (index < 0) return
  event.preventDefault()
  event.stopPropagation()
  const step = key === 'ArrowLeft' ? -1 : 1
  const next =
    key === 'Home'
      ? 0
      : key === 'End'
        ? buttons.length - 1
        : (index + step + buttons.length) % buttons.length
  buttons[next].focus()
}

export function DetailNavigation({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = bar.current!
    const view = node.closest<HTMLElement>('.catalogue-scroll')
    if (!view) return
    // Account for secondary artist filters, zoom and a horizontal scrollbar
    // when native focus navigation scrolls a row into view.
    const card = view.querySelector<HTMLElement>('.playlist-summary')
    const origin = node.previousElementSibling as HTMLElement
    let top = origin.offsetTop
    const reveal = () => {
      const tabs = node.querySelector<HTMLElement>('.profile-tabs')
      if (!tabs || tabs.scrollWidth <= tabs.clientWidth) return
      const active = tabs.querySelector('button:focus') ?? tabs.querySelector('[aria-pressed=true]')
      if (!active) return
      const item = active.getBoundingClientRect()
      const box = tabs.getBoundingClientRect()
      if (item.right > box.right) tabs.scrollLeft += item.right - box.right
      else if (item.left < box.left) tabs.scrollLeft -= box.left - item.left
    }
    const measure = () => {
      if (!view.clientHeight) return
      const next = origin.offsetTop
      // If the card reflows above us (narrow window, translated labels or
      // late metadata), keep the first visible row anchored below the bar.
      if (top > 0 && top !== next && view.scrollTop >= top - 1) view.scrollTop += next - top
      top = next
      view.style.setProperty('--detail-nav-height', node.offsetHeight + 'px')
      reveal()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    // Back can replace all buttons without remounting this bar. Language
    // changes also move the selected button without changing the bar width.
    const changes = new MutationObserver(reveal)
    changes.observe(node, { childList: true, subtree: true, characterData: true, attributeFilter: ['aria-pressed'] })
    if (card) observer.observe(card)
    return () => {
      changes.disconnect()
      observer.disconnect()
      view.style.removeProperty('--detail-nav-height')
    }
  }, [])
  return (
    <>
      <div className="detail-origin" aria-hidden="true" />
      <div className="detail-navigation" ref={bar} onKeyDown={navigateViews}>
        {children}
      </div>
    </>
  )
}
