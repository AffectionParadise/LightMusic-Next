import { useLayoutEffect, useRef, type ReactNode } from 'react'
import './detailNavigation.css'

// 筛选和期数归原榜单，即便请求采用其他操作和非数值参数。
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

// 保留卡片可见部分的位置。吸顶后新列表紧接标签栏，不沿用旧列表的滚动深度。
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
      // 窄窗口、翻译或迟到的元数据使上方卡片重排时，首个可见行仍锚定在导航栏下。
      if (top > 0 && top !== next && view.scrollTop >= top - 1) view.scrollTop += next - top
      top = next
      // 容不下一行结果及焦点环时取消吸顶。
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
