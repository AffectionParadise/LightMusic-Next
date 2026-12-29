import { type IconName, Icon } from '../../ui/Controls'
import {
  programOnly,
  musicSearchChannels,
  channels,
  otherChannels
} from '../../../../shared/sources'
import { sourcesFor } from '../../../../shared/catalogue'
import { useAccounts } from '../accounts/session'
import { useContext as useAccountContext, useState, useRef, useLayoutEffect } from 'react'
import { AccountActions } from '../accounts/CloudLike'
import { sourceIcon } from '../tracks/TrackBadges'
import { useItemMenu } from '../../ui/useItemMenu'
import { fitTabRow, moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { ArrowLeft, Hash } from 'lucide-react'

export const searchIcons = {
  music: 'songSearch',
  programSearch: 'episodeSearch',
  lyricSearch: 'lyricSearch',
  artist: 'artistSearch',
  album: 'albumSearch',
  playlist: 'playlistSearch',
  radio: 'radioSearch',
  user: 'userSearch',
  mv: 'videoSearch',
  rank: 'searchCharts'
} as const satisfies Record<string, IconName>

export function CategoryIcon({ kind, source }: { kind: string; source: string }) {
  const category = kind.replace(/Id$/, '')
  const icon = category === 'radio' && source === 'DB'
    ? 'sourceFilm'
    : Object.hasOwn(searchIcons, category) ? searchIcons[category as keyof typeof searchIcons] : 'search'
  return <Icon name={icon} cls="category-icon" />
}

export type CatalogueRequest = {
  coverOrigin?: import('../../lib/entityMotion').CoverPosition
  author?: import('../../../../shared/comments').CommentAuthor
  kind: string
  term: string
  source: string
  id: number
  name?: string
  fromPlayer?: boolean
  byId?: boolean
}
export const programStation = (source: string) => programOnly.some((key) => key === source)
export function sourceMode(key: string): string {
  if (programStation(key)) return 'programSearch'
  if (['BI', 'YY', 'HK'].includes(key)) return 'mv'
  if (['DB', 'DT'].includes(key)) return 'album'
  return 'music'
}
export function searchSources(kind: string) {
  const keys = kind === 'music' ? musicSearchChannels : sourcesFor(kind)
  return kind.endsWith('Id') ? keys : ['ALL', ...keys]
}

export function idTypeLabels(en: boolean): Record<string, string> {
  return {
    playlistId: en ? 'Playlist ID' : '歌单 ID',
    rankId: en ? 'Chart ID' : '榜单 ID',
    albumId: en ? 'Album ID' : '专辑 ID',
    artistId: en ? 'Artist ID' : '歌手 ID',
    radioId: en ? 'Radio ID' : '电台 ID',
    userId: en ? 'User ID' : '用户 ID'
  }
}

export function SourcePicker({
  value,
  options,
  en,
  label,
  onChange,
  music,
  notice
}: {
  value: string
  options: readonly string[]
  en: boolean
  label: string
  onChange: (key: string) => void
  music?: boolean
  notice?: string
}) {
  const accounts = useAccounts(false)
  const actions = useAccountContext(AccountActions)
  const bound = accounts?.find(a => a.source === value)
  return (
    <label className="source-picker" data-source={value} style={sourceIcon(value)} data-switched={notice ? '' : undefined}>
      <select
        className="station"
        aria-label={label}
        data-tip={notice || (value === 'ALL' ? (en ? 'All sources' : '全部音源') : channels[value as keyof typeof channels])}
        value={value}
        onChange={(e) => e.target.value === 'manage-account' ? actions?.settings() : onChange(e.target.value)}
      >
        {options.map((k) => {
          const extra =
            music && programStation(k)
              ? en
                ? ' · Shows'
                : ' · 节目'
              : music && otherChannels.some((id) => id === k)
                ? ['LZ', 'DT', 'DB'].includes(k)
                  ? en
                    ? ' Albums'
                    : ' 专辑'
                  : k === 'FA'
                    ? en
                      ? ' Hot'
                      : ' 热门'
                    : k === 'WM' ? ' · CC0' : ' MV'
                : ''
          return (
            <option key={k} value={k} className="source-option" style={sourceIcon(k)}>
              {k === 'ALL'
                ? en
                  ? 'All sources'
                  : '全部音源'
                : channels[k as keyof typeof channels] + extra + (accounts?.some(a => a.source === k && a.phase === 'active') ? (en ? ' · Signed in' : ' · 已登录') : '')}
            </option>
          )
        })}
        {bound && actions && bound.phase !== 'public' && (
          <option className="source-option" value="manage-account">{en ? 'Manage music accounts…' : '管理音源账号…'}</option>
        )}
      </select>
      {notice !== undefined && <span key={value} className="source-change-ring" aria-hidden="true" />}
    </label>
  )
}

export function SearchTypes({
  source,
  kind,
  labels,
  en,
  change,
  restore
}: {
  source: string
  kind: string
  labels: Record<string, string>
  en: boolean
  change: (key: string, quick?: boolean) => void
  restore: () => void
}) {
  const menu = useItemMenu()
  const [slots, setSlots] = useState(7)
  const byId = kind.endsWith('Id')
  const options = Object.keys(labels).filter((k) => searchSources(k).some((s) => s !== 'ALL'))
  const candidates = options.filter((k) => k.endsWith('Id') === byId)
  const openId = byId ? undefined : options.find((k) => k.endsWith('Id'))
  const selected = candidates.indexOf(kind)
  const visible = candidates.slice(0, slots)
  if (!visible.includes(kind)) visible[visible.length - 1] = kind
  const measureKey = candidates.map((k) => labels[k]).join('|')
  const bar = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = bar.current
    if (!node) return
    const measure = node.querySelector<HTMLElement>('.lookup-measure')!
    const back = node.querySelector<HTMLElement>('.lookup-return')
    const fit = () => {
      if (!node.clientWidth) return
      const style = getComputedStyle(node)
      const gap = parseFloat(style.columnGap) || 0
      const backWidth = back ? back.getBoundingClientRect().width + gap : 0
      const widths = Array.from(measure.children, (el) => el.getBoundingClientRect().width)
      const more = widths.pop()!
      // 先测量整行，只有关键词层级常驻编号入口。
      const total = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1)
      const room = fitTabRow(node, style, total + backWidth + (openId ? more + gap : 0)) - backWidth
      if (!openId && total <= room) {
        setSlots(widths.length)
        return
      }
      // 从更多菜单选择的类型也须保持可见。
      let used = more + gap + widths[selected]
      let count = 1
      for (const [index, width] of widths.entries()) {
        if (index === selected) continue
        used += width + gap
        if (used > room) break
        count++
      }
      setSlots(count)
    }
    const obs = new ResizeObserver(fit)
    obs.observe(node)
    obs.observe(measure)
    if (back) obs.observe(back)
    fit()
    return () => obs.disconnect()
  }, [selected, openId, measureKey, bar])
  const moreLabel = (
    <span>
      <Icon name="more" size={16} />
      {en ? 'More' : '更多'}
    </span>
  )
  const categoryLabel = (key: string) => (
    <>
      {key === kind && <CategoryIcon source={source} kind={key} />}
      {key === 'radio' && labels[key].length > 6 ? (en ? 'Media' : '电影·图书·游戏') : labels[key]}
    </>
  )
  return (
    <section
      className="lookup-tabs page-tabs"
      onKeyDown={moveTabFocus}
      ref={bar}
      role="group"
      aria-label={en ? 'Source search modes' : '音源搜索方式'}
    >
      <SlidingMark />
      {byId && (
        <button className="lookup-return" aria-label={en ? 'Back to search' : '返回搜索'} onClick={restore}>
          <ArrowLeft size={16} />
          <span>{en ? 'Back to search' : '返回搜索'}</span>
        </button>
      )}
      {visible.map((key) => (
        <button
          key={key}
          type="button"
          className={key === kind ? 'chosen' : undefined}
          aria-pressed={key === kind}
          {...menu.bind(key)}
          data-kind={key}
          data-tip={labels[key]}
          onClick={() => change(key, !byId)}
        >
          {menu.render(key, labels[key], () => (
            <>
              {[key, ...candidates.filter((k) => k !== key)].map((k) => (
                <button role="menuitem" key={k} onClick={() => change(k, !byId)}>
                  <CategoryIcon source={source} kind={k} />
                  <span>{labels[k]}</span>
                </button>
              ))}
              {openId && (
                <button role="menuitem" onClick={() => change(openId, false)}>
                  <Hash /><span>{en ? 'Open by ID…' : '按 ID 打开…'}</span>
                </button>
              )}
              {byId && (
                <button role="menuitem" onClick={restore}>
                  <ArrowLeft /><span>{en ? 'Back to search' : '返回搜索'}</span>
                </button>
              )}
            </>
          ))}
          {categoryLabel(key)}
        </button>
      ))}
      {(openId || visible.length < candidates.length) && (
        <label className="search-type lookup-more">
          {moreLabel}
          <select
            aria-label={en ? 'Search type' : '搜索类型'}
            value={kind}
            onChange={(e) => change(e.target.value, !e.target.value.endsWith('Id'))}
          >
            {options.map((k) => {
              const gateway = k === openId
              const hidden = !gateway && (!candidates.includes(k) || visible.includes(k))
              return (
                <option key={k} value={k} hidden={hidden} className={gateway ? 'id-entry' : undefined}>
                  {gateway && <Hash size={16} aria-hidden="true" />}
                  {gateway ? (en ? 'Open by ID…' : '按 ID 打开…') : labels[k]}
                </option>
              )
            })}
          </select>
        </label>
      )}
      <div className="lookup-measure" aria-hidden="true">
        {candidates.map((k) => (
          <span key={k} data-active={k === kind}>
            {categoryLabel(k)}
          </span>
        ))}
        {moreLabel}
      </div>
    </section>
  )
}
