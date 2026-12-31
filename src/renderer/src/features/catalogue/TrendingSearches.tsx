import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, TrendingUp } from 'lucide-react'
import { sourceName } from '../../../../shared/catalogue'
import type { Prefs } from '../../../../shared/model'
import { api } from '../../audio/audio'
import type { Shared } from '../../lib/appContract'
import { BusyIcon } from '../../ui/BusyIcon'
import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { Segments } from '../../ui/Controls'
import { DisclosureLabel } from '../../ui/Disclosure'
import { settingHelp } from '../settings/settingHelp'

const previewRows = 5

type Props = Pick<Shared, 'en' | 'send'> & {
  source: string
  columns: Prefs['hotSearchColumns']
  pick: (term: string) => void
}

export function TrendingSearches({ source, columns, en, send, pick }: Props) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const menu = useItemMenu()
  const [result, show] = useState<{ words: string[]; failed: boolean }>()
  const [attempt, retry] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const gridId = useId()
  useEffect(() => {
    let active = true
    const task = setTimeout(() => {
      void api
        .discover('trends', '', 1, source)
        .then((page) => {
          if (!active) return
          const words = [...new Set((page.notes || []).map((text) => text.trim()).filter(Boolean))]
          show({ words, failed: !!page.failed?.length })
        })
        .catch(() => {
          if (active) show({ words: [], failed: true })
        })
    }, 300)
    return () => {
      active = false
      clearTimeout(task)
    }
  }, [source, attempt])
  const title = source === 'ALL' ? cn('综合热搜', 'Trending across sources') : cn('热门搜索', 'Trending')
  const words = result?.words || []
  const count = words.length
  const limit = columns * previewRows
  const visible = expanded ? words : words.slice(0, limit)
  return (
    <section className="trending-section" aria-label={title} aria-busy={!result}>
      <div className="search-caption">
        <TrendingUp aria-hidden="true" />
        {title}
        <small>
          {source !== 'ALL' && sourceName(source)}
          {source !== 'ALL' && count > 0 && ' · '}
          {visible.length < count && visible.length + ' / '}
          {count > 0 && (en ? count + (count === 1 ? ' term' : ' terms') : count + ' 条')}
        </small>
        <div className="trending-actions">
          <Segments
            label={cn('热搜列数', 'Trending columns')}
            title={settingHelp('hotSearchColumns', en)}
            items={[cn('2 列', '2 columns'), cn('3 列', '3 columns')]}
            value={columns - 2}
            change={(i) => send({ type: 'settings', patch: { hotSearchColumns: i ? 3 : 2 } })}
          />
          {count > limit && (
            <button
              ref={toggle}
              className="pill trending-toggle"
              aria-expanded={expanded}
              aria-controls={gridId}
              onClick={() => setExpanded(!expanded)}
            >
              <DisclosureLabel
                expanded={expanded}
                more={cn('显示全部热搜', 'Show all trends')}
                less={cn('收起热搜', 'Collapse trends')}
              />
              <ChevronDown aria-hidden />
            </button>
          )}
        </div>
      </div>
      {(!count || result?.failed) && (
        <div className="trending-status" role="status">
          {!result ? (
            <>
              <BusyIcon size={15} />
              {cn('正在加载热搜…', 'Loading trends…')}
            </>
          ) : (
            <>
              {count
                ? cn('部分音源加载失败', 'Some sources did not respond')
                : result.failed
                  ? cn('热搜加载失败', 'Could not load trends')
                  : cn('暂无热搜', 'No trending searches yet')}
              <button
                className="pill"
                onClick={() => {
                  show(undefined)
                  retry((n) => n + 1)
                }}
              >
                {cn('重试', 'Retry')}
              </button>
            </>
          )}
        </div>
      )}
      {count > 0 && (
        <div id={gridId} className="trending-terms" data-columns={columns}>
          {visible.map((word, i) => (
            <button
              key={word}
              {...menu.bind(word)}
              style={{ gridColumn: 1 + Math.floor((i * columns) / visible.length) }}
              data-tip={word}
              onClick={() => pick(word)}
            >
              {menu.render(word, word, () => (
                <Choice icon="search" click={() => pick(word)}>{cn('搜索', 'Search')}</Choice>
              ))}
              <b>{String(i + 1).padStart(2, '0')}</b>
              <span>{word}</span>
              <ArrowRight aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {expanded && count > limit && (
        <button
          className="pill trending-toggle"
          aria-controls={gridId}
          aria-expanded="true"
          onClick={() => {
            setExpanded(false)
            toggle.current?.focus()
          }}
        >
          {cn('收起并返回榜首', 'Collapse and return to top')}
          <ChevronDown aria-hidden />
        </button>
      )}
    </section>
  )
}
