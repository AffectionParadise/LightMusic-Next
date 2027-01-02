import { ArrowUpLeft, History } from 'lucide-react'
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
  function removeHistory(row: HTMLElement, term: string) {
    const adjacent = row.nextElementSibling || row.previousElementSibling
    const next = adjacent?.querySelector<HTMLButtonElement>('.lookup-remove')
    if (next) next.focus({ preventScroll: true })
    else returnToInput()
    send({ type: 'forgetSearch', kind, term })
  }
  return (
    <section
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
