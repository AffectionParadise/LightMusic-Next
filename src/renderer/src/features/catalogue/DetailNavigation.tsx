import { useLayoutEffect, useRef, type ReactNode } from 'react'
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

export function DetailNavigation({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = bar.current!
    const view = node.closest<HTMLElement>('.catalogue-scroll')
    if (!view) return
    const card = view.querySelector<HTMLElement>('.playlist-summary')
    const origin = node.previousElementSibling as HTMLElement
    let top = origin.offsetTop
    const measure = () => {
      if (!view.clientHeight) return
      const next = origin.offsetTop
      // If the card reflows above us (narrow window, translated labels or
      // late metadata), keep the first visible row anchored below the bar.
      if (top > 0 && top !== next && view.scrollTop >= top - 1) view.scrollTop += next - top
      top = next
      // Unpin if there isn't room for a result row and its focus ring.
      const height = node.offsetHeight
      const inline = view.clientHeight - height < 80
      node.toggleAttribute('data-inline', inline)
      view.style.setProperty('--detail-nav-height', (inline ? 0 : height) + 'px')
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    observer.observe(view)
    if (card) observer.observe(card)
    return () => {
      observer.disconnect()
      view.style.removeProperty('--detail-nav-height')
    }
  }, [])
  return (
    <>
      <div className="detail-origin" aria-hidden="true" />
      <div className="detail-navigation" ref={bar}>
        {children}
      </div>
    </>
  )
}
