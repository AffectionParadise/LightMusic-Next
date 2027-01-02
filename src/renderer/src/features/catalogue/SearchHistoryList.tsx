import { ArrowUpLeft, History } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { ListViewport } from '../../ui/ListViewport'
import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'

type Props = Pick<Shared, 'en' | 'send'> & {
  kind: string
  label: string
  history: string[]
  showHistory: boolean
  pick: (term: string) => void
  returnToInput: () => void
}

export function SearchHistoryList({
  en,
  send,
  kind,
  label,
  history,
  showHistory,
  pick,
  returnToInput
}: Props) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const music = kind === 'music'
  const clearTitle = music
    ? cn('清除搜索历史', 'Clear search history')
    : cn('清除此分类的搜索历史', 'Clear section history')
  const clearHistory = () => send(music ? { type: 'clearSearch' } : { type: 'clearSection', id: kind })
  const recentMenu = useItemMenu()
  const panel = useRef<HTMLElement>(null)
  const pending = useRef<{
    term: string
    list: HTMLElement
    next: HTMLElement
    height: number
    width: number
  } | null>(null)
  const shrink = useRef<Animation | undefined>(undefined)
  useLayoutEffect(() => {
    const root = panel.current!
    // 缩放前仍看得见的焦点才跟随换行。用户已主动滚走时保留阅读位置。
    let visible = false
    const exposure = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.target === document.activeElement) visible = entry.isIntersecting
    })
    function track(event: FocusEvent) {
      exposure.disconnect()
      visible = true
      if (event.target instanceof Element) exposure.observe(event.target)
    }
    const cancelShrink = () => shrink.current?.cancel()
    // 窗口、底栏和标签换行可能分帧落定。以实际视口变化为准，避免把中途裁切当作主动滚走。
    const resize = new ResizeObserver(() => {
      const active = document.activeElement
      if (!visible || !active || !root.contains(active) || shrink.current?.playState === 'running') return
      // 首页缩到双层滚动时，标题和当前行都要留在播放栏上方。浮层不带动底下的结果页。
      const nearest: ScrollIntoViewOptions = { block: 'nearest', inline: 'nearest', behavior: 'instant' }
      if (!showHistory) root.scrollIntoView(nearest)
      const chip = active.closest('.lookup-chip')
      if (!chip) return
      const bounds = chip.parentElement!.getBoundingClientRect()
      const rect = chip.getBoundingClientRect()
      if (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1) chip.scrollIntoView(nearest)
    })
    resize.observe(root)
    const page = root.closest('.search-page')
    if (page) resize.observe(page)
    root.addEventListener('focusin', track)
    window.addEventListener('resize', cancelShrink)
    return () => {
      root.removeEventListener('focusin', track)
      window.removeEventListener('resize', cancelShrink)
      resize.disconnect()
      exposure.disconnect()
      cancelShrink()
    }
  }, [showHistory])
  useLayoutEffect(() => {
    const removal = pending.current
    if (!removal || history.includes(removal.term)) return
    pending.current = null
    const { list, next, height, width } = removal
    // 只为本次删除收起实际减少的行高。连续删除从当前帧接续，缩放后以新布局为准。
    const start = shrink.current?.playState === 'running' ? list.getBoundingClientRect().height : height
    shrink.current?.cancel()
    const end = list.getBoundingClientRect()
    if (Math.abs(end.width - width) < 1 && start > end.height + 1) {
      const style = getComputedStyle(list)
      const time = style.getPropertyValue('--disclosure-time').trim()
      const duration = parseFloat(time) * (time.endsWith('ms') ? 1 : 1000)
      if (duration > 0) {
        shrink.current = list.animate([{ height: start + 'px' }, { height: end.height + 'px' }], {
          duration,
          easing: style.getPropertyValue('--ease-out').trim() || 'ease-out'
        })
      }
    }
    // 先等换行和滚动吸附完成布局，再校正仍有焦点的邻项，不滚动外层页面。
    if (next === document.activeElement) {
      const rect = next.getBoundingClientRect()
      if (rect.top < end.top) list.scrollTop -= end.top - rect.top
      else if (rect.bottom > end.bottom) list.scrollTop += rect.bottom - end.bottom
    }
  }, [history])

  function removeHistory(row: HTMLElement, term: string) {
    const adjacent = row.nextElementSibling || row.previousElementSibling
    const next = adjacent?.querySelector<HTMLButtonElement>('.lookup-remove')
    const list = row.parentElement
    if (next && list) {
      const { width, height } = list.getBoundingClientRect()
      pending.current = { term, list, next, height, width }
      next.focus({ preventScroll: true })
    } else returnToInput()
    send({ type: 'forgetSearch', kind, term })
  }
  return (
    <section
      ref={panel}
      data-resize-focus="local"
      id={showHistory ? 'lookup-history-panel' : undefined}
      className={showHistory ? 'history-block lookup-recent' : 'history-block'}
      aria-label={cn('最近搜索', 'Recent searches')}
    >
      <History className="history-symbol" size={18} aria-hidden="true" />
      <div className="search-caption">
        <span className="history-title">
          {cn('最近搜索', 'Recent searches')}
          <small>{label} · {history.length}</small>
        </span>
        <button
          type="button"
          className="btn"
          aria-label={clearTitle + ' · ' + label}
          data-tip={clearTitle}
          onClick={clearHistory}
        >
          <Icon name="clearSearches" size={18} />
        </button>
      </div>
      <ListViewport en={en} className="history-chips" returnDock="header">
        {history.map((term) => (
          <span key={term} className="lookup-chip" {...recentMenu.bind(kind + ':' + term)}>
            {recentMenu.render(
              kind + ':' + term,
              term,
              (row) => (
                <>
                  <Choice icon="search" click={() => pick(term)}>
                    {cn('搜索', 'Search')}
                  </Choice>
                  <Choice icon="removeSearch" danger click={() => removeHistory(row, term)}>
                    {cn('删除这条记录', 'Remove from history')}
                  </Choice>
                </>
              ),
              'lookup-chip-menu'
            )}
            <button type="button" className="lookup-keyword" data-tip={term} onClick={() => pick(term)}>
              {showHistory && <ArrowUpLeft aria-hidden="true" />}
              <span dir="auto">{term}</span>
            </button>
            <button
              type="button"
              className="lookup-remove"
              data-tip={cn('删除这条记录', 'Remove from history')}
              aria-label={cn('删除搜索记录 ', 'Remove search ') + term}
              onClick={(e) => removeHistory(e.currentTarget.parentElement!, term)}
            >
              <Icon name="removeSearch" />
            </button>
          </span>
        ))}
      </ListViewport>
    </section>
  )
}
