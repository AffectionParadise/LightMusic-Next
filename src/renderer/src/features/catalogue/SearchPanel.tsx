import { ListViewport } from '../../ui/ListViewport'
import { Icon, type IconName } from '../../ui/Controls'
import { TrendingSearches } from './TrendingSearches'
import { fitTabRow, moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { useResultSelection } from '../../lib/Interactions'
import { Reveal } from '../../ui/Disclosure'
import { FieldClear, useSearchHint } from '../../ui/Inputs'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  Hash,
  ArrowUpLeft,
  Search,
  Link2,
  History
} from 'lucide-react'
import { channels, songChannels, otherChannels, programOnly } from '../../../../shared/sources'
import { userInput } from '../../../../shared/user'
import { haokanVideoId } from '../../../../shared/haokan'
import { yinyuetaiVideoId } from '../../../../shared/yinyuetai'
import { programInput, radioInput } from '../../../../shared/radio'
import { artistInput } from '../../../../shared/artist'
import { albumInput } from '../../../../shared/album'
import { biliInput } from '../../../../shared/bili'
import { playlistInput } from '../../../../shared/playlist'
import { sourcesFor, supports } from '../../../../shared/catalogue'
import type { Shared } from '../../App'
import { api } from '../../audio/audio'
import { sourceIcon } from '../tracks/TrackBadges'
import { Choice, Layer } from '../../ui/Popups'
import { AccountActions } from '../accounts/CloudLike'
import { useAccounts } from '../accounts/session'
import { useContext as useAccountContext } from 'react'
import { useItemMenu } from '../../ui/useItemMenu'
import './search.css'
import { installedSources } from '../../../../shared/sources'
const openers: Record<string, typeof albumInput> = {
  artistId: artistInput,
  albumId: albumInput,
  userId: userInput,
  playlistId: playlistInput,
  radioId: radioInput,
  programSearch: programInput
}
function identifyLink(raw: string) {
  const hk = haokanVideoId(raw)
  if (hk && supports('HK', 'mv')) return { kind: 'mv', source: 'HK', id: 'vid:' + hk }
  const yy = yinyuetaiVideoId(raw)
  if (yy && supports('YY', 'mv')) return { kind: 'mv', source: 'YY', id: 'https://www.yinyuetai.com/watch/' + yy }
  const bili = biliInput(raw)
  if (bili && supports('BI', 'biliInfoId')) return { kind: 'biliInfoId', ...bili }
  for (const [kind, parse] of Object.entries(openers)) {
    const match = parse(raw, 'ALL')
    if (match && supports(match.source, kind)) return { kind, ...match }
  }
}
function validTarget(kind: string, text: string, source: string) {
  if (kind === 'rankId') return /^[a-zA-Z0-9_-]{1,120}$/.test(text)
  return openers[kind]?.(text, source)
}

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

function CategoryIcon({ kind, source }: { kind: string; source: string }) {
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
}
export const programStation = (source: string) => programOnly.some((key) => key === source)
export function sourceMode(key: string): string {
  if (programStation(key)) return 'programSearch'
  if (['BI', 'YY', 'HK'].includes(key)) return 'mv'
  if (['DB', 'DT'].includes(key)) return 'album'
  return 'music'
}
export function searchSources(kind: string) {
  const keys =
    kind === 'music'
      ? [...songChannels, ...installedSources.filter((k) => k === 'LZ' || k === 'FA')]
      : sourcesFor(kind)
  return kind.endsWith('Id') ? keys : ['ALL', ...keys]
}

export function SourcePicker({
  value,
  options,
  en,
  label,
  onChange,
  music
}: {
  value: string
  options: readonly string[]
  en: boolean
  label: string
  onChange: (key: string) => void
  music?: boolean
}) {
  const accounts = useAccounts(false)
  const actions = useAccountContext(AccountActions)
  const bound = accounts?.find(a => a.source === value)
  return (
    <label className="source-picker" data-source={value} style={sourceIcon(value)}>
      <select
        className="station"
        aria-label={label}
        data-tip={value === 'ALL' ? (en ? 'All sources' : '全部音源') : channels[value as keyof typeof channels]}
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
                    : ' MV'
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
    </label>
  )
}

function SearchTypes({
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
      // Measure the whole row first. Only the keyword level needs a permanent ID entry.
      const total = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1)
      const room = fitTabRow(node, style, total + backWidth + (openId ? more + gap : 0)) - backWidth
      if (!openId && total <= room) {
        setSlots(widths.length)
        return
      }
      // Keep the selected type visible, even when it was chosen from More.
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

export function SearchPanel({
  s,
  en,
  send,
  source,
  kind,
  q,
  hasResults,
  input,
  changeKind,
  changeSource,
  restore,
  edit,
  open,
  submit
}: Pick<Shared, 's' | 'en' | 'send'> & {
  source: string
  kind: string
  q: string
  hasResults: boolean
  input: RefObject<HTMLInputElement | null>
  changeKind: (key: string, quick?: boolean) => void
  changeSource: (key: string) => void
  restore: () => void
  edit: (text: string) => void
  open: (kind: string, source: string, id: string) => void
  submit: (text: string) => void
}) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const kinds: Record<string, string> = {
    music: cn('歌曲', 'Songs'),
    programSearch: cn('节目', 'Shows'),
    artist: cn('歌手', 'Artists'),
    album: cn('专辑', 'Albums'),
    playlist: cn('歌单', 'Playlists'),
    lyricSearch: cn('歌词', 'Lyrics'),
    mv: 'MV',
    radio: source === 'DB' ? cn('电影、图书与游戏', 'Movies, books & games') : cn('电台', 'Radio'),
    user: cn('用户', 'Users'),
    playlistId: cn('歌单 ID', 'Playlist ID'),
    rankId: cn('榜单 ID', 'Chart ID'),
    albumId: cn('专辑 ID', 'Album ID'),
    artistId: cn('歌手 ID', 'Artist ID'),
    radioId: cn('电台 ID', 'Radio ID'),
    userId: cn('用户 ID', 'User ID')
  }
  const [recent, showRecent] = useState(false)
  const [problem, setProblem] = useState('')
  // Keep the native validity state available to assistive technology. The
  // inline alert supplies the explanation without Chromium's validation popup.
  useLayoutEffect(() => {
    input.current?.setCustomValidity(problem)
  }, [input, problem])
  const historyButton = useRef<HTMLButtonElement>(null)
  const [tips, setTips] = useState<string[]>([])
  const { selection: active, select: setActive, pointerProps, clearPreview } = useResultSelection(-1)
  const [editing, setEditing] = useState(false)
  const [composing, compose] = useState(false)
  const music = kind === 'music',
    byId = kind.endsWith('Id')
  const inputTerm = q.trim()
  const link = /^https?:\/\//i.test(inputTerm)
  const biliId =
    (source === 'BI' || source === 'ALL') && /^(?:BV[a-zA-Z0-9]{10}|a[uvm]\d+|ml\d+)$/.test(inputTerm)
  const deep = link || biliId ? identifyLink(inputTerm) : undefined
  // Bilibili detail links open the catalogue directly. Only searchable modes
  // belong in the labels used to build the keyword and ID tabs.
  const directLabel = deep?.kind === 'biliInfoId'
    ? cn('音视频详情', 'Media details')
    : deep && kinds[deep.kind].replace(/ ID$/, '')
  const direct = kind === 'programSearch' && /^id:/i.test(inputTerm)
  const history = music ? s.searches : s.catalogSearches[kind] || []
  const clearTitle = music
    ? cn('清除搜索历史', 'Clear search history')
    : cn('清除此分类的搜索历史', 'Clear section history')
  const clearHistory = () => send(music ? { type: 'clearSearch' } : { type: 'clearSection', id: kind })
  const showHistory = recent && hasResults && !!history.length
  useEffect(() => {
    showRecent(false)
    setProblem('')
  }, [kind, source, hasResults])
  useEffect(() => {
    if (!showHistory) return
    function dismiss(e: Event) {
      if (!(e.target as Element).closest('.lookup-recent, .lookup-history, .lookup-chip-menu')) showRecent(false)
    }
    function escape(e: KeyboardEvent) {
      if (!(e.target instanceof Element) || !e.target.closest('.lookup-history, .lookup-recent')) return
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        const items = Array.from(
          document.querySelectorAll<HTMLButtonElement>('.lookup-recent .lookup-keyword')
        )
        const row = e.target.closest('.lookup-chip')
        const index = items.findIndex((item) => item.parentElement === row)
        const next = e.key === 'ArrowDown' ? index + 1 : index <= 0 ? items.length - 1 : index - 1
        items[next % items.length]?.focus()
        return
      }
      if (e.key !== 'Escape') return
      e.stopPropagation()
      e.preventDefault()
      showRecent(false)
      historyButton.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape, true)
    }
  }, [showHistory])
  const canHint = !byId && !direct && !link && !composing && !showHistory
  const offer = canHint && !!inputTerm && editing && s.prefs.suggest
  const trends = canHint && !inputTerm && !hasResults && s.prefs.hotSearch && supports(source, 'trends')
  const text = music
    ? cn('搜索在线歌曲', 'Search songs')
    : cn(byId ? '输入' : '搜索', 'Find ') + kinds[kind]
  useEffect(() => {
    setTips([])
    setActive(-1)
    if (!offer || !supports(source, 'suggest')) return
    let alive = true
    const task = setTimeout(() => {
      void api
        .discover('suggest', inputTerm, 1, source)
        .then((r) => {
          if (alive) setTips([...new Set(r.notes || [])].filter(Boolean).slice(0, 7))
        })
        .catch(() => {})
    }, 300)
    return () => {
      alive = false
      clearTimeout(task)
    }
  }, [source, kind, inputTerm, offer, input])
  const visible = !!(editing && inputTerm && tips.length && offer)
  const pick = (value: string) => {
    showRecent(false)
    setProblem('')
    setEditing(false)
    setActive(-1)
    const field = input.current
    field?.focus()
    submit(value)
    // On the shortest screens the two search rows fill the entire pane.
    // Reveal the response without waiting for the network or moving list focus.
    requestAnimationFrame(() => {
      if (!field || document.activeElement !== field) return
      const page = field.closest('.search-page')
      const response = page?.querySelector('.lookup-state, .search-feedback, .discoveryTitle')
      if (page && response && response.getBoundingClientRect().bottom > page.getBoundingClientRect().bottom)
        response.scrollIntoView({ block: 'start' })
    })
  }
  const openLink = () => {
    if (deep) {
      setEditing(false)
      open(deep.kind, deep.source, deep.id)
    }
  }
  const recentMenu = useItemMenu()
  function removeHistory(row: HTMLElement, term: string) {
    const adjacent = row.nextElementSibling || row.previousElementSibling
    const next = adjacent?.querySelector<HTMLButtonElement>('.lookup-remove')
    if (next) next.focus({ preventScroll: true })
    else {
      showRecent(false)
      input.current?.focus()
    }
    send({ type: 'forgetSearch', kind, term })
  }
  const historyList = !!history.length && (
    <section
      id={showHistory ? 'lookup-history-panel' : undefined}
      className={showHistory ? 'lookup-recent' : undefined}
      aria-label={cn('最近搜索', 'Recent searches')}
    >
      <div className="search-caption">
        <History aria-hidden="true" />
        {cn('最近搜索', 'Recent searches')}
        <small>
          {kinds[kind]} · {history.length}
        </small>
        <button
          type="button"
          className="btn"
          aria-label={clearTitle + ' · ' + kinds[kind]}
          data-tip={clearTitle}
          onClick={clearHistory}
        >
          <Icon name="clearSearches" size={18} />
        </button>
      </div>
      <div className="history-chips">
        {history.map((term) => (
          <span key={term} className="lookup-chip" {...recentMenu.bind(kind + ':' + term)}>
            {recentMenu.render(kind + ':' + term, term, (row) => (
              <>
                <Choice icon="search" click={() => pick(term)}>{cn('搜索', 'Search')}</Choice>
                <Choice icon="removeSearch" danger click={() => removeHistory(row, term)}>
                  {cn('删除这条记录', 'Remove from history')}
                </Choice>
              </>
            ), 'lookup-chip-menu')}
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
      </div>
    </section>
  )
  const textHint = source==='BI' && kind==='mv'
    ? cn('搜索视频，或输入 BV、av、au 编号和链接','Search videos or enter a BV, av or au ID or link')
    : source==='HK' && kind==='mv'
    ? cn('搜索视频，或粘贴链接、输入 vid: 加编号','Search videos, paste a link or use vid: followed by an ID')
    : source==='BI' && kind==='playlistId'
    ? cn('输入 am 歌单、ml 收藏夹编号或链接','Enter an am playlist or ml folder ID or link')
    : byId
    ? cn('输入' + kinds[kind] + ' 或粘贴完整链接', kinds[kind] + ' or full URL')
    : kind === 'lyricSearch'
      ? cn('输入记得的一句歌词', 'Enter a line of lyrics')
      : kind === 'programSearch'
        ? source === 'NC'
          ? cn('节目名、单期链接或 id:节目编号', 'Episode title, link or id:number')
          : cn('节目名、主播或单期链接', 'Show, host or episode link')
        : music
          ? cn('歌曲、歌手或分享链接', 'Song, artist or shared link')
          : text
  const hint = useSearchHint(input, textHint, text, byId ? cn('编号或链接', 'ID or link') : cn('搜索', 'Search'))
  return (
    <>
      <div className="lookup-chrome">
        <div className="explore-heading lookup-heading">
          <h1>{cn('搜索', 'Search')}</h1>
          <div className="grow" />
          <Reveal mode="inline">
            {hasResults && !!history.length && (
              <button
                type="button"
                className="lookup-history"
                ref={historyButton}
                data-tip={cn('最近搜索', 'Recent searches')}
                aria-label={cn('最近搜索', 'Recent searches')}
                aria-expanded={showHistory}
                aria-controls={showHistory ? 'lookup-history-panel' : undefined}
                onKeyDown={(e) => {
                  if (showHistory || e.key !== 'ArrowDown') return
                  e.preventDefault()
                  setEditing(false)
                  showRecent(true)
                  requestAnimationFrame(() =>
                    document.querySelector<HTMLButtonElement>('.lookup-recent .lookup-keyword')?.focus()
                  )
                }}
                onClick={() => {
                  setEditing(false)
                  showRecent(!showHistory)
                }}
              >
                <History size={16} aria-hidden="true" />
                <span>{cn('历史', 'History')}</span>
                <small>{history.length}</small>
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            )}
          </Reveal>
          <Layer fadeOnly>{showHistory && historyList}</Layer>
          <SourcePicker
            value={source}
            options={searchSources(kind)}
            label={cn('搜索音源', 'Search source')}
            en={en}
            onChange={(k) => {
              setEditing(false)
              changeSource(k)
            }}
            music={music}
          />
        </div>
        <form
          role="search"
          noValidate
          className="search-field lookup-field"
          onSubmit={(e) => {
            e.preventDefault()
            if (composing) return
            if (!link && inputTerm.length > 200) {
              setProblem(cn('请输入不超过 200 个字符', 'Use up to 200 characters'))
              return
            }
            if (visible && active >= 0) {
              pick(tips[active])
              return
            }
            if ((link || deep) && !byId) {
              if (deep) {
                openLink()
                return
              }
              setProblem(
                cn('无法识别此分享链接，请检查来源与类型', 'Unknown link. Check the provider and type.')
              )
              return
            }
            if (
              (byId && !validTarget(kind, inputTerm, source)) ||
              (direct && !programInput(inputTerm, source))
            ) {
              setProblem(cn('请检查当前音源的 ID 或完整链接', 'Check the ID or full URL for this provider'))
              return
            }
            pick(inputTerm)
          }}
        >
          <Search size={20} aria-hidden="true" />
          <input
            type="text"
            spellCheck={false}
            autoComplete="off"
            maxLength={2000}
            ref={input}
            {...hint}
            data-tip={!q ? hint['aria-description'] : undefined}
            value={q}
            role="combobox"
            aria-invalid={!!problem}
            aria-describedby={problem ? 'lookup-problem' : undefined}
            aria-expanded={visible}
            aria-autocomplete="list"
            aria-controls={visible ? 'lookup-suggestions' : undefined}
            aria-activedescendant={visible && active >= 0 ? 'lookup-tip-' + active : undefined}
            onFocus={() => showRecent(false)}
            onBlur={() => setEditing(false)}
            onCompositionStart={() => compose(true)}
            onCompositionEnd={() => {
              compose(false)
              setEditing(true)
            }}
            onChange={(e) => {
              // The previous submission may have scrolled the still-focused field away.
              e.currentTarget.form?.scrollIntoView({ block: 'nearest' })
              setEditing(true)
              setActive(-1)
              setProblem('')
              edit(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229 || composing) {
                if (e.key === 'Enter') {
                  e.stopPropagation()
                  e.preventDefault()
                }
                return
              }
              if (visible && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
                e.preventDefault()
                const i =
                  active < 0
                    ? e.key === 'ArrowUp'
                      ? tips.length - 1
                      : 0
                    : (active + (e.key === 'ArrowUp' ? -1 : 1) + tips.length) % tips.length
                setActive(i)
                document.getElementById('lookup-tip-' + i)?.scrollIntoView({ block: 'nearest' })
              }
              if (e.key === 'Escape') {
                e.stopPropagation()
                e.preventDefault()
                if (visible) {
                  setEditing(false)
                  setActive(-1)
                } else if (q) {
                  edit('')
                  setProblem('')
                }
              }
            }}
          />
          <FieldClear
            visible={!!q}
            label={cn('清除输入', 'Clear input')}
            size={17}
            onClear={() => {
              edit('')
              setProblem('')
            }}
          />
          <button
            className="search-submit"
            aria-label={byId || deep ? cn('打开', 'Open') : cn('搜索', 'Search')}
            disabled={!inputTerm && !(music && ['LZ', 'FA'].includes(source))}
          >
            <span>{byId || deep ? cn('打开', 'Open') : cn('搜索', 'Search')}</span>
            {byId || deep ? <ArrowRight size={17} /> : <Search size={17} />}
          </button>
          <Layer fadeOnly>
            {visible && (
              <div
                id="lookup-suggestions"
                role="listbox"
                aria-label={cn('搜索建议', 'Suggestions')}
                className="lookup-tips"
                onPointerLeave={clearPreview}
              >
                {tips.map((item, i) => (
                  <button
                    key={item}
                    type="button"
                    id={'lookup-tip-' + i}
                    role="option"
                    aria-selected={i === active}
                    tabIndex={-1}
                    {...pointerProps(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(item)}
                  >
                    <CategoryIcon source={source} kind={kind} />
                    <span>{item}</span>
                    <small>
                      {history.includes(item)
                        ? cn('最近', 'Recent')
                        : source === 'ALL'
                          ? cn('全部音源', 'All sources')
                          : channels[source as keyof typeof channels]}
                    </small>
                    <ArrowUpLeft size={15} />
                  </button>
                ))}
              </div>
            )}
          </Layer>
        </form>
        <Reveal>
          {problem && (
            <div id="lookup-problem" role="alert">
              {problem}
            </div>
          )}
        </Reveal>
        <Reveal>
          {deep && !byId && (
            <button className="lookup-direct" onClick={openLink}>
              <Link2 size={16} />
              {cn('打开', 'Open ')}
              {channels[deep.source as keyof typeof channels]} · {directLabel}
              <ArrowRight size={15} />
            </button>
          )}
        </Reveal>
        <SearchTypes
          source={source}
          kind={kind}
          labels={kinds}
          en={en}
          restore={restore}
          change={(key, quick) => {
            setEditing(false)
            changeKind(key, quick)
            input.current?.focus()
          }}
        />
      </div>
      {!hasResults && (
        <ListViewport en={en} className="scroll search-start" key={source}>
          <Reveal>{historyList}</Reveal>
          <Reveal>
            {trends && (
              <TrendingSearches source={source} columns={s.prefs.hotSearchColumns} en={en} send={send} pick={pick} />
            )}
          </Reveal>
          <Reveal>
            {!trends && !tips.length && !history.length && !deep && (
              <div className="lookup-guide">
                <CategoryIcon source={source} kind={kind} />
                <span>{textHint}</span>
              </div>
            )}
          </Reveal>
        </ListViewport>
      )}
    </>
  )
}
