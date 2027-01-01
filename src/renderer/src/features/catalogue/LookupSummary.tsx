import { BusyIcon } from '../../ui/BusyIcon'
import { Reveal } from '../../ui/Disclosure'
import { useRef } from 'react'
import { ArrowDownWideNarrow, ArrowLeft, RefreshCw } from 'lucide-react'
import { sourceName } from '../../../../shared/catalogue'
import type { MissingPages } from '../../../../core/appendPage'
import { sourceIcon } from '../tracks/TrackBadges'
import type { Shared } from '../../lib/appContract'

export function ExcludedSearch({s, en, send}: Pick<Shared, 's' | 'en' | 'send'>) {
  return <div className="search-feedback">
    <span className="search-status" role="status">
      {s.prefs.searchExcludedSources ? <>
        {en ? 'All sources for this search are excluded.' : '本次综合搜索的可用音源均已排除。'}
        <button className="link" onClick={() => send({ type: 'settings', patch: { searchExcludedSources: '' } })}>
          {en ? 'Restore all sources' : '恢复全部音源'}
        </button>
      </> : en ? 'Sources restored. Search again.' : '音源已恢复，请重新搜索。'}
    </span>
  </div>
}

export function ResultBack({ back, en, autoFocus }: { back: () => void; en: boolean; autoFocus?: boolean }) {
  const title = en ? 'Back' : '返回'
  return (
    <button type="button" className="btn result-back" autoFocus={autoFocus} data-tip={title} aria-label={title}
      aria-keyshortcuts="Alt+ArrowLeft" onClick={back}>
      <ArrowLeft aria-hidden="true" />
    </button>
  )
}

type Props = {
  back?: () => void
  children?: React.ReactNode
  term: string
  source: string
  count: number
  kind: string
  en: boolean
  loading: boolean
  original?: boolean
  failures?: string[]
  issues?: Record<string, string>
  pending?: MissingPages
  retry: (site: string) => void
  sort: () => void
}

export function LookupSummary({
  back,
  term,
  source,
  count,
  kind,
  en,
  loading,
  original,
  failures = [],
  issues,
  pending,
  retry,
  sort,
  children
}: Props) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const countLabel = useRef<HTMLSpanElement>(null)
  const reason: Record<string, string> = {
    restricted: tr('访问受限', 'Restricted'),
    timeout: tr('超时', 'Timed out'),
    network: tr('连接失败', 'Connection failed'),
    offline: tr('接口不可用', 'Offline'),
    limited: tr('请求频繁', 'Rate limited'),
    hfMaintenance: tr('维护中', 'Under maintenance'),
    format: tr('响应异常', 'Invalid response'),
    yyDns: tr('域名解析失败', 'DNS lookup failed'),
    yyProtocol: tr('官网协议限制（1102）', 'Website protocol required (1102)'),
    certificate: tr('证书异常', 'Certificate error')
  }
  const label = (key: string) => {
    const page = pending?.[key]?.[0] ?? 1
    const cause = reason[issues?.[key] || ''] || tr('未响应', 'No response')
    return sourceName(key) + ' · ' + cause + ' · ' + tr('第 ' + page + ' 批', 'Batch ' + page)
  }
  const units: Record<string, string> = {
    music: '首',
    lyricSearch: '首',
    album: '张专辑',
    artist: '位歌手',
    user: '位用户',
    mv: '个视频',
    programSearch: '期节目',
    playlist: '个歌单'
  }
  const loaded = tr('已加载 ' + count + ' ' + (units[kind] || '条'), 'Loaded ' + count)
  return (
    <div className="lookup-state">
      {back && <ResultBack back={back} en={en} />}
      <span className="lookup-term" data-tip={term} dir="auto">
        {term}
      </span>
      <span className="lookup-count" ref={countLabel} tabIndex={-1} role="status">
        <span className="lookup-total" data-count={count}>{loaded}</span>
        <Reveal mode="inline">{loading && <span className="lookup-busy">{' · '}<BusyIcon size={13} />{tr('查询中', 'Searching')}</span>}</Reveal>
      </span>
      <Reveal mode="inline">
        {!!failures.length && (
          <label className="lookup-retry" data-tip={failures.map(label).join('\n')}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>{tr('重试 ' + failures.length + ' 个来源', 'Retry ' + failures.length)}</span>
            <select
              className={kind === 'music' ? 'partial-retry' : 'partial failed-sources'}
              aria-label={tr('单独重试', 'Retry source')}
              value=""
              disabled={loading}
              onChange={(e) => {
                const site = e.target.value
                if (!site) return
                countLabel.current?.focus({ preventScroll: true })
                retry(site)
              }}
            >
              <option value="" disabled hidden>
                {tr('选择音源', 'Choose source')}
              </option>
              {failures.map((site) => (
                <option key={site} value={site} className="source-option" style={sourceIcon(site)}>
                  {label(site)}
                </option>
              ))}
            </select>
          </label>
        )}
      </Reveal>
      <Reveal mode="inline" className="lookup-sort-wrap">
        {source === 'ALL' && count > 0 && (
          <button
            className="lookup-sort"
            aria-pressed={!!original}
            onClick={sort}
            disabled={loading}
            data-tip={
              original
                ? tr('切换为相关度排序', 'Sort by relevance')
                : tr('切换为原始顺序', 'Use original order')
            }
          >
            <ArrowDownWideNarrow size={15} aria-hidden="true" />
            <span>{original ? tr('原始顺序', 'Original order') : tr('相关度', 'Relevance')}</span>
          </button>
        )}
      </Reveal>
      {children}
    </div>
  )
}
