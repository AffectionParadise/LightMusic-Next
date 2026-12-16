import { Gallery } from './Gallery'
import { recommendationTags } from '../../shared/recommendations'
import { supportsSheets } from '../../shared/sheets'
import { Music2 } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Heart,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowUpRight,
  Check,
  ListFilter,
  LayoutGrid,
  RefreshCw,
  Play,
  ListPlus,
  Download,
  ExternalLink,
  Waypoints,
  Ellipsis,
  LoaderCircle
} from 'lucide-react'
import type { Entity, Track } from '../../shared/model'
import { TrackBadges, sourceIcon } from './TrackBadges'
import { profileTabs, detailTitle } from '../../shared/profiles'
import { channels, firstParty } from '../../shared/sources'
import { canDownload } from '../../shared/download'
import { supports, sourceName, pageable, cataloguePageSize } from '../../shared/catalogue'
import { duration, entityKey } from '../../shared/model'
import { relatedTerm,videoParent } from '../../shared/related'
import { canComment, type CommentTarget } from '../../shared/comments'
import { Comments } from './Comments'
import { api } from './audio'
import { SourcePicker, type CatalogueRequest } from './SearchPanel'
import { TrackShortcuts } from './TrackShortcuts'
import { TrackLinks } from './TrackLinks'
import { Choice, Layer, MenuButton } from './Popups'
import { Btn, type Shared } from './App'
import fallback from '../../../resources/icon/brand/cover.svg'
type Result = {
  items: Entity[]
  songs: Track[]
  name: string
  kind: string
  term: string
  page: number
  categories?: string[]
  photos?: import('../../shared/model').GalleryPhoto[]
  notes?: string[]
  filter?: string
  source: string
  failed?: string[]
  more?: boolean
  total?: number
  y: number
}
type DiscoverProps = Pick<Shared, 's' | 'send' | 'en' | 'open'> & {
  album?: string
  playingPage: () => void
  request?: CatalogueRequest
  saved?: { kind: Entity['kind'] | 'mv'; filter: string; find: (value: string) => void }
  back: () => void
}
export function Discover(props: DiscoverProps) {
  const [source, switchTo] = useState(
    props.request?.source ||
      (props.album ? 'LZ' : (props.s.prefs.rememberSources && props.s.sourceMemory.discover) || 'NC')
  )
  function changeSource(id: string) {
    if (props.s.prefs.rememberSources) props.send({ type: 'rememberSource', id: 'discover', name: id })
    switchTo(id)
  }
  return <Station key={source} {...props} source={source} changeSource={changeSource} />
}

function BrowseNav({
  available,
  active,
  choose,
  en
}: {
  available: string[][]
  active: string
  choose: (key: string) => void
  en: boolean
}) {
  const nav = useRef<HTMLElement>(null)
  const [width, resize] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect.width))
    observer.observe(nav.current!)
    return () => observer.disconnect()
  }, [])
  const order = ['rank', 'hotSongs', 'new', 'recommended', 'newAlbum', 'mvTop']
  const sorted = order.flatMap((key) => available.filter(([id]) => key === id))
  for (const entry of available) if (!order.includes(entry[0])) sorted.push(entry)
  const count = Math.max(2, Math.min(6, Math.floor((width - 86) / (en ? 105 : 83))))
  const primary = sorted.slice(0, count)
  const overflow = sorted.slice(count)
  const selected = overflow.find(([id]) => id === active)
  return (
    <nav className="browse-nav" aria-label={en ? 'Discover sections' : '推荐分类'} ref={nav}>
      {primary.map(([id, name]) => (
        <button key={id} aria-current={id === active ? 'page' : undefined} onClick={() => choose(id)}>
          {name}
        </button>
      ))}
      {!!overflow.length && (
        <MenuButton
          cls={'browse-more' + (selected ? ' active' : '')}
          title={en ? 'More categories' : '更多分类'}
          content={overflow.map(([id, name]) => (
            <button role="menuitemradio" aria-checked={id === active} key={id} onClick={() => choose(id)}>
              <span>{name}</span>
              {id === active && <Check size={16} />}
            </button>
          ))}
        >
          {selected?.[1] || (en ? 'More' : '更多')}
          <ChevronDown size={14} />
        </MenuButton>
      )}
    </nav>
  )
}
function Station({
  source,
  request,
  saved,
  changeSource,
  s,
  send,
  en,
  back,
  playingPage,
  open,
  album
}: DiscoverProps & { source: string; changeSource: (id: string) => void }) {
  const cn = (a: string, b: string) => (en ? b : a)
  const kinds: Record<string, string> = {
    rank: cn('榜单', 'Charts'),
    hotSongs: cn('热门歌曲', 'Popular tracks'),
    new: cn('新歌', 'New songs'),
    hot: cn('精选歌单', 'Playlists'),
    newAlbum: cn('新碟', 'Albums'),
    singers: cn('热门歌手', 'Artists'),
    recommended: cn('推荐歌单', 'For you'),
    allPlaylists: cn('全部歌单', 'All playlists'),
    rising: cn('飙升', 'Rising'),
    hotRadio: source === 'DB' ? cn('电影排行', 'Top movies') : cn('热门电台', 'Radio'),
    newRadio: cn('新晋电台', 'New radio'),
    program: cn('节目', 'Programs'),
    mvTop: cn('新 MV', 'New videos'),
    tags: cn('分类', 'Categories'),
    saved: cn('已收藏', 'Saved')
  }
  const available = Object.entries(kinds).filter(([key]) => supports(source, key))
  const [filterOpen, toggleFilter] = useState(false)
  const [comments, setComments] = useState<CommentTarget>()
  const [localFilter, setLocalFilter] = useState('')
  const filter = saved?.filter ?? localFilter
  const filterBy = saved?.find ?? setLocalFilter
  const [selected, selectRows] = useState<number[]>([])
  const anchor = useRef(0),
    filterInput = useRef<HTMLInputElement>(null)
  const tabs = useRef(new Map<string, { current: Result; trail: Result[] }>())
  const tab = useRef(saved ? 'saved' : available[0][0])
  function remember() {
    if (result)
      tabs.current.set(tab.current, {
        current: { ...result, filter, y: view.current?.scrollTop || 0 },
        trail: history.current
      })
  }
  function choose(id: string) {
    if (id === tab.current && !history.current.length && result?.kind === id) {
      void load(id)
      return
    }
    remember()
    tab.current = id
    const page = tabs.current.get(id)
    if (!page) {
      history.current = []
      show(undefined)
      filterBy('')
      void load(id)
      return
    }
    token.current++
    status('')
    wait(false)
    error('')
    history.current = page.trail
    show({ ...page.current })
    filterBy(page.current.filter || '')
  }
  const [retryStatus, status] = useState('')
  const [result, show] = useState<Result>(),
    [msg, error] = useState(''),
    [loading, wait] = useState(false)
  const history = useRef<Result[]>([]),
    token = useRef(0),
    view = useRef<HTMLDivElement>(null)
  const matches = (text: string) => text.toLowerCase().includes(filter.toLowerCase())
  const liked = s.lists.find((l) => l.id === 'liked')!
  const savedVideos =
    result?.kind === 'saved' && (!saved || saved.kind === 'mv')
      ? liked.ids.map((id) => s.tracks[id]).filter((t) => t?.video)
      : []
  const categories = result
    ? [...new Set([...recommendationTags(result.source, result.kind), ...(result.categories || [])])]
    : []
  const songsVisible = (result?.kind === 'saved' ? savedVideos : result?.songs)?.filter((t) =>
    matches(t.title + ' ' + t.artist + ' ' + t.album + ' ' + t.source + ' ' + sourceName(t.source))
  )
  const ids = songsVisible?.map((t) => t.id) || []
  const batch = selected.length
    ? [...selected]
        .sort((a, b) => a - b)
        .map((i) => ids[i])
        .filter(Boolean)
    : ids
  const [attempt, setAttempt] = useState<() => void>()
  useEffect(() => {
    selectRows([])
    anchor.current = 0
  }, [result, filter, savedVideos.length])
  async function retrySite(site: string) {
    if (!result || loading || !result.failed?.includes(site)) return
    const key = ++token.current
    wait(true)
    status('')
    try {
      const data = await api.discover(result.kind, result.term, result.page, site, true)
      if (token.current !== key) return
      show({
        ...result,
        items: [...result.items, ...data.items],
        songs: [...result.songs, ...data.songs],
        notes: Array.from(new Set([...(result.notes || []), ...(data.notes || [])])),
        failed: result.failed.filter((k) => k !== site),
        more:
          result.more ||
          (pageable(site, result.kind) &&
            data.more !== false &&
            !!(data.songs.length || data.items.length)),
        y: view.current?.scrollTop || 0
      })
      if (!data.items.length && !data.songs.length && !data.notes?.length)
        status(sourceName(site) + cn(' 没有匹配结果', ' returned no matches'))
    } catch {
      if (token.current === key)
        status(sourceName(site) + cn(' 仍不可用，可再次重试', ' remains unavailable. Try again.'))
    } finally {
      if (token.current === key) wait(false)
    }
  }
  async function load(
    kind: string,
    term = '',
    page = 1,
    name = kinds[kind],
    push = false,
    target = source,
    force = false
  ) {
    const key = ++token.current
    status('')
    wait(true)
    setAttempt(() => () => void load(kind, term, page, name, push, target))
    error('')
    try {
      const { items, songs, notes, failed, more, total, photos, categories } =
        kind === 'saved'
          ? {
              items: s.favorites,
              songs: [],
              notes: undefined,
              failed: undefined,
              photos: undefined,
              categories: undefined,
              more: undefined,
              total: undefined
            }
          : await api.discover(kind, term, page, target, force)
      if (key !== token.current) return
      if (
        !songs.length &&
        !items.length &&
        !notes?.length &&
        !photos?.length &&
        kind !== 'saved' &&
        !(more && (kind.endsWith('Id') || (target === 'KG' && kind === 'mvTop'))) &&
        !profileTabs(target, kind).length
      ) {
        error(
          failed?.length
            ? cn('未能加载 ', 'Unavailable ') + failed.map(sourceName).join(' · ')
            : cn('没有可用内容', 'No results')
        )
        return
      }
      if (push && result)
        history.current = [
          ...history.current.slice(-23),
          { ...result, filter, y: view.current?.scrollTop || 0 }
        ]
      filterBy('')
      show({
        items,
        songs,
        notes,
        failed,
        more,
        total,
        photos,
        categories,
        kind,
        term,
        page,
        name,
        source: target,
        y: 0
      })
    } catch (e) {
      if (key === token.current) {
        if (push && result && profileTabs(target, kind).length) {
          history.current = [
            ...history.current.slice(-23),
            { ...result, filter, y: view.current?.scrollTop || 0 }
          ]
          show({ items: [], songs: [], kind, term, name, page, source: target, y: 0 })
          filterBy('')
          setAttempt(() => () => void load(kind, term, page, name, false, target))
        }
        const reason = /catalog-(\w+)/.exec(String(e))?.[1]
        error(
          (
            {
              certificate: cn('来源证书验证失败，连接已停止', 'Source certificate validation failed'),
              restricted: cn('来源限制访问', 'Access restricted'),
              limited: cn('请求过于频繁', 'Rate limited'),
              timeout: cn('请求超时', 'Request timed out'),
              offline: cn('来源地址失效', 'Endpoint unavailable'),
              format: cn('无法解析来源数据', 'Unexpected response')
            } as Record<string, string>
          )[reason || ''] || cn('暂时无法加载，请重试', 'Unavailable. Try again.')
        )
      }
    } finally {
      if (key === token.current) wait(false)
    }
  }
  function pop() {
    token.current++
    wait(false)
    error('')
    const r = history.current.pop()
    filterBy(r?.filter || '')
    if (r) show(r)
    else back()
  }
  useEffect(() => {
    if (saved) void load('saved')
    else if (request) void load(request.kind, request.term, 1, request.name || request.term)
    else if (album && source === 'LZ') void load('lzId', album, 1, album)
    else void load(available[0][0])
    return () => {
      token.current++
    }
  }, [])
  useEffect(() => {
    if (view.current) view.current.scrollTop = result?.y || 0
  }, [result])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('.popup-layer:not([inert]) > .backdrop,.library-wrap[hidden]')) return
      if ((history.current.length || request || album) && e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        pop()
      }
      if (!saved && !request && e.ctrlKey && e.key.toLowerCase() === 'f') {
        toggleFilter(true)
        e.preventDefault()
        requestAnimationFrame(() => filterInput.current?.focus())
      }
      if (e.target instanceof HTMLInputElement) return
      if (e.ctrlKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        selectRows(ids.map((_, i) => i))
      }
      if (e.key === 'Escape') selectRows([])
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function favorite(t: Entity) {
    return s.favorites.some((x) => entityKey(x) === entityKey(t))
  }
  const playable = (id: string) => {
    const t = s.tracks[id]
    return !!t && !t.restricted && (!t.source || firstParty.includes(t.source))
  }
  const readyIds = ids.filter(playable)
  const playableBatch = batch.filter(playable)
  function play(index: number, doubleClick = false) {
    const song = songsVisible?.[index]
    if (song?.source && (song.restricted || !firstParty.includes(song.source))) {
      send({ type: 'sourcePage', id: song.id })
      return
    }
    if (song && playable(song.id))
      send({ type: 'play', doubleClick, ids: readyIds, index: ids.slice(0, index).filter(playable).length })
    if (songsVisible?.[index]?.video) playingPage()
  }
  const canPlay = !!playableBatch.length
  const downloadable = batch.filter((id) => canDownload(s.tracks[id]))
  function openTile(t: Entity) {
    const station = t.source || 'NC',
      kind = t.kind + 'Id'
    if (!supports(station, kind)) return send({ type: 'sourcePage', id: entityKey(t) })
    void load(kind, t.id, 1, t.name, true, station)
  }
  function resourceMenu(t: Entity | Track) {
    const term = relatedTerm(t)
    const title = cn('相关推荐', 'Related')
    const tile = 'kind' in t
    if (tile && !term && !canComment(t)) return null
    return (
      <MenuButton
        title={cn('更多操作', 'More actions')}
        cls="resource-more"
        content={
          <>
            {tile ? (
              canComment(t) && (
                <Choice icon="comment" click={() => setComments(t)}>
                  {cn('查看评论', 'Comments')}
                </Choice>
              )
            ) : (
              <TrackShortcuts track={t} jobs={s.jobs} en={en} send={send} open={open} />
            )}
            {!tile && videoParent(t) && <button role="menuitem" onClick={()=>void load('partsId',videoParent(t),1,cn('视频分集','Video parts')+' · '+t.title,true,'BI')}><Waypoints/><span>{cn('视频分集','Video parts')}</span></button>}
            {term && (
              <button
                role="menuitem"
                onClick={() =>
                  void load(
                    'related',
                    term,
                    1,
                    title + ' · ' + (tile ? t.name : t.title),
                    true,
                    t.source || 'NC'
                  )
                }
              >
                <Waypoints />
                <span>{title}</span>
              </button>
            )}
            {!tile && supportsSheets(t) && (
              <button role="menuitem" onClick={() => open('sheets:' + t.id)}>
                <Music2 />
                <span>{cn('查看曲谱', 'Sheet music')}</span>
              </button>
            )}
            {!tile && playable(t.id) && t.source && (
              <Choice icon="external" click={() => send({ type: 'sourcePage', id: t.id })}>
                {cn('打开来源网页', 'Open source page')}
              </Choice>
            )}
          </>
        }
      >
        <Ellipsis />
      </MenuButton>
    )
  }
  const list =
    result?.kind === 'saved' ? s.favorites.filter((t) => !saved || saved.kind === t.kind) : result?.items
  const cards =
    list?.filter((t) =>
      matches(t.name + ' ' + t.by + ' ' + (t.source || 'NC') + ' ' + sourceName(t.source))
    ) || []
  const feature = result?.kind === 'rank' && !filter && cards.length >= 6
  const detail = !!(history.current.length || request || album)
  const tools =
    detail ||
    msg ||
    loading ||
    !!result?.failed?.length ||
    !!ids.length ||
    !!(result && pageable(result.source, result.kind))
  const active = tab.current
  const expanded = filterOpen || !!filter
  const closeFilter = () => {
    filterBy('')
    toggleFilter(false)
  }
  const quickFilter = (
    <div className={'page-filter' + (expanded ? ' open' : '')}>
      <button
        aria-label={cn('页内筛选', 'Filter page')}
        aria-expanded={expanded}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (expanded) closeFilter()
          else {
            toggleFilter(true)
            requestAnimationFrame(() => filterInput.current?.focus())
          }
        }}
      >
        <ListFilter size={17} />
      </button>
      <input
        ref={filterInput}
        className="pattern"
        aria-label={cn('筛选当前页', 'Filter current page')}
        disabled={!expanded}
        value={filter}
        placeholder={cn('页内筛选', 'Filter page')}
        onChange={(e) => filterBy(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            e.currentTarget.parentElement?.querySelector('button')?.focus()
            closeFilter()
          }
        }}
        onBlur={() => {
          if (!filter) toggleFilter(false)
        }}
      />
    </div>
  )
  return (
    <>
      <Layer portal>
        {comments && <Comments track={comments} close={() => setComments(undefined)} en={en} />}
      </Layer>
      {!request && !saved && (
        <>
          <div className="explore-heading">
            <h1>{cn('推荐', 'Discover')}</h1>
            <div className="grow" />
            {quickFilter}
            <Btn
              title={cn('刷新推荐', 'Refresh')}
              disabled={loading}
              click={() =>
                result
                  ? void load(
                      result.kind,
                      result.term,
                      result.page,
                      result.name,
                      false,
                      result.source,
                      true
                    )
                  : void load(active)
              }
            >
              <RefreshCw size={16} />
            </Btn>
            <SourcePicker
              value={source}
              options={['ALL', ...Object.keys(channels)]}
              label={cn('推荐音源', 'Discover source')}
              en={en}
              onChange={changeSource}
            />
          </div>
          <BrowseNav active={active} available={available} choose={choose} en={en} />
        </>
      )}
      {result && profileTabs(result.source, result.kind).length > 0 && (
        <div className="row categories profile-tabs">
          {profileTabs(result.source, result.kind).map((kind) => (
            <button
              key={kind}
              className={result.kind === kind ? 'selected' : ''}
              onClick={() => void load(kind, result.term, 1, result.name, false, result.source)}
            >
              {detailTitle(kind, result.source, en)}
            </button>
          ))}
          {result.kind.startsWith('user') && ['QQ', 'DT', 'DB','BI','FS','HK'].includes(result.source) && (
            <Btn
              title={cn('打开来源网页', 'Open source page')}
              click={() =>
                send({
                  type: 'sourcePage',
                  id: entityKey({ kind: 'user', id: result.term, source: result.source })
                })
              }
            >
              <ExternalLink />
            </Btn>
          )}
        </div>
      )}
      <div className={'row discoveryTitle' + (tools ? '' : ' minimal')}>
        {detail && (
          <Btn title="Back" click={pop}>
            <ArrowLeft />
          </Btn>
        )}
        {loading && <LoaderCircle size={16} />}
        <strong
          className={
            request && result?.kind === request.kind && !msg && !retryStatus && !request.name
              ? 'query-label'
              : undefined
          }
        >
          {msg ||
            retryStatus ||
            (saved && result?.kind === 'saved'
              ? ''
              : (result?.source && result.source !== source ? sourceName(result.source) + ' · ' : '') +
                (result?.name || ''))}
        </strong>
        {result && categories.length > 0 && (
          <select
            className="partial recommendation-category"
            aria-label={cn('筛选推荐分类', 'Filter recommendations')}
            disabled={loading}
            value={categories.includes(result.term) ? result.term : ''}
            onChange={(e) => void load(result.kind, e.target.value, 1, result.name, false, result.source)}
          >
            <option value="">{cn('默认分类', 'Default')}</option>
            {categories.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        )}
        {result &&
          ((result.source === 'DT' && result.kind === 'albumId') ||
            (result.source === 'DB' && ['radioId', 'radioPostersId'].includes(result.kind))) && (
            <Btn
              title={cn('打开来源网页', 'Open source page')}
              click={() =>
                send({
                  type: 'sourcePage',
                  id: entityKey({
                    source: result.source,
                    kind: result.source === 'DT' ? 'album' : 'radio',
                    id: result.term
                  })
                })
              }
            >
              <ArrowUpRight />
            </Btn>
          )}
        {!msg && !!result?.failed?.length && (
          <select
            className="partial failed-sources"
            title={
              result.failed.length + cn(' 个来源失败 · 单独重试', ' failed sources · Retry individually')
            }
            disabled={loading}
            aria-label={cn('单独重试', 'Retry source')}
            value=""
            onChange={(e) => {
              const key = e.target.value
              if (key) void retrySite(key)
            }}
          >
            <option disabled value="">
              {cn('重试', 'Retry')} · {result.failed.length}
            </option>
            {result.failed.map((key) => (
              <option value={key} key={key} className="source-option" style={sourceIcon(key)}>
                {sourceName(key)}
              </option>
            ))}
          </select>
        )}
        {msg && (
          <button className="pill" onClick={attempt}>
            {cn('重试', 'Retry')}
          </button>
        )}
        {request && result && quickFilter}
        <div className="grow" />
        {!!ids.length && canPlay && (
          <>
            {selected.length > 0 && <small>{selected.length}</small>}
            <Btn
              title={selected.length ? cn('播放选中', 'Play selected') : cn('播放全部', 'Play all')}
              click={() => send({ type: 'play', ids: playableBatch, index: 0 })}
            >
              <Play />
            </Btn>
            <Btn
              title={selected.length ? cn('选中项入队', 'Append selected') : cn('全部入队', 'Append')}
              click={() => send({ type: 'append', ids: playableBatch })}
            >
              <ListPlus />
            </Btn>
            {!!selected.length && (
              <MenuButton
                title={cn('选中项操作', 'Selection actions')}
                content={
                  <>
                    <Choice icon="favorite" click={() => send({ type: 'like', ids: batch })}>
                      {cn('收藏选中项', 'Favorite selection')}
                    </Choice>
                    <button
                      role="menuitem"
                      disabled={!downloadable.length}
                      onClick={() => downloadable.forEach((id) => send({ type: 'download', id }))}
                    >
                      <Download />
                      <span>{cn('下载选中项', 'Download selection')}</span>
                    </button>
                  </>
                }
              >
                <Ellipsis />
              </MenuButton>
            )}
          </>
        )}
        {result &&
          pageable(result.source, result.kind) &&
          !(result.items.length && result.items.every((t) => t.suggestion)) && (
            <div className="row catalogue-pages">
              <Btn
                title="Previous"
                disabled={result.page <= 1 || loading}
                click={() =>
                  void load(result.kind, result.term, result.page - 1, result.name, false, result.source)
                }
              >
                <ChevronLeft />
              </Btn>
              {result.total
                ? result.page +
                  ' / ' +
                  Math.ceil(result.total / cataloguePageSize(result.source, result.kind))
                : result.page}
              <Btn
                title="Next"
                disabled={loading || result.more === false || result.page >= 500}
                click={() =>
                  void load(result.kind, result.term, result.page + 1, result.name, false, result.source)
                }
              >
                <ChevronRight />
              </Btn>
            </div>
          )}
      </div>
      <div className="scroll catalogue-scroll" ref={view} aria-busy={loading}>
        {result?.photos && (
          <Gallery
            key={result.source + result.kind + result.term + result.page}
            photos={result.photos}
            name={result.name}
            en={en}
            filter={filter}
          />
        )}
        {!result && loading && (
          <div aria-hidden className="album-skeletons">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        )}
        <div className={'tiles' + (feature ? ' featured-grid' : '')}>
          {result?.notes?.filter(matches).map((tag) => (
            <button
              className="pill"
              key={tag}
              onClick={() => void load('byTag', tag, 1, tag, true, result.source)}
            >
              {tag}
            </button>
          ))}
          {cards.map((t, index) => {
            const hero = feature && index < 3
            const url = t.image ? 'light://art/tile-' + entityKey(t) : fallback
            const subtitle = [
              (saved || source === 'ALL' || t.source !== source || !t.by) && sourceName(t.source),
              t.catalogueMatch && cn('目录匹配', 'Catalogue match'),
              t.suggestion && cn('搜索建议', 'Suggestion'),
              t.by
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <Fragment key={entityKey(t)}>
                {feature && index === 3 && (
                  <h2 className="other-charts">
                    <LayoutGrid size={17} />
                    {cn('更多榜单', 'More charts')}
                  </h2>
                )}
                <div className={'tile' + (hero ? ' chart-feature' : '')}>
                  <button onClick={() => openTile(t)}>
                    {hero && (
                      <span
                        className="chart-wash"
                        aria-hidden
                        style={{ backgroundImage: 'url(' + JSON.stringify(url) + ')' }}
                      />
                    )}
                    <img
                      loading="lazy"
                      src={url}
                      alt=""
                      onError={(e) => {
                        if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback
                      }}
                    />
                    <strong>{t.name}</strong>
                    <small>{subtitle}</small>
                    {hero && <ArrowUpRight size={18} aria-hidden />}
                  </button>
                  {resourceMenu(t)}
                  <Btn
                    title={cn('收藏资源', 'Favorite')}
                    click={() => send({ type: 'favorite', key: entityKey(t) })}
                  >
                    <Heart fill={favorite(t) ? 'currentColor' : 'none'} />
                  </Btn>
                </div>
              </Fragment>
            )
          })}
        </div>
        {!!result &&
          !loading &&
          !msg &&
          !songsVisible?.length &&
          !cards.length &&
          !result.notes?.some(matches) &&
          !result.photos?.length &&
          (result.kind === 'saved' && !filter ? (
            <div className="empty saved-empty">
              <Heart size={34} />
              <h2>{cn('还没有收藏', 'No favorites yet')}</h2>
              <p>
                {cn(
                  '在推荐页或搜索结果中点击心形图标，即可在这里查看。',
                  'Use the heart in Discover or Search to save favorites here.'
                )}
              </p>
            </div>
          ) : (
            <p>{cn('没有匹配的内容', 'No matching items')}</p>
          ))}
        <div className={songsVisible?.some((t) => t.video) ? 'video-grid' : undefined}>
          {songsVisible?.map((t, i) => (
            <div
              key={t.id + i}
              className={
                'resource-song' +
                (t.video ? ' video-card' : ' row') +
                (selected.includes(i) ? ' selected' : '')
              }
              onClick={(e) => {
                const button = (e.target as Element).closest('button')
                if (button && !(button.classList.contains('video-poster') && (e.ctrlKey || e.shiftKey)))
                  return
                if (e.shiftKey)
                  selectRows(
                    ids
                      .map((_, j) => j)
                      .filter((j) => j >= Math.min(anchor.current, i) && j <= Math.max(anchor.current, i))
                  )
                else {
                  anchor.current = i
                  selectRows(
                    e.ctrlKey
                      ? selected.includes(i)
                        ? selected.filter((j) => j !== i)
                        : [...selected, i]
                      : [i]
                  )
                }
              }}
              onDoubleClick={(e) => {
                if (!(e.target as Element).closest('button')) play(i, true)
              }}
            >
              {t.video ? (
                <button
                  className="video-poster"
                  title={playable(t.id) ? 'Play' : cn('在来源网站打开', 'Open source page')}
                  aria-label={
                    (playable(t.id) ? cn('播放', 'Play') : cn('在来源网站打开', 'Open source page')) +
                    ' · ' +
                    t.title
                  }
                  onClick={(e) => {
                    if (!e.ctrlKey && !e.shiftKey && e.detail < 2) play(i)
                  }}
                >
                  <img
                    loading="lazy"
                    decoding="async"
                    alt=""
                    src={t.cover || fallback}
                    onError={(e) => {
                      if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback
                    }}
                  />
                  <span className="video-launch">
                    {playable(t.id) ? <Play fill="currentColor" /> : <ExternalLink />}
                  </span>
                  {!!t.duration && <small>{duration(t.duration)}</small>}
                </button>
              ) : (
                <Btn
                  title={playable(t.id) ? 'Play' : cn('在来源网站打开', 'Open source page')}
                  click={() => play(i)}
                >
                  {playable(t.id) ? <Play /> : <ExternalLink />}
                </Btn>
              )}
              {!t.video && t.source && <TrackBadges track={t} en={en} />}
              <div className="song grow">
                <strong data-tip={t.title}>{t.title}</strong>
                <span>
                  <TrackLinks
                    track={t}
                    en={en}
                    navigate={(target) =>
                      void load(target.kind, target.term, 1, target.name, true, target.source)
                    }
                  />
                </span>
              </div>
              <div className={t.video ? 'video-actions' : 'song-actions'}>
                {!t.video && <small>{t.duration ? duration(t.duration) : '—'}</small>}
                <Btn
                  cls="save-resource"
                  title={
                    liked.ids.includes(t.id) ? cn('取消收藏', 'Remove favorite') : cn('收藏', 'Favorite')
                  }
                  click={() => send({ type: 'like', ids: [t.id] })}
                >
                  <Heart fill={liked.ids.includes(t.id) ? 'currentColor' : 'none'} />
                </Btn>
                {playable(t.id) && (
                  <Btn
                    title={cn('添加到播放队列', 'Append')}
                    click={() => send({ type: 'append', ids: [t.id] })}
                  >
                    <ListPlus />
                  </Btn>
                )}
                {resourceMenu(t)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
