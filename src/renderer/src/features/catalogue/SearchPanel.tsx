import { useRecentSearches } from './useRecentSearches'
import { programInput } from '../../../../shared/radio'
import { sourceName, supports } from '../../../../shared/catalogue'
import type { Shared } from '../../lib/appContract'
import { type RefObject, useState, useLayoutEffect, useEffect } from 'react'
import { useResultSelection } from '../../lib/Interactions'
import { api } from '../../audio/audio'
import { useItemMenu } from '../../ui/useItemMenu'
import { History, ArrowUpLeft, ChevronDown, Search, ArrowRight, Link2 } from 'lucide-react'
import { Icon } from '../../ui/Controls'
import { ListViewport } from '../../ui/ListViewport'
import { Choice, Layer } from '../../ui/Popups'
import { useSearchHint, FieldClear } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { SourcePicker, searchSources, idTypeLabels, CategoryIcon, SearchTypes } from './SearchTypes'
import { channels } from '../../../../shared/sources'
import { TrendingSearches } from './TrendingSearches'
import './search.css'
import { identifyLink, validTarget } from './searchTarget'
export {
  searchIcons,
  type CatalogueRequest,
  programStation,
  sourceMode,
  searchSources,
  SourcePicker
} from './SearchTypes'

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
  changeKind: (key: string, quick?: boolean) => string | undefined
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
    ...idTypeLabels(en)
  }
  const [change, announce] = useState<{ from: string; to: string; kind: string }>()
  const site = (key: string) => key === 'ALL' ? cn('全部音源', 'All sources') : sourceName(key)
  const notice = change && change.kind === kind && change.to === source && !hasResults
    ? change.from === 'ALL' && kind.endsWith('Id')
      ? cn(`按 ID 打开需要指定音源，已选择${site(source)}`, `Opening by ID requires one source. Selected ${site(source)}.`)
      : cn(
        `${site(change.from)}不支持${kinds[kind]}，已切换至${site(source)}`,
        `${site(change.from)} does not support ${kinds[kind]}. Switched to ${site(source)}.`
      )
    : undefined
  useEffect(() => {
    if (!change) return
    if (!notice) {
      announce(undefined)
      return
    }
    const timer = setTimeout(() => announce(undefined), 2400)
    return () => clearTimeout(timer)
  }, [change, notice])
  const [problem, setProblem] = useState('')
  // 保留原生有效性状态供辅助技术读取，改用行内提示说明错误，避免原生气泡。
  useLayoutEffect(() => {
    input.current?.setCustomValidity(problem)
  }, [input, problem])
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
  // 哔哩哔哩详情链接直接打开目录。关键词和编号标签仅列出可搜索模式。
  const directLabel = deep?.kind === 'biliInfoId'
    ? cn('音视频详情', 'Media details')
    : deep && kinds[deep.kind].replace(/ ID$/, '')
  const resolvedId = byId && inputTerm && (link || inputTerm.length <= 200) ? validTarget(kind, inputTerm, source) : undefined
  const direct = kind === 'programSearch' && /^id:/i.test(inputTerm)
  const history = music ? s.searches : s.catalogSearches[kind] || []
  const clearTitle = music
    ? cn('清除搜索历史', 'Clear search history')
    : cn('清除此分类的搜索历史', 'Clear section history')
  const clearHistory = () => send(music ? { type: 'clearSearch' } : { type: 'clearSection', id: kind })
  const { showHistory, showRecent, historyButton } = useRecentSearches(hasResults && !!history.length)
  useEffect(() => {
    showRecent(false)
    setProblem('')
  }, [kind, source, hasResults])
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
    // 极矮屏下两行搜索控件可能占满面板，立即显示响应区域，不等网络也不移动列表焦点。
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
      <ListViewport en={en} className="history-chips">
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
      </ListViewport>
    </section>
  )
  const textHint = source==='BI' && kind==='mv'
    ? cn('搜索视频，或输入 BV、av、au 编号和链接','Search videos or enter a BV, av or au ID or link')
    : source==='HK' && kind==='mv'
    ? cn('搜索视频，或粘贴链接、输入 vid: 加编号','Search videos, paste a link or use vid: followed by an ID')
    : source==='BI' && kind==='playlistId'
    ? cn('输入 am 歌单、ml 收藏夹编号或链接','Enter an am playlist or ml folder ID or link')
    : source === 'FS' && kind === 'playlistId'
    ? cn('输入用户编号_歌单编号，或粘贴 5sing 歌单链接', 'Enter userID_playlistID or a 5sing playlist link')
    : source === 'DB' && kind === 'artistId'
    ? cn('影人编号、personage_人物编号或主页链接', 'Celebrity ID, personage_ID or profile URL')
    : source === 'DB' && kind === 'radioId'
    ? cn('电影编号、book_图书编号、game_游戏编号或链接', 'Film ID, book_ID, game_ID or link')
    : source === 'XM' && kind === 'radioId'
    ? cn('专辑编号、fm_电台编号或公开链接', 'Album ID, fm_stationID or public URL')
    : source === 'QQ' && kind === 'artistId'
    ? cn('输入歌手数字 ID、MID 或主页链接', 'Enter an artist ID, MID or profile URL')
    : kind === 'rankId' && !['NC', 'KG', 'QQ', 'KW'].includes(source)
    ? cn('输入当前音源的榜单 ID', 'Enter a chart ID for this source')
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
          <div className="grow lookup-change-slot" aria-hidden="true">
            <span data-active={notice ? '' : undefined}>{cn('已自动换源', 'Source switched')}</span>
          </div>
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
          <span className="lookup-announcement" role="status" aria-atomic="true">{notice}</span>
          <SourcePicker
            value={source}
            notice={notice || ''}
            options={searchSources(kind)}
            label={cn('搜索音源', 'Search source')}
            en={en}
            onChange={(k) => {
              setEditing(false)
              announce(undefined)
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
              (byId && !resolvedId) ||
              (direct && !programInput(inputTerm, source))
            ) {
              setProblem(link && deep && deep.kind !== kind
                ? cn(`这是${directLabel}链接，请切换到对应分类后打开。`, `This link is for ${directLabel}. Choose the matching category.`)
                : cn(`请检查${site(source)}的${kinds[kind]}或完整链接。`, `Check the ${kinds[kind]} or URL for ${site(source)}.`))
              input.current?.focus()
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
              // 上次提交可能已将仍有焦点的输入框滚出视口。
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
          restore={() => {
            announce(undefined)
            restore()
          }}
          change={(key, quick) => {
            setEditing(false)
            const fallback = changeKind(key, quick)
            announce(fallback ? { from: source, to: fallback, kind: key } : undefined)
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
            {!trends && !tips.length && !history.length && (byId || !deep) && (
              <div className="lookup-guide">
                <CategoryIcon source={resolvedId?.source ?? source} kind={kind} />
                <span>{resolvedId && (link || inputTerm !== resolvedId.id || resolvedId.source !== source)
                  ? site(resolvedId.source) + ' · ' + resolvedId.id
                  : textHint}</span>
              </div>
            )}
          </Reveal>
        </ListViewport>
      )}
    </>
  )
}
