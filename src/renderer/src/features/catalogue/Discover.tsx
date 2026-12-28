import { ListViewport } from '../../ui/ListViewport'
import { AccountLink } from '../accounts/AccountNavigation'
import { sectionNames } from './sectionNames'
import { restoredBatches, useBrowsePosition } from '../../ui/useBrowsePosition'
import { recall, remember as saveView, useRecord } from '../../ui/browseMemory'
import { viewId } from '../../../../core/browseMemory'
import { largeCover, tileCover } from '../../../../shared/picture'
import { Reveal } from '../../ui/Disclosure'
import { PageTabs } from '../../ui/PageTabs'
import { LookupSummary, ResultBack } from './LookupSummary'
import { TileButton } from './TileButton'
import { selectedTextIn } from '../../ui/textSelection'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { listDelete, listPrimary, pickRows, rowDestination } from '../../ui/listKeys'
import { FilterInput } from '../../ui/Inputs'
import { blockedShortcut, editingShortcut } from '../../../../shared/keys'
import { ResourceMenu } from '../../ui/ResourceTools'
import { BiliPanel } from './BiliPanel'
import { useChartPreview } from './ChartLeaders'
import { chartRanks, currentChartRow, leaderRank } from '../../../../shared/chartLeaders'
import { localizedCount } from '../../../../shared/playCount'
import { VideoPoster } from './VideoPoster'
import { QqPanel } from './QqPanel'
import { QiPanel } from './QiPanel'
import { Gallery } from './Gallery'
import { profileGlyph } from './ProfileIcon'
import { DetailNavigation, detailOffset, detailRank } from './DetailNavigation'
import { RecommendationChoices } from './RecommendationChoices'
import { XmPanel } from './XmPanel'
import { compareSections, sectionTerm, sourceSectionOwner } from '../../../../shared/sourceSections'
import { favoritePlaylistTag, favoriteVideoTag, localVideoFeed, isRecommendation, recommendationTags } from '../../../../shared/recommendations'
import { supportsSheets } from '../../../../shared/sheets'
import { Icon } from '../../ui/Controls'
import { batchWindow } from '../../../../core/batches'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { appendPage, missedPages, restoredPage, type MissingPages } from '../../../../core/appendPage'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, LoaderCircle } from 'lucide-react'
import type { PlaylistInfo } from '../../../../shared/playlist'
import type { CatalogueTrack, Entity, LyricHit, Track } from '../../../../shared/model'
import { sourceIcon } from '../tracks/TrackBadges'
import { TrackCells, TrackHeading, visiblePlays } from '../tracks/TrackRow'
import { mediaTitle } from '../tracks/mediaTitle'
import { currentEntity, profileTabs, detailTitle } from '../../../../shared/profiles'
import { installedSources, canAttemptPlayback, sourceManifest } from '../../../../shared/sources'
import { canRequestDownload } from '../../../../shared/download'
import { directoryKind } from '../../../../shared/directoryDownload'
import { supports, sourceName, sourcesFor, pageable } from '../../../../shared/catalogue'
import { active as activeTrack, entityKey } from '../../../../shared/model'
import { KugouPanel } from './KugouPanel'
import { relatedTerm, songVideoTerm, videoParent } from '../../../../shared/related'
import { canComment, type CommentTarget, type CommentAuthor } from '../../../../shared/comments'
import { Comments } from '../comments/Comments'
import { CommentMenuItem } from '../comments/CommentMenuItem'
import { api } from '../../audio/audio'
import { SourcePicker, type CatalogueRequest } from './SearchPanel'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { useArtworkMotion, type ArtworkMotion } from '../../lib/entityMotion'
import { PlaylistHeader, CollectionHeader, CommentProfile, entityPageTitle } from './PlaylistHeader'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackShortcuts, SelectionDownloads } from '../tracks/TrackShortcuts'
import { TrackLinks } from '../tracks/TrackLinks'
import { type MenuAnchor, Choice, Layer, MenuButton, PopupMenu, Submenu } from '../../ui/Popups'
import { menuTrigger, useItemMenu } from '../../ui/useItemMenu'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../App'
import fallback from '../../../../../resources/icon/brand/cover.svg'
function LyricExcerpt({ hit, en }: { hit?: LyricHit; en: boolean }) {
  if (!hit)
    return <p className="lyric-excerpt muted">{en ? 'No matching line available' : '暂无匹配的歌词片段'}</p>
  const { text, ranges } = hit
  const part = (start: number, end?: number) => text.slice(start, end).replaceAll('\n', '　')
  return (
    <p className="lyric-excerpt" dir="auto" data-tip={text}
      data-long-hit={(ranges.at(-1)?.[1] ?? 0) > 32 || undefined}>
      {ranges.map(([start, end], i) => (
        <Fragment key={start}>
          {part(ranges[i - 1]?.[1] ?? 0, start)}
          <mark>{part(start, end)}</mark>
        </Fragment>
      ))}
      {part(ranges.at(-1)?.[1] ?? 0)}
    </p>
  )
}

import { anotherPage, isLookup, repeatedSites } from '../../../../shared/lookup'
const focusTargets = 'button:not(:disabled),[tabindex="0"],a[href]'
const noSelection: string[] = []
function restoreResultFocus(node: HTMLDivElement, r: Result) {
  const point = r.focused
  const row = point && node.querySelector<HTMLElement>('[data-result-id="' + CSS.escape(point.key) + '"]')
  if (point && row) {
    node.scrollTop += row.getBoundingClientRect().top - node.getBoundingClientRect().top - point.offset
    const target = row.querySelectorAll<HTMLElement>(focusTargets)[point.part] ?? row
    target.focus({ preventScroll: true })
    return
  }
  if (point && r.kind === 'saved') {
    const entries = node.querySelectorAll<HTMLElement>('[data-favorite-key]')
    const neighbor = entries[Math.min(point.index, entries.length - 1)]
    const fallback =
      neighbor?.querySelector<HTMLElement>(focusTargets) ??
      document.querySelector<HTMLElement>('.favorite-tabs [aria-current]')
    fallback?.focus({ preventScroll: true })
    fallback?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    return
  }
  if (r.focusAt != null && r.focusAt >= 0)
    node.querySelectorAll<HTMLElement>(focusTargets)[r.focusAt]?.focus({ preventScroll: true })
}

type Result = {
  pendingView?: boolean
  // Belongs to the current entity. A sibling response describes only its list.
  detailCard?: {
    info?: PlaylistInfo
    preview?: Entity
    count?: { value: number; loaded: boolean; photos: boolean }
  }
  episodeId?: string
  pendingActions?: boolean
  loadingKey?: number
  settledKey?: number
  incomplete?: boolean
  focusAt?: number
  selection?: { index: number; id: string }[]
  rangeStart?: number
  focused?: { key: string; part: number; offset: number; index: number }
  issues?: Record<string, string>
  ended?:string[]
  responded?:number
  originalOrder?:boolean
  author?: CommentAuthor
  ncGap?: { positions: number[]; unlisted: number }
  album?: PlaylistInfo
  items: Entity[]
  songs: CatalogueTrack[]
  name: string
  kind: string
  term: string
  page: number
  categories?: string[]
  programCategory?: string
  batches?: number
  deferFill?: boolean
  emptyPages?: number
  kg?: import('../../../../shared/kugou').KugouDetails
  xm?: import('../../../../shared/ximalaya').XmDetails
  photos?: import('../../../../shared/model').GalleryPhoto[]
  bili?: import('../../../../shared/bili').BiliDetails
  notes?: string[]
  filter?: string
  source: string
  failed?: string[]
  pending?: MissingPages
  more?: boolean
  total?: number
  y: number
}
import { FavoriteMark, FavoritePinChoice } from '../library/Favorites'
import { favoritePlayable, resourceKey, trackKey, type FavoriteRow } from '../../../../core/favorites'
type DiscoverProps = Pick<Shared, 's' | 'send' | 'en' | 'open'> & {
  onSection?: (id?: string) => void
  initialSection?: string
  initialSource?: string
  memoryScope?: string
  playingPage: () => void
  request?: CatalogueRequest
  entryMotion?: ArtworkMotion
  saved?: {
    kind: Entity['kind'] | 'mv'
    rows: FavoriteRow[]
    more?: () => void
    empty: React.ReactNode
    videoTools?: (ids: string[], menu: React.ReactNode, clear: () => void) => React.ReactNode
  }
  back: () => void
}
export function Discover(props: DiscoverProps) {
  const [source, switchTo] = useState(() => {
    if (props.request?.source) return props.request.source
    const preferred = props.initialSource || (props.memoryScope && recall('source', 'online.' + props.memoryScope))
    const previous = (preferred && (preferred === 'ALL' || sourceManifest(preferred)) && preferred) ||
      (props.s.prefs.rememberSources && props.s.sourceMemory.discover) || 'NC'
    const owner = props.initialSection && sourceSectionOwner(props.initialSection)
    if (owner && props.initialSection && supports(owner, props.initialSection)) return owner
    if (props.initialSection && !supports(previous, props.initialSection))
      return sourcesFor(props.initialSection)[0] || 'ALL'
    return previous === 'ALL' || sourceManifest(previous) ? previous : installedSources[0] || 'ALL'
  })
  const switched = useRef(false)
  function changeSource(id: string) {
    if (id === source) return
    switched.current = true
    if (props.memoryScope) saveView('source', 'online.' + props.memoryScope, id)
    if (props.s.prefs.rememberSources) props.send({ type: 'rememberSource', id: 'discover', name: id })
    if (props.initialSection && sourceSectionOwner(props.initialSection)) props.onSection?.()
    switchTo(id)
  }
  return <Station key={source} {...props} source={source} changeSource={changeSource}
    initialSection={switched.current ? props.memoryScope?.split(':')[1] : props.initialSection} />
}

// Source-specific filters are children of the same artist page. Only the
// request uses the suffixed ID. Header actions always use the artist ID.
function artistSection(kind: string) {
  switch (kind) {
    case 'kgRecentId':
    case 'kgCollaboratorsId':
      return 'artistId'
    case 'kgAlbumsId':
    case 'qqAlbumsId':
      return 'artistAlbumsId'
    case 'kgVideosId':
    case 'qqVideosId':
      return 'artistVideosId'
    default:
      return kind
  }
}

// Keep only the controls for this visit while replacing its rows. The Back
// stack contains parent pages, so it must never supply sibling filters.
function filterChoices(previous: Result | undefined, kind: string, term: string) {
  if (previous?.source === 'XM' && previous.kind === kind && previous.xm?.groups) {
    const groups = previous.xm.groups
    const index = groups.findIndex((group) =>
      group.selected !== term && group.options.some((option) => option.term === term)
    )
    // A parent change invalidates only its descendants. Keep the chosen
    // control interactive while the request for its new list is in flight.
    if (index >= 0) return {
      xm: { groups: [...groups.slice(0, index), { ...groups[index], selected: term }] }
    }
  }
  if (previous?.source === 'KG') {
    const prior = previous.kg
    if (previous.kind === kind && (kind === 'kgBooksId' || kind === 'kgSheetsId'))
      return { kg: { tags: prior?.tags, bookRanks: prior?.bookRanks } }
    if (prior?.chartIssues?.some((option) => option.id === term))
      return { kg: { chartIssues: prior.chartIssues, chartIssue: term } }
    if (kind === 'kgPeriodId' && prior?.periods?.some((option) => option.id === term))
      return { kg: { periods: prior.periods } }
  }
  if (previous?.source === 'QQ' && artistSection(kind) === 'artistVideosId' &&
      artistSection(previous.kind) === 'artistVideosId' &&
      previous.term.replace(/_\d+$/, '') === term.replace(/_\d+$/, ''))
    return { categories: previous.categories }
  return {}
}

function BrowseNav({
  source,
  available,
  active,
  choose,
  en
}: {
  source: string
  available: string[][]
  active: string
  choose: (key: string) => void
  en: boolean
}) {
  return (
    <RecommendationChoices
      sectionSource={source}
      label={en ? 'Discover sections' : '推荐分类'}
      items={available.map(([id, name]) => [id, name])}
      value={active}
      onChange={choose}
      en={en}
    />
  )
}
function Station({
  source,
  request,
  entryMotion,
  saved,
  changeSource,
  s,
  send,
  en,
  back,
  playingPage,
  open,
  initialSection, onSection, memoryScope
}: DiscoverProps & { source: string; changeSource: (id: string) => void }) {
  const cn = (a: string, b: string) => (en ? b : a)
  const inDiscover = !request && !saved
  const kinds = sectionNames(source, en)
  const available = Object.entries(kinds).filter(([key]) => supports(source, key)).sort(compareSections)
  const [filterOpen, toggleFilter] = useState(false)
  const [comments, setComments] = useState<CommentTarget>()
  const [localFilter, setLocalFilter] = useState('')
  const filter = localFilter
  const filterBy = setLocalFilter
  const [selected, selectRows] = useState<number[]>([])
  const tileMenu = useItemMenu()
  const [context, showContext] = useState<{ index: number; id: string; anchor: MenuAnchor }>()
  const anchor = useRef(0),
    filterInput = useRef<HTMLInputElement>(null)
  const tabs = useRef(new Map<string, { current: Result; trail: Result[] }>())
  // Back and tab switching restore serialized cards without another IPC call.
  // Keep the detail count for those snapshots until a fresh result replaces it.
  const detailCounts = useRef(new Map<string, number>())
  const rememberCount = useCallback((info: PlaylistInfo) => {
    const count = info.plays ?? info.item.plays
    if (info.partial || count == null) return
    const key = entityKey(info.item)
    const counts = detailCounts.current
    counts.delete(key)
    if (counts.size >= 96) counts.delete(counts.keys().next().value!)
    counts.set(key, count)
  }, [])
  const scope = 'online.' + (memoryScope ?? 'other') + '.' + source
  const [startSection] = useState(() => {
    const preferred = initialSection ?? (memoryScope && recall('tab', scope))
    return available.find(([key]) => key === preferred)?.[0] ?? available[0][0]
  })
  function rootTerm(id: string) {
    const value = memoryScope && recall('filter', scope + '.' + id)
    if (value && value.length <= 160 && !/[\\/?#@]|:\/\//.test(value)) return value
    return sectionTerm(source, id)
  }
  const tab = useRef(saved ? 'saved' : startSection)
  const episodePicker = useRef<HTMLSelectElement>(null)
  function position(result: Result): Result {
    if (result.source === 'XM') result = { ...result, episodeId: episodePicker.current?.value }
    const selection = selected.map((index) => ({ index, id: ids[index] }))
    // A short provider batch may still be filling when we leave. Restoring
    // it should resume on a visible tail, not replay the interrupted fetch.
    result = { ...result, selection, rangeStart: anchor.current, deferFill: !request && !saved && !history.current.length }
    const active = document.activeElement
    const row = active?.closest<HTMLElement>('[data-result-id]')
    const y = view.current?.scrollTop || 0
    const focusAt = Array.from(view.current?.querySelectorAll(focusTargets) ?? []).findIndex(el => el === active)
    if (!row || !view.current?.contains(row)) return { ...result, filter, y, focusAt, focused: undefined }
    return { ...result, filter, y, focusAt, focused: {
      key: row.dataset.resultId!,
      index: Array.from(view.current.querySelectorAll('[data-result-id]')).indexOf(row),
      part: Array.from(row.querySelectorAll(focusTargets)).findIndex(el => el === active),
      offset: row.getBoundingClientRect().top - view.current.getBoundingClientRect().top
    }}
  }
  const restoring = useRef<Result | undefined>(undefined)
  function restorePage(page: Result) {
    restoring.current = page
    filterBy(page.filter || '')
    toggleFilter(!!page.filter)
    show(page)
  }
  function remember() {
    // A pending filter is only a placeholder. Its request will be superseded
    // when switching tabs and must never become a cached empty page.
    if (result?.pendingView || msg) {
      tabs.current.delete(tab.current)
      return
    }
    if (result)
      tabs.current.set(tab.current, {
        current: position(result),
        trail: history.current
      })
  }
  function choose(id: string) {
    // Refresh has its own button. A repeat click must not reset a loaded
    // cursor, cancel the in-flight filter, or replay the first page.
    if (id === tab.current && !history.current.length) return
    resumeDetail.current = undefined
    if (memoryScope) saveView('tab', scope, id)
    onSection?.(id)
    remember()
    tab.current = id
    const page = tabs.current.get(id)
    if (!page) {
      history.current = []
      show(undefined)
      filterBy('')
      toggleFilter(false)
      void load(id, rootTerm(id))
      return
    }
    token.current++
    status('')
    wait(false)
    error('')
    history.current = page.trail
    restorePage({ ...page.current })
  }
  const [retryStatus, status] = useState('')
  const [result, show] = useState<Result>(),
    [msg, error] = useState(''),
    [fetching, wait] = useState(false)
  const history = useRef<Result[]>([]),
    token = useRef(0),
    view = useRef<HTMLDivElement>(null)
  const loading = fetching || result?.loadingKey != null
  const rootView = !!memoryScope && !history.current.length && result?.kind === tab.current && !result?.pendingView
  const sectionKey = scope + '.' + tab.current
  useRecord('text', sectionKey, filter, rootView && !msg)
  const resumeDetail = useRef(!!memoryScope && s.prefs.rememberDetails ? recall('detail', sectionKey) : undefined)
  useLayoutEffect(() => {
    if (!memoryScope || !result || result.pendingView || msg) return
    const target = resumeDetail.current
    resumeDetail.current = undefined
    if (target && rootView && tab.current === startSection) {
      const item = result.items.find((entry) => viewId(entityKey(entry)) === target)
      if (item && ['album','artist','playlist','radio','rank'].includes(item.kind) &&
          supports(item.source || source, item.kind + 'Id')) {
        void load(item.kind + 'Id', item.id, 1, item.name, true, item.source || source)
        return
      }
    }
    if (rootView) saveView('detail', sectionKey, '')
    else if (history.current.length === 1) {
      const item = history.current[0].items.find((entry) =>
        currentEntity(result, entry.source || source, entry.kind, entry.id))
      if (item) saveView('detail', sectionKey, viewId(entityKey(item)))
    }
  }, [result, msg])
  const { collections } = useMotion(s.prefs)
  usePaneMotion(view, tab.current, collections)
  const localMotion = useArtworkMotion(collections)
  const covers = entryMotion ?? localMotion
  const captureCover = covers.capture
  const leaders = useChartPreview({ s, en, send }, (kind, id, site, title, cover) => {
    captureCover(cover)
    if (kind === 'biliInfoId' && site === 'BI') {
      void window.light.openBiliDetails(id, title.slice(0, 240))
      return
    }
    void load(kind, id, 1, title, true, site)
  })
  const returning = useRef<Result | null>(null)
  // Restore scroll and focus before measuring the destination. A deferred
  // callback could otherwise move a different result after a rapid reopen.
  useLayoutEffect(() => {
    const node = view.current
    const previous = returning.current
    returning.current = null
    if (!node || !result) return
    node.scrollTop = result.y
    if (previous === result) restoreResultFocus(node, result)
  }, [result])
  const positionKey = (kind: string, term: string, text: string) =>
    scope + '.' + kind + '.' + viewId(term + '\n' + text)
  // A sibling view starts at the visible card or the first row below the
  // pinned tabs. Back already restores the precise row from this visit.
  const scrollKey = result && !result.pendingView && !result.detailCard && (result.items.length || result.songs.length)
    ? rootView ? positionKey(result.kind, result.term, filter)
      : result.kind === 'saved' ? 'favorites.' + saved?.kind
      : !request && memoryScope ? sectionKey + '.detail.' + viewId(result.source + ':' + result.kind + ':' + result.term) : ''
    : ''
  const itemCount = Math.max(result?.items.length ?? 0, result?.songs.length ?? 0)
  const portions = batchWindow(s.prefs.pageSize, result?.batches ?? 1, itemCount)
  const batched =
    !!result && !result.xm?.latestByAlbum && !filter && result.kind !== 'saved' && !result.kind.endsWith('Id') && result.kind !== 'tags'
  useBrowsePosition(view, scrollKey, rootView && batched ? { visible: Math.min(itemCount, portions.limit) } : undefined)
  useLayoutEffect(() => {
    if (result) covers.arrive(view.current)
  }, [result, covers])
  const matches = (text: string) => text.toLowerCase().includes(filter.toLowerCase())
  const liked = s.lists.find((l) => l.id === 'liked')
  const savedVideos =
    result?.kind === 'saved' && (!saved || saved.kind === 'mv')
      ? saved?saved.rows.flatMap(r=>r.track?[r.track]:[]):(liked?.ids ?? []).map((id) => s.tracks[id]).filter((t) => t?.video)
      : []
  const section = result?.kind ?? tab.current
  const station = result?.source ?? source
  const [feed, setFeed] = useState<{ kind: string; source: string; tags: string[]; failed: string[] }>()
  const [tagRefresh, reloadTags] = useState(0)
  const lastRefresh = useRef(0)
  useEffect(() => {
    if (!isRecommendation(section) || saved || request) return
    let disposed = false
    const force = lastRefresh.current !== tagRefresh
    lastRefresh.current = tagRefresh
    const update = () =>
      void api
        .recommendationTags(section, station, force)
        .then((data) => {
          if (!disposed) setFeed({ kind: section, source: station, ...data })
        })
        .catch(() => {
          if (!disposed) setFeed({ kind: section, source: station, tags: [], failed: [station] })
        })
    update()
    return () => {
      disposed = true
    }
  }, [station, section, tagRefresh, !!saved, !!request])
  const currentFeed = feed?.kind === section && feed.source === station ? feed : undefined
  const categories = useMemo(
    () =>
      !isRecommendation(section)
        ? []
        : [
            ...new Set([
              ...recommendationTags(station, section),
              ...(currentFeed?.tags || []),
              ...(result?.source === 'QQ' && ['artistVideosId', 'qqVideosId'].includes(result.kind)
                ? []
                : result?.categories || []).filter(
                (t) => section !== 'hotRadio' || !t.startsWith('分类 - ')
              ),
              ...(result?.term ? [result.term] : [])
            ])
          ],
    [section, station, currentFeed, result?.categories, result?.term]
  )
  const categoryOptions = useMemo(
    () => [
      ['', en ? 'Default' : '默认分类'] as const,
      ...categories.map((tag) => {
        if (!en || station !== 'YY') return [tag, tag] as const
        const label = tag === '韩语 · 官网会话' ? 'Korean · Website session'
          : tag === '音悦人 · 官网会话' ? 'Creators · Website session'
          : tag === favoritePlaylistTag ? 'Videos in saved playlists'
          : tag === favoriteVideoTag ? 'Artists from local favorites'
          : tag === '韩语' ? 'Korean' : tag === '音悦人' ? 'YinYueTai creators' : tag
        return [tag, label] as const
      })
    ],
    [categories, en, station]
  )
  const canPage =
    !!result && (pageable(result.source, result.kind) || !!(result.term && isRecommendation(result.kind)))
  const lyricSearch = result?.kind === 'lyricSearch'
  const resultSongs: CatalogueTrack[] | undefined =
    result?.kind === 'saved' ? savedVideos : batched ? result.songs.slice(0, portions.limit) : result?.songs
  const resultPositions: number[] = []
  const songsVisible = filter
    ? resultSongs?.filter((t, i) => {
        const visible = matches([t.title, t.artist, t.album, t.source, sourceName(t.source), t.lyricHit?.text].join(' '))
        if (visible) resultPositions.push(i)
        return visible
      })
    : resultSongs
  const hasVideo = !!songsVisible?.some(t => t.video)
  const showPlays = !!songsVisible?.some(t => !t.video && visiblePlays(s.tracks[t.id] ?? t, s.prefs) != null)
  const ids = songsVisible?.map((t) => t.id) || []
  const batch = selected.length
    ? [...selected]
        .sort((a, b) => a - b)
        .map((i) => ids[i])
        .filter(Boolean)
    : ids
  const favorites = useMemo(() => new Set(liked?.ids), [liked?.ids])
  const allLiked = batch.length > 0 && batch.every((id) => favorites.has(id))
  const appended = useRef<Result | undefined>(undefined)
  async function moreResults(current: Result) {
    if (batched && portions.pending) {
      const next = { ...current, batches: portions.next, y: view.current?.scrollTop || 0 }
      appended.current = next
      show(next)
      return
    }
    const key = ++token.current
    const { kind, term, source } = current
    const page = current.page + 1
    const data = current.ended
      ? await api.lookup({
          kind,
          term,
          page,
          source,
          ended: current.ended,
          category: current.programCategory,
          originalOrder: current.originalOrder
        })
      : undefined
    const ended = data ? repeatedSites([...current.items, ...current.songs], data) : undefined
    const r = data
      ? { ...data, photos: undefined, ncGap: undefined, kg: undefined, xm: undefined }
      : await api.discover(kind, term, page, source, false, {
          category: current.programCategory,
          fromPlayer: request?.fromPlayer
        })
    if (key !== token.current) return
    if (r.failed?.length && !r.items.length && !r.songs.length && !r.photos?.length && !r.notes?.length)
      throw Error('unavailable')
    // Do not mix two different cursors if the provider recovers between pages.
    if (kind === 'xmLatest' && !!current.xm?.latestByAlbum !== !!r.xm?.latestByAlbum) {
      await load(kind, term, 1, current.name, false, source, true)
      return
    }
    const previousPeriod = current.songs[0]?.chart?.period
    const period = r.songs[0]?.chart?.period
    if (previousPeriod && period && previousPeriod !== period) {
      await load(kind, term, 1, current.name, false, source, true)
      return
    }
    const items = appendPage(current.items, r.items, entityKey)
    // A playlist is an ordered sequence. Identical IDs on two consecutive
    // pages can represent two distinct positions in the same list.
    const songs =
      (kind === 'albumId' || kind === 'playlistId') &&
      r.songs.length &&
      (r.total != null || current.total != null || (kind === 'playlistId' && source === 'YY'))
        ? [...current.songs, ...r.songs]
        : appendPage(current.songs, r.songs, (t) => t.id)
    const photos = r.photos ? appendPage(current.photos || [], r.photos, (t) => t.src) : current.photos
    const notes = r.notes ? appendPage(current.notes || [], r.notes, (t) => t) : current.notes
    const subjects = r.xm?.subjects && appendPage(current.xm?.subjects || [], r.xm.subjects, t => t.id)
    const added =
      (subjects?.length || 0) > (current.xm?.subjects?.length || 0) ||
      !!r.kg?.unavailable ||
      items !== current.items ||
      songs !== current.songs ||
      (photos?.length || 0) > (current.photos?.length || 0) ||
      (notes?.length || 0) > (current.notes?.length || 0)
    const pending = missedPages(current.pending, page, r.failed)
    const merged: Result = {
      ...current,
      xm: subjects ? { ...current.xm, subjects } : current.xm?.latestByAlbum
        ? { ...current.xm, missingUpdates: (current.xm.missingUpdates || 0) + (r.xm?.missingUpdates || 0) }
        : current.xm,
      kg: r.kg?.unavailable
        ? {
            ...current.kg,
            unavailable: (current.kg?.unavailable || 0) + r.kg.unavailable,
            unavailablePositions: [
              ...(current.kg?.unavailablePositions || []),
              ...(r.kg.unavailablePositions || [])
            ]
          }
        : current.kg,
      bili: 'bili' in r && r.bili ? r.bili : current.bili,
      ncGap: r.ncGap ? {
        positions: [...(current.ncGap?.positions || []), ...r.ncGap.positions],
        unlisted: r.ncGap.unlisted
      } : current.ncGap,
      issues: data ? { ...current.issues, ...data.issues } : current.issues,
      ended,
      batches: batched ? portions.next : current.batches,
      deferFill: false,
      items,
      songs,
      photos,
      notes,
      emptyPages: added ? 0 : (current.emptyPages || 0) + 1,
      more:
        (data && ended ? anotherPage(data,ended) : r.more !== false) &&
        (added ||
          (source === 'YY' && localVideoFeed(term) && r.more === true) ||
          !!(
            r.more &&
            !current.emptyPages &&
            !r.items.length &&
            !r.songs.length &&
            !r.photos?.length &&
            !r.notes?.length
          )),
      total: r.total ?? current.total,
      pending,
      failed: Object.keys(pending),
      categories: r.categories?.length ? r.categories : current.categories,
      page,
      y: view.current?.scrollTop || 0
    }
    appended.current = merged
    show(merged)
  }
  const [attempt, setAttempt] = useState<() => void>()
  // A pin or a sort can replace the item at a selected position without changing the count.
  const savedOrder = result?.kind === 'saved' ? ids : undefined
  const previousSaved = useRef<{ result: typeof result; filter: string; ids: string[] } | undefined>(undefined)
  const previewRows = useRef<{ key: number; ids: string[] } | undefined>(undefined)
  useLayoutEffect(() => {
    const savedBefore = previousSaved.current
    const sameList = savedOrder && savedBefore && savedBefore.result === result && savedBefore.filter === filter
    if (sameList && savedBefore.ids.length === ids.length && ids.every((id, i) => id === savedBefore.ids[i])) return
    previousSaved.current = savedOrder ? { result, filter, ids } : undefined
    const prior = sameList ? savedBefore : previewRows.current
    previewRows.current = result?.loadingKey == null ? undefined : { key: result.loadingKey, ids }
    if (result && appended.current === result) {
      appended.current = undefined
      return
    }
    const snapshot = restoring.current
    restoring.current = undefined
    const late = prior && (!('key' in prior) || prior.key === result?.settledKey)
    const picked = late
      ? selected.map((index) => ({ index, id: prior.ids[index] }))
      : snapshot && snapshot === result ? snapshot.selection : undefined
    // Preserve duplicate playlist entries by position. If rows have moved,
    // only restore a selection when its original track can still be found.
    const restored = new Set<number>()
    const start = late ? anchor.current : snapshot?.rangeStart
    let nextAnchor: number | undefined
    let positions: Map<string, number> | undefined
    for (const { index, id } of picked || []) {
      if (!id) continue
      if (ids[index] !== id) positions ??= new Map(ids.map((value, i) => [value, i]))
      const at = ids[index] === id ? index : positions?.get(id)
      if (at == null) continue
      restored.add(at)
      if (index === start) nextAnchor = at
    }
    selectRows([...restored])
    showContext(undefined)
    anchor.current = nextAnchor ?? restored.values().next().value ?? 0
  }, [result, filter, savedOrder])
  async function retrySite(site: string) {
    if (!result || loading || !result.failed?.includes(site)) return
    const key = ++token.current
    wait(true)
    status('')
    try {
      const page = result.pending?.[site]?.[0] ?? result.page
      const data = result.ended ? await api.lookup({kind:result.kind,term:result.term,page,source:site,retry:true,category:result.programCategory}) : await api.discover(result.kind, result.term, page, site, true, {
        fromPlayer: request?.fromPlayer,
        category: result.programCategory
      })
      if (token.current !== key) return
      if (data.failed?.includes(site)) throw Error('unavailable')
      const pending = restoredPage(result.pending, site, page)
      const updated={
        ...result,
        ended: page===result.page&&data.more?result.ended?.filter(key=>key!==site):result.ended,
        responded: (result.responded??0)+(page===1?1:0),
        categories: data.categories?.length ? data.categories : result.categories,
        items: appendPage(result.items, data.items, entityKey),
        songs: appendPage(result.songs, data.songs, (t) => t.id),
        notes: Array.from(new Set([...(result.notes || []), ...(data.notes || [])])),
        failed: Object.keys(pending),
        pending,
        more:
          result.more ||
          (page === result.page &&
            pageable(site, result.kind) &&
            data.more !== false &&
            !!(data.songs.length || data.items.length)),
        y: view.current?.scrollTop || 0
      }
      appended.current=updated
      show(updated)
      if (!data.items.length && !data.songs.length && !data.notes?.length)
        status(sourceName(site) + cn(' 没有匹配结果', ' returned no matches'))
    } catch {
      if (token.current === key)
        status(sourceName(site) + cn(' 仍不可用，可再次重试', ' remains unavailable. Try again.'))
    } finally {
      if (token.current === key) wait(false)
    }
  }
  // A detail can outlive a preview request, or the user can return before
  // it finishes. Preserve the stored position or the live scroll, respectively.
  function settlePreview(key: number, data?: import('../../../../shared/lookup').SearchPage) {
    const complete = (entry: Result): Result => ({
      ...entry, ...data, loadingKey: undefined, settledKey: key, incomplete: !data,
      pending: data ? missedPages(undefined, entry.page, data.failed) : entry.pending
    })
    history.current = history.current.map((entry) => entry.loadingKey === key ? complete(entry) : entry)
    const y = view.current?.scrollTop || 0
    show((entry) => entry?.loadingKey === key ? { ...complete(entry), y } : entry)
  }
  async function load(
    kind: string,
    term: string = sectionTerm(source, kind),
    page = 1,
    name = kinds[kind],
    push: boolean | 'replace' = false,
    target = source,
    force = false,
    programCategory = '',
    author?: CommentAuthor,
    originalOrder=result?.originalOrder??false
  ) {
    if (!force && page === 1 && !msg && !request && !saved &&
        kind === tab.current && result?.kind === kind && result.source === target && result.term === term &&
        !history.current.length && push !== true) return
    if (push === true && kind.endsWith('Id') && currentEntity(result, target, kind.slice(0, -2), term)) return
    // Commit the user's last choice before starting I/O. An interrupted
    // request never gets a result render, and a detail ID is not a filter.
    const atRoot = memoryScope && page === 1 && push !== true && !history.current.length &&
      kind === tab.current && target === source
    const changingFilter = atRoot && result?.kind === kind && result.term !== term
    if (changingFilter && !force) {
      resumeDetail.current = undefined
      saveView('filter', sectionKey, term)
      saveView('detail', sectionKey, '')
    }
    const sameDetail = push === 'replace' && result?.source === target && (
      (views.includes(artistSection(kind)) &&
        (kind === artistSection(kind) ? term : term.replace(/_\d+$/, '')) === profileTerm) ||
      (rankId && rankId === detailRank(target, kind, term))
    )
    const detailCard = sameDetail && result
      ? result.detailCard ?? { info: result.album, preview, count }
      : undefined
    if (detailCard && result) {
      name = result.name
      author = result.author
    }
    const startY = detailCard ? detailOffset(view.current) : 0
    const choices = push === 'replace' || (force && result?.kind === kind && result.term === term)
      ? filterChoices(result, kind, term)
      : {}
    const key = ++token.current
    if (force && isRecommendation(kind)) reloadTags((n) => n + 1)
    status('')
    wait(true)
    // Give the destination the whole pane before its request resolves. This
    // also leaves a working Back action while loading, retrying or offline.
    const root = !push && kind === tab.current && result?.kind !== kind &&
      (sourceSectionOwner(kind) === target || (atRoot && isRecommendation(kind)))
    const filtering = changingFilter && isRecommendation(kind)
    if (page === 1 && (push || root || filtering || (!result && (kind.endsWith('Id') || request?.name)))) {
      if (push === true && result && !(loading && result.pendingView)) {
        history.current = [...history.current.slice(-23), position(result)]
      }
      filterBy('')
      // A second navigation can arrive before this placeholder receives any rows.
      show({
        ...(filtering ? { categories: result?.categories } : choices),
        items: [], songs: [], kind, term, name, page, source: target, detailCard, y: startY,
        more: false, author, pendingView: true, pendingActions: push === 'replace' && (result?.pendingActions || canPlay)
      })
      toggleFilter(false)
    }
    if (author?.local) {
      wait(false)
      error('')
      return
    }
    setAttempt(() => () => void load(kind, term, page, name, detailCard ? 'replace' : false, target, true, programCategory, author))
    error('')
    let previewed = false
    try {
      const interactive=!push&&!request?.fromPlayer&&!request?.name&&request?.kind===kind&&isLookup(kind)
      const data=interactive?await api.lookup({kind,term,page,source:target,category:programCategory,retry:force,originalOrder},partial=>{
        if (key !== token.current) return
        previewed=true
        filterBy('')
        show({...partial,loadingKey:key,kind,term,page,name,source:target,programCategory,originalOrder,y:0,more:false})
      }):undefined
      if (data && previewed && key !== token.current) return settlePreview(key, data)
      const { items, songs, notes, failed, more, total, photos, categories, album, ncGap, bili, kg, xm } =
        kind === 'saved'
          ? {
              items: s.favorites,
              bili:undefined,
              ncGap: undefined,
              album: undefined,
              songs: [],
              notes: undefined,
              failed: undefined,
              photos: undefined,
              kg: undefined,
              xm: undefined,
              categories: undefined,
              more: undefined,
              total: undefined
            }
          : data?{...data,photos:undefined,album:undefined,ncGap:undefined,bili:undefined,kg:undefined,xm:undefined}:await api.discover(kind, term, page, target, force, {
              category: programCategory,
              fromPlayer: request?.fromPlayer
            }, (rows) => {
              if (key !== token.current) return
              previewed = true
              filterBy('')
              show({ items: [], songs: rows, kind, term, page, name, source: target, author, detailCard, y: detailCard ? view.current?.scrollTop || 0 : 0, more: false })
            })
      if (key !== token.current) return
      if (
        !data?.failed.length &&
        !songs.length &&
        !items.length &&
        !notes?.length &&
        !photos?.length &&
        !bili &&
        !kg && !xm &&
        !album && !ncGap &&
        kind !== 'saved' &&
        !(more && (kind.endsWith('Id') || (target === 'KG' && kind === 'mvTop') ||
          (target === 'YY' && localVideoFeed(term)))) &&
        !(target === 'QQ' && ['related', 'programSearch', 'qqLists'].includes(kind)) &&
        !detailCard && !profileTabs(target, kind, term).length
      ) {
        if (!data) error(
          failed?.length
            ? cn('未能加载 ', 'Unavailable ') + failed.map(sourceName).join(' · ')
            : term === favoritePlaylistTag && target === 'YY'
              ? cn('暂无更多作品。可先在精选悦单中收藏音悦台悦单。', 'No more videos. Save a YinYueTai playlist first.')
            : term === favoriteVideoTag && target === 'YY'
              ? cn('暂无更多作品。可先收藏带艺人信息的音悦台 MV。', 'No more videos. Save a YinYueTai MV with artist credits first.')
              : cn('没有可用内容', 'No results')
        )
        if (page === 1 && (data || isRecommendation(kind) || categories?.length))
          show({
            ended: data?.ended,
            responded: data?.responded,
            issues: data?.issues,
            originalOrder,
            items: [],
            songs: [],
            kind,
            term,
            name,
            page,
            source: target,
            y: 0,
            more: false,
            failed,
            pending: missedPages(undefined, page, failed),
            categories: choices.categories?.length ? choices.categories : categories,
            programCategory
          })
        return
      }
      if (kind !== 'saved') for (const item of items) detailCounts.current.delete(entityKey(item))
      if (album) rememberCount(album)
      const text = atRoot ? recall('text', scope + '.' + kind) ?? '' : ''
      if (!previewed) {
        filterBy(text)
        toggleFilter(!!text)
      }
      const next:Result={
        batches: atRoot && !text
          ? restoredBatches(positionKey(kind, term, text), Math.max(items.length, songs.length), s.prefs.pageSize)
          : undefined,
        ended:data?.ended, responded:data?.responded, issues:data?.issues, originalOrder,
        items,
        songs,
        ncGap,
        album,
        kg: choices.kg ? {
          ...kg,
          tags: kg?.tags?.length ? kg.tags : choices.kg.tags,
          bookRanks: choices.kg.bookRanks?.length ? choices.kg.bookRanks : kg?.bookRanks,
          periods: kg?.periods?.length ? kg.periods : choices.kg.periods,
          chartIssues: kg?.chartIssues?.length ? kg.chartIssues : choices.kg.chartIssues,
          chartIssue: kg?.chartIssue ?? choices.kg.chartIssue
        } : kg,
        xm,
        bili,
        notes,
        failed,
        pending: missedPages(undefined, page, failed),
        more,
        total,
        photos,
        categories: choices.categories?.length ? choices.categories : categories,
        programCategory,
        author,
        kind,
        term,
        page,
        name,
        source: target,
        detailCard,
        y: previewed || detailCard ? view.current?.scrollTop || 0 : 0
      }
      if (previewed) next.settledKey = key
      if(data&&!items.length&&!songs.length&&data.failed.length){
        const issue=Object.values(data.issues)[0]
        status(data.responded?cn('已有来源返回，暂无匹配','No matches from responding sources'):
          issue==='hfMaintenance'?cn('HiFiTi 正在维护，请稍后重试。','HiFiTi is under maintenance. Try again later.'):
          issue==='yyDns'?cn('音悦台搜索域名解析失败，可粘贴公开 MV 链接。','Search DNS lookup failed. Paste a public YinYueTai MV link.'):
          issue==='yyProtocol'?cn('音悦台要求官网请求信息（1102）','YinYueTai requires website request information (1102)'):
          issue==='timeout'?cn('请求超时','Request timed out'):issue==='restricted'?cn('来源限制访问','Access restricted'):cn('暂时无法访问音源','Sources unavailable'))
      }
      show(next)
    } catch (e) {
      if (previewed) settlePreview(key)
      if (key === token.current) {
        if (page === 1 && isRecommendation(kind))
          show({ items: [], songs: [], kind, term, name, page, source: target, y: 0, more: false })
        const reason = /catalog-(\w+)/.exec(String(e))?.[1]
        if (target === 'DB' && page === 1 && kind === 'radioId' && reason === 'restricted') {
          const film = history.current.at(-1)?.items.find(
            (t) => t.source === 'DB' && t.kind === 'radio' && t.id === term
          )
          if (film?.image) {
            show({ items: [], songs: [], kind, term, name, page, source: target, detailCard, y: startY, more: false,
              photos: [{ src: 'light://art/tile-' + entityKey(film), title: film.name }] })
            status(cn('图集受限，仅显示搜索海报', 'Gallery restricted. Showing the search poster.'))
            return
          }
        }
        error(
          (
            {
              hfMaintenance: cn('HiFiTi 正在维护，请稍后重试。', 'HiFiTi is under maintenance. Try again later.'),
              yyWebsite: cn('官网频道加载失败，可切回默认分类查看精选悦单。', 'Website channel unavailable. Choose Default for selected playlists.'),
              yyProtocol: cn('音悦台要求官网请求信息（1102），请在官网查看。', 'YinYueTai requires website request information (1102). Open the website.'),
              yyDns: cn('无法解析音悦台服务域名，可尝试公开 MV 或悦单链接。', 'YinYueTai service name could not be resolved. Try a public MV or playlist link.'),
              certificate: cn('来源证书验证失败，连接已停止', 'Source certificate validation failed'),
              restricted: target === 'HK' && kind === 'mv'
                ? cn('好看视频搜索受限，可粘贴公开视频链接或输入 vid: 加视频编号。', 'Haokan search is restricted. Paste a public video link or enter vid: followed by the video ID.')
                : target === 'XM' && /^radio(Desc)?Id$/.test(kind) && /^\d+$/.test(term)
                ? cn('喜马拉雅限制了此专辑的节目列表', 'Ximalaya restricts the episode list for this album')
                : cn('来源限制访问', 'Access restricted'),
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
  function openKugou(kind: string, id: string, label: string) {
    const parent = history.current.at(-1)
    if (result?.kind === 'kgBookSearch' && kind === 'kgBooksId' && parent?.kind === kind)
      return pop()
    const sample = kind === 'kgSheetsId' && /^pick_\d+_[1-9]\d*$/.test(id)
    if (!sample && kind === 'kgSheetsId' && parent?.kind === kind) {
      // A collection's sample list is a detail. Leaving it via another
      // section must also leave the collection's saved parent behind.
      if (parent.term === id) return pop()
      history.current.pop()
    }
    const child = sample || (kind === 'kgBookSearch' && result?.kind !== kind)
    const name = result && artistSection(kind).startsWith('artist') ? result.name : label
    void load(kind, id, 1, name, child ? true : 'replace', 'KG')
  }
  function pop() {
    token.current++
    status('')
    wait(false)
    error('')
    captureCover(view.current?.querySelector<HTMLImageElement>('.playlist-cover'))
    const r = history.current.pop()
    if (r) {
      returning.current = r
      restorePage(r)
    } else back()
  }
  useEffect(() => {
    if (request?.coverOrigin) captureCover(request.coverOrigin)
    if (saved) void load('saved')
    else if (request)
      void load(
        request.kind,
        request.term,
        1,
        request.name || request.term,
        false,
        request.source,
        false,
        '',
        request.author
      )
    else {
      onSection?.(startSection)
      void load(startSection, rootTerm(startSection))
    }
    return () => {
      token.current++
      if (request && isLookup(request.kind) && !request.fromPlayer && !request.name)
        api.cancelLookup(request.kind)
    }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        !view.current || view.current.closest('[hidden],[inert]') ||
        blockedShortcut(e)
      )
        return
      if ((history.current.length || request) && !e.defaultPrevented && !e.isComposing && e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        pop()
      }
      const primary = listPrimary(e)
      if ((entityPage || (!saved && !request)) && primary && e.key.toLowerCase() === 'f') {
        toggleFilter(true)
        e.preventDefault()
        requestAnimationFrame(() => filterInput.current?.focus())
      }
      if (editingShortcut(e) || !ids.length) return
      if (primary && e.key.toLowerCase() === 'i') {
        e.preventDefault()
        if (e.repeat) return
        const picked = new Set(selected)
        selectRows(ids.map((_, i) => i).filter((i) => !picked.has(i)))
      }
      if (primary && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        selectRows(ids.map((_, i) => i))
      }
      if (e.key === 'Escape' && selected.length) {
        e.preventDefault()
        selectRows([])
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const entityKeys=useMemo(()=>new Set(s.favorites.map(entityKey)),[s.favorites])
  function favorite(t: Entity) {
    return entityKeys.has(entityKey(t))
  }
  const playable = (id: string) => {
    const t = s.tracks[id]
    return result?.kind === 'saved' || result?.kind === 'rankId' ? favoritePlayable(t) : canAttemptPlayback(t)
  }
  const readyIds = ids.filter(playable)
  const playableBatch = batch.filter(playable)
  function play(index: number, doubleClick = false) {
    const song = songsVisible?.[index]
    if(result?.kind==='saved'&&song?.missing)return send({type:'checkFiles',list:'liked'})
    if (song?.source && !playable(song.id)) {
      send({ type: 'sourcePage', id: song.id })
      return
    }
    if (song && playable(song.id)) {
      const original = !s.prefs.filteredQueue && filter && resultSongs
      const at = original ? resultPositions[index] ?? -1 : -1
      const scope = at>=0 ? resultSongs!.map(t=>t.id) : ids
      send({type:'play',doubleClick,ids:at>=0 ? scope.filter(playable) : readyIds,
        index:scope.slice(0,at>=0?at:index).filter(playable).length})
    }
    if (songsVisible?.[index]?.video) playingPage()
  }
  const canPlay = !!playableBatch.length
  const downloadable = batch.filter((id) => canRequestDownload(s.tracks[id]))
  function openTile(t: Entity, card: HTMLElement) {
    const station = t.source || 'NC',
      kind = t.kind + 'Id'
    if ((station === 'DB' && /^(?:book|game)_/.test(t.id)) || !supports(station, kind))
      return send({ type: 'sourcePage', id: entityKey(t) })
    captureCover(card.querySelector<HTMLImageElement>('img'))
    void load(kind, t.id, 1, t.name, true, station)
  }
  function rowMenu(index: number, at: NonNullable<typeof context>['anchor']) {
    if (!selected.includes(index)) {
      selectRows([index])
      anchor.current = index
    }
    showContext({ index, id: ids[index], anchor: at })
  }
  const chartRow = result?.kind === 'rankId' ? currentChartRow(ids, s) : undefined
  const playingId = chartRow === undefined ? activeTrack(s)?.id : undefined
  const currentRow = context && songsVisible?.[context.index]
  function savedKey(t: Entity | Track) {
    if (!saved || result?.kind !== 'saved') return
    return 'kind' in t ? resourceKey(t) : trackKey(t.id)
  }
  function favoriteMark(t: Entity | Track) {
    const key = savedKey(t)
    return key && s.favoriteMeta?.[key]?.pinned ? <FavoriteMark en={en} /> : null
  }
  function resourceActions(t: Entity | Track) {
    const term = relatedTerm(t)
    const title = cn('相关推荐', 'Related')
    const tile = 'kind' in t
    const videoSong = !tile && songVideoTerm(t)
    const key = savedKey(t)
    if (!key && tile && !t.image && !term && !canComment(t)) return null

    return (
      <>
        {key && <FavoritePinChoice favoriteKey={key} s={s} send={send} en={en} />}
        {tile ? (
          canComment(t) && (
            <CommentMenuItem target={t} label={cn('查看评论', 'Comments')} onClick={() => setComments(t)} />
          )
        ) : (
          <TrackShortcuts track={t} jobs={s.jobs} en={en} send={send} open={open} />
        )}
        {!tile && t.source === 'BI' && t.resourceId && result?.kind !== 'biliInfoId' && (
          <button role="menuitem" onClick={() => void window.light.openBiliDetails(t.resourceId!, t.title.slice(0, 240))}>
            <Icon name={t.video ? 'videoInfo' : 'songInfo'} />
            <span>{cn('哔哩哔哩详情', 'Bilibili details')}</span>
          </button>
        )}
        {!tile && videoSong && (
          <button
            role="menuitem"
            onClick={() =>
              void load(
                'songVideosId',
                videoSong,
                1,
                cn('相关视频', 'Related videos') + ' · ' + t.title,
                true,
                t.source
              )
            }
          >
            <Icon name="relatedVideos" />
            <span>{cn('相关视频', 'Related videos')}</span>
          </button>
        )}
        {!tile && videoParent(t) && (
          <button
            role="menuitem"
            onClick={() =>
              void load(
                'partsId',
                videoParent(t),
                1,
                cn('视频分集', 'Video parts') + ' · ' + t.title,
                true,
                'BI'
              )
            }
          >
            <Icon name="videoParts" />
            <span>{cn('视频分集', 'Video parts')}</span>
          </button>
        )}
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
            <Icon name="relatedItems" />
            <span>{title}</span>
          </button>
        )}
        <ResourceMenu item={t} en={en}/>
        {!tile && supportsSheets(t) && (
          <button role="menuitem" onClick={() => open('sheets:' + t.id)}>
            <Icon name="sheetMusic" />
            <span>{cn('查看曲谱', 'Sheet music')}</span>
          </button>
        )}
        {!tile && playable(t.id) && t.source && (
          <Choice icon="external" click={() => send({ type: 'sourcePage', id: t.id })}>
            {cn('打开来源网页', 'Open source page')}
          </Choice>
        )}
      </>
    )
  }
  const list =
    result?.kind === 'saved'
      ? saved?saved.rows.flatMap(r=>r.entity?[r.entity]:[]):s.favorites
      : batched
        ? result.items.slice(0, portions.limit)
        : result?.items
  const cards =
    list?.filter(
      (t) =>
        !currentEntity(result, t.source || 'NC', t.kind, t.id) &&
        matches(t.name + ' ' + t.by + ' ' + (t.source || 'NC') + ' ' + sourceName(t.source))
    ) || []
  const suggestionsOnly = !!result?.items.length && result.items.every((t) => t.suggestion)
  const moreAvailable =
    (batched && portions.pending) ||
    (canPage && result.more !== false && result.page < 500 && !suggestionsOnly)
  const atEnd =
    result && result.kind !== 'saved' && !moreAvailable && !result.more && !suggestionsOnly &&
    !result.failed?.length && !result.incomplete && !result.ncGap && !result.pendingView && !retryStatus &&
    !result.xm?.missingUpdates && !result.kg?.unavailable &&
    (canPage || (result.batches ?? 1) > 1) &&
    (ids.length || cards.length || result.photos?.length || result.xm?.subjects?.length || result.notes?.some(matches))
  const featureRank = result?.kind === 'rank' ||
    (result?.source === 'KG' && result.kind === 'kgChartsId' && result.term === 'recommended')
  const collectionKinds = ['playlist', 'album', 'radio']
  const collectionFeed = isRecommendation(result?.kind ?? '') && cards.length > 0 &&
    cards.slice(0, 6).every((item) => collectionKinds.includes(item.kind))
  const feature = !filter && cards.length >= (featureRank ? 3 : 6) && (featureRank || collectionFeed)
  // Keep ordinary rows aligned even when filtering removes the featured trio.
  const collectionGrid = feature || collectionFeed || (result?.ended && collectionKinds.includes(result.kind))
  const profileKind = artistSection(section)
  const profileTerm = result && profileKind !== section ? result.term.replace(/_\d+$/, '') : result?.term ?? ''
  const views = result && !result.author?.local ? profileTabs(result.source, profileKind, profileTerm) : []
  const rankId = result && detailRank(result.source, result.kind, result.term)
  const positions = useMemo(() => {
    if (!result || result.source === 'ALL') return
    const chartTab = result.kind === 'hotSongs' && supports(result.source, 'rankId') ||
      result.source === 'KW' && result.kind === 'new'
    if (!rankId && !chartTab && !['rising', 'userWeekId', 'userAllId'].includes(result.kind)) return
    return chartRanks(result.songs.map((song) => song.chart?.rank),
      result.ncGap?.positions ?? result.kg?.unavailablePositions)
  }, [rankId, result])
  const artistView = !!views.length && profileKind.startsWith('artist')
  const detail = !!(history.current.length || request)
  const entityPage = !!(
    (history.current.length && result?.kind !== 'byTag') ||
    request?.name ||
    request?.kind.endsWith('Id')
  )
  const matchesDetail = (item: Entity) =>
    currentEntity(result, item.source || 'NC', item.kind, item.id)
  const cardPreview = result?.kind.endsWith('Id')
    ? history.current.at(-1)?.items.find(matchesDetail) ?? s.favorites.find(matchesDetail)
    : undefined
  const previewCount = cardPreview && detailCounts.current.get(entityKey(cardPreview))
  const preview = result?.detailCard?.preview ??
    (cardPreview && previewCount != null ? { ...cardPreview, plays: previewCount } : cardPreview)
  const galleryDetail = result?.source === 'DB' && /^(artist|radio).*Id$/.test(result.kind)
  const photoCount = result?.photos?.length
  const loaded = photoCount ?? result?.songs.length
  const count =
    result && (result.total != null || loaded)
      ? { value: result.total ?? loaded ?? 0, loaded: result.total == null, photos: photoCount != null }
      : undefined
  const cardCount = result?.detailCard ? result.detailCard.count : count
  const detailId = rankId || profileTerm
  const pageTitle =
    result?.kind.endsWith('Id') && (!result.name || result.name === detailId)
      ? entityPageTitle(rankId ? 'rankId' : profileKind, result.source, detailId, en)
      : ''
  const queueNext = s.prefs.queuePlacement === 'insert'
  const playLabel = selected.length ? cn('播放选中', 'Play selected') : cn('播放全部', 'Play all')
  const entityKind = result?.kind.match(/^(playlist|album|rank|radio)Id$/)?.[1] as
    Entity['kind'] | undefined
  const entity: Entity | undefined =
    result && entityKind
      ? (result.album?.item ?? {
          kind: entityKind,
          id: result.term,
          source: result.source,
          name: result.name || result.term,
          by: ''
        })
      : undefined
  const directory: Entity | undefined = entity ?? (result?.kind === 'artistId' || result?.kind === 'userId'
    ? { kind: result.kind === 'artistId' ? 'artist' : 'user', source: result.source, id: result.term,
        name: result.name || result.term, by: '' }
    : undefined)
  const active = tab.current
  const sourceRoot = !detail && sourceSectionOwner(active) === source
  const tools =
    detail ||
    msg ||
    (!sourceRoot && (loading || !!ids.length || canPage)) ||
    !!result?.failed?.length ||
    (sourceRoot && (canPlay || (loading && result?.pendingActions))) ||
    !!categories.length ||
    !!currentFeed?.failed.length
  const sectionTitle = !detail && result?.kind === active
    ? kinds[active]
    : result?.kind === 'kgSheetsId' ? kinds.kgSheetsId : ''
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
        <Icon name="listFilter" size={17} />
      </button>
      <FilterInput
        ref={filterInput}
        className="pattern"
        aria-label={cn('筛选当前页', 'Filter current page')}
        disabled={!expanded}
        value={filter}
        placeholder={cn('页内筛选', 'Filter page')}
        onValue={filterBy}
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
  const kugouPanel = result?.source === 'KG' && (
    <KugouPanel
      key={result.kind === 'kgBookSearch' ? 'search:' + result.term : 'catalogue'}
      kind={result.kind}
      term={result.term}
      data={result.kg}
      en={en}
      open={openKugou}
    />
  )
  const showQqPanel = artistView || !loading || !!result?.items.length || !!result?.songs.length
  const qqPanel = result?.source === 'QQ' && showQqPanel && (
    <QqPanel
      kind={result.kind}
      term={result.term}
      items={result.items}
      en={en}
      more={result.more}
      categories={result.categories}
      notes={result.notes}
      matches={matches}
      open={(kind, id, label) => {
        const artist = artistSection(kind).startsWith('artist')
        const replace = artist || kind === 'qqLists'
        void load(kind, id, 1, replace ? result.name : label, replace ? 'replace' : true, 'QQ')
      }}
    />
  )
  const heading = (
    <>
      <Layer portal>
        {comments && (
          <Comments
            pageSize={s.prefs.commentPageSize}
            track={comments}
            onAuthor={(a, origin)=>{
              captureCover(origin)
              setComments(undefined)
              void load('userId', a.id, 1, a.name, true, a.source, false, '', a)
            }}
            close={() => setComments(undefined)}
            en={en}
          />
        )}
      </Layer>
      {!entityPage && inDiscover && (
        <>
          <div className="explore-heading">
            <h1>{cn('推荐', 'Discover')}</h1>
            <AccountLink en={en} section={0} source={source} />
            <div className="grow" />
            {quickFilter}
            <Btn
              title={cn('刷新推荐', 'Refresh')}
              disabled={loading}
              click={() =>
                result
                  ? void load(result.kind, result.term, 1, result.name, false, result.source, true)
                  : void load(active)
              }
            >
              {loading && sourceRoot && !tools
                ? <span className="catalogue-busy"><LoaderCircle aria-hidden="true" size={16} /></span>
                : <Icon name="refreshDiscover" size={16} />}
            </Btn>
            <SourcePicker
              value={source}
              options={['ALL', ...installedSources]}
              label={cn('推荐音源', 'Discover source')}
              en={en}
              onChange={changeSource}
            />
          </div>
          <BrowseNav source={source} active={active} available={available} choose={choose} en={en} />
        </>
      )}
    </>
  )
  // The instrument view has playback actions, the collections view does
  // not. Keep the category controls above that variable-height row.
  const sheetSection = sourceRoot && active === 'kgSheetsId'
  const selectionActions = !!selected.length && (
    <MenuButton
      title={cn('选中项操作', 'Selection actions')}
      content={
        <>
          <Choice icon={batch.length > 1 ? allLiked ? 'selectionUnlike' : 'selectionLike' : allLiked ? 'favorited' : 'favorite'} click={() => send({ type: 'like', ids: batch })}>
            {allLiked ? cn('取消收藏选中项', 'Unfavorite selection') : cn('收藏选中项', 'Favorite selection')}
          </Choice>
          <button
            role="menuitem"
            disabled={!downloadable.length}
            onClick={() => send({type:'queueDownloads',ids:downloadable,name:result?.name?.slice(0,160)})}
          >
            <Icon name="downloadSelection" />
            <span>{cn('下载选中项', 'Download selection')}</span>
          </button>
        </>
      }
    >
      <Icon name="selectionMenu" />
    </MenuButton>
  )
  const videoTools = saved?.kind === 'mv' && (!result || result.kind === 'saved') ? saved.videoTools : undefined
  function clearVideoSelection() {
    const index = selected.includes(anchor.current) ? anchor.current : selected[0]
    selectRows([])
    const card = view.current?.querySelector<HTMLElement>('[data-result-index="' + index + '"]')
    card?.focus({ preventScroll: true })
    card?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  const toolbar = (
      <div
        className={'row discoveryTitle' + (tools ? '' : ' minimal') + (entityPage ? ' entity-detail' : '')}
        data-feedback={inDiscover && !detail && (msg || retryStatus) ? '' : undefined}
      >
        {detail && <ResultBack back={pop} en={en} />}
        <Reveal mode="inline" className="catalogue-busy">{!result?.detailCard && loading && (!result?.ended || entityPage) && <LoaderCircle aria-hidden="true" size={16} />}</Reveal>
        {result?.ended && !entityPage ? (
          <LookupSummary term={result.term} kind={result.kind} source={result.source}
            count={result.items.length + result.songs.length} en={en}
            loading={loading} original={result.originalOrder} pending={result.pending}
            issues={result.issues} failures={result.failed} retry={retrySite}
            sort={() => void load(result.kind, result.term, 1, result.name, false, result.source,
              false, result.programCategory, undefined, !result.originalOrder)} />
        ) : (
          <strong>
            {(!result?.detailCard && msg) || retryStatus ||
              ((saved && result?.kind === 'saved') ||
              (!detail && categories.length > 0 && result?.kind === active)
                ? ''
                : (result?.source && result.source !== source ? sourceName(result.source) + ' · ' : '') +
                  (sectionTitle || pageTitle || result?.name || ''))}
          </strong>
        )}
        {result?.kind === 'programSearch' && !!result.categories?.length && (
          <select
            className="partial recommendation-category"
            aria-label={cn('筛选节目分类', 'Filter shows')}
            disabled={loading}
            value={result.programCategory || ''}
            onChange={(e) =>
              void load(
                result.kind,
                result.term,
                1,
                result.name,
                false,
                result.source,
                false,
                e.target.value
              )
            }
          >
            <option value="">{cn('全部分类', 'All categories')}</option>
            {result.categories.map((tag) => (
              <option key={tag} value={tag}>
                {result.source === 'ALL' ? sourceName('ME') + ' · ' + tag : tag}
              </option>
            ))}
          </select>
        )}
        {categories.length > 0 && (
          <div className="recommendation-filter-slot">
            <RecommendationChoices
              label={cn('筛选推荐分类', 'Filter recommendations')}
              en={en}
              items={categoryOptions}
              value={result?.term || ''}
              disabled={loading && !(memoryScope && !detail && result?.pendingView)}
              onChange={(term) => {
                if (term !== result?.term) void load(section, term, 1, result?.name, false, station)
              }}
            />
          </div>
        )}
        {!!currentFeed?.failed.length && (
          <Btn
            cls="retry-tags"
            title={
              cn('重试未加载的分类 · ', 'Retry missing categories · ') +
              currentFeed.failed.map(sourceName).join('、')
            }
            click={() => reloadTags((n) => n + 1)}
          >
            <Icon name="retryCategories" size={15} />
          </Btn>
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
        {!loading && result && (result.source === 'HK' || result.source === 'YY') &&
          result.failed?.includes(result.source) && !result.items.length && !result.songs.length && (
            <button
              className="link search-website"
              data-tip={sourceName(result.source) + ' · ' + result.term}
              onClick={() => {
                if (result.source === 'HK' || result.source === 'YY')
                  send({ type: 'searchWebsite', source: result.source, term: result.term })
              }}
            >
              <ArrowUpRight size={15} aria-hidden="true" className="action-symbol" />
              {cn('前往' + sourceName(result.source) + '搜索', 'Search on ' + sourceName(result.source))}
            </button>
          )}
        {!result?.ended && !msg && !!result?.failed?.length && (
          <select
            className="partial failed-sources"
            data-tip={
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
        <Reveal mode="inline">
          {msg && !result?.detailCard && (
            <button className="pill" onClick={attempt}><Icon name="refresh" size={15} cls="action-symbol" />
              {cn('重试', 'Retry')}
            </button>
          )}
        </Reveal>
        {directory && (!!result?.songs.length || !!result?.bili?.chart?.length ||
          (directory.source === 'ME' && directory.kind === 'artist' && !!result?.items.length)) && !selected.length && (
          <DownloadAll item={directory} en={en} send={send} toolbar
            loadedMix={directory.source === 'MG' && directory.kind === 'radio' ? result?.songs.map(t => t.id) : undefined} />
        )}
        {entity && canComment(entity) && (
          <Btn title={cn('查看评论', 'Comments')} click={() => setComments(entity)}>
            <Icon name="comment" size={17} />
          </Btn>
        )}
        {(request || entityPage) && result && !result.author?.local && quickFilter}
        <div className="grow" />
        <div className="catalogue-actions">
        {!!ids.length && canPlay && (
          <>
            <Reveal mode="inline">{selected.length > 0 && <small>{selected.length}</small>}</Reveal>
            <Btn
              cls={entityPage ? 'entity-play' : ''}
              title={playLabel}
              click={() => send({ type: 'play', ids: playableBatch, index: 0 })}
            >
              <Icon name={selected.length ? 'playSelection' : 'playAll'} />
              {entityPage && <span>{playLabel}</span>}
            </Btn>
            <Btn
              title={
                queueNext
                  ? selected.length ? cn('选中项下一首播放', 'Play selected next') : cn('全部下一首播放', 'Play all next')
                  : selected.length ? cn('选中项追加到队尾', 'Append selected') : cn('全部追加到队尾', 'Append all')
              }
              click={() => send({ type: queueNext ? 'insert' : 'append', ids: playableBatch })}
            >
              <Icon name={selected.length
                ? queueNext ? 'playNext' : 'append'
                : queueNext ? 'insertVisible' : 'appendVisible'} />
            </Btn>
            <Reveal mode="inline">{selectionActions}</Reveal>
          </>
        )}
        </div>
      </div>
  )
  return (
    <>
      {heading}
      {leaders.dialog}
      {videoTools
        ? videoTools(selected.length ? batch : noSelection, selectionActions, clearVideoSelection)
        : !sheetSection && toolbar}
      <ListViewport en={en} className="scroll catalogue-scroll" ref={view} aria-busy={loading}
        data-switched={result?.detailCard ? '' : undefined}
        data-source-section={sourceRoot ? active : undefined}
        data-lookup={result?.ended && !entityPage ? result.kind : undefined}>
        {result &&
          profileKind.startsWith('artist') &&
          profileKind.endsWith('Id') &&
          result.source !== 'DB' && (
            <PlaylistHeader
              preview={preview}
              onInfo={rememberCount}
              kind="artist"
              key={'artist-' + result.source + '-' + profileTerm}
              s={s}
              send={send}
              en={en}
              source={result.source}
              id={profileTerm}
              name={result.name || profileTerm}
              related={
                ['NC', 'KG', 'QQ'].includes(result.source)
                  ? () =>
                      void load(
                        'related',
                        'artist.' + profileTerm,
                        1,
                        cn('相似歌手', 'Similar artists') + ' · ' + result.name,
                        true,
                        result.source
                      )
                  : undefined
              }
            />
          )}
        {result && rankId && (
          <PlaylistHeader
            key={'rank-' + result.source + '-' + rankId}
            kind="rank"
            s={s}
            send={send}
            en={en}
            source={result.source}
            id={rankId}
            name={pageTitle || result.name || rankId}
            preview={preview}
            count={cardCount}
            onInfo={rememberCount}
          />
        )}
        {result && (result.kind === 'albumId' || galleryDetail) && (
          <CollectionHeader
            key={(galleryDetail ? result.kind.startsWith('artist') ? 'artist' : 'radio' : 'album') + '-' + result.source + '-' + result.term}
            kind={result.kind === 'albumId' ? 'album' : result.kind.startsWith('artist') ? 'artist' : 'radio'}
            s={s}
            send={send}
            en={en}
            source={result.source}
            id={result.term}
            name={pageTitle || result.name || result.term}
            info={result.detailCard?.info ?? result.album ?? (preview ? { item: preview, tags: [] } : undefined)}
            count={galleryDetail && !cardCount?.photos ? undefined : cardCount}
            loading={loading && !result.detailCard}
            owner={(id, name) => void load('artistId', id, 1, name, true, result.source)}
            navigate={(target) => void load(target.kind, target.term, 1, target.name, true, target.source)}
            refresh={() => void load(result.kind, result.term, 1, result.name, false, result.source, true)}
          />
        )}
        {result &&
          result.kind.startsWith('radio') &&
          result.kind.endsWith('Id') &&
          result.source !== 'DB' && (
            <PlaylistHeader
              preview={preview}
              onInfo={rememberCount}
              kind="radio"
              key={'radio-' + result.source + '-' + result.term}
              s={s}
              send={send}
              en={en}
              source={result.source}
              id={result.term}
              name={result.name || result.term}
              related={
                result.source === 'ME'
                  ? () =>
                      void load(
                        'related',
                        'radio.' + result.term,
                        1,
                        cn('相似广播剧', 'Related dramas') + ' · ' + result.name,
                        true,
                        result.source
                      )
                  : undefined
              }
              owner={(id, name) => void load('userId', id, 1, name, true, result.source)}
            />
          )}
        {result?.author?.local && <CommentProfile author={result.author} en={en}/>}
        {result && !result.author?.local && result.kind.startsWith('user') && result.kind.endsWith('Id') && (
          <PlaylistHeader
            preview={preview}
            onInfo={rememberCount}
            kind="user"
            commentAvatar={result.author?.avatar}
            key={'user-' + result.source + '-' + result.term}
            s={s}
            send={send}
            en={en}
            source={result.source}
            id={result.term}
            name={result.name || result.term}
          />
        )}
        {(result?.kind === 'playlistId' || result?.kind === 'playlistSubscribersId') && (
          <PlaylistHeader
            preview={preview}
            onInfo={rememberCount}
            kind="playlist"
            count={cardCount}
            key={result.source + '-' + result.term}
            related={
              result.source === 'NC' || result.source === 'KG'
                ? () =>
                    void load(
                      'related',
                      'playlist.' + result.term,
                      1,
                      cn('相似歌单', 'Similar playlists') + ' · ' + result.name,
                      true,
                      result.source
                    )
                : undefined
            }
            s={s}
            send={send}
            en={en}
            source={result.source}
            id={result.term}
            name={result.name || result.term}
            owner={(id, name, author) => void load('userId', id, 1, name, true, result.source, false, '', author)}
          />
        )}
        {result && views.length > 0 && (
          <DetailNavigation>
            <PageTabs
              className="profile-tabs"
              label={en ? 'Resource views' : '资源视图'}
              en={en}
              current={profileKind}
              items={views.map((kind) => ({
                id: kind,
                label: detailTitle(kind, result.source, en, profileTerm),
                icon: profileGlyph(result.source, kind)
              }))}
              onChange={(kind) => {
                if (result.kind !== kind || result.term !== profileTerm)
                  void load(kind, profileTerm, 1, result.name, 'replace', result.source)
              }}
            />
            {artistView && kugouPanel}
            {artistView && qqPanel}
          </DetailNavigation>
        )}
        <Reveal>
          {result?.ncGap && (
            <p className="lookup-notice" role="status">
              {cn('网易云未列出 ' + result.ncGap.unlisted + ' 首，已加载页中有 ' + result.ncGap.positions.length + ' 首缺少详情。', 'NetEase omitted ' + result.ncGap.unlisted + ' IDs. Missing details on loaded pages: ' + result.ncGap.positions.length + '. ')}
              <button type="button" disabled={loading} onClick={() => void load(result.kind, result.term, 1, result.name, false, result.source, true)}>{cn('从首页重试', 'Reload from start')}</button>
            </p>
          )}
          {result?.incomplete && !msg && !retryStatus && (
            <p className="lookup-notice" role="status">{cn('仅显示已收到的结果，请重新搜索。', 'Showing partial results. Search again to retry.')}</p>
          )}
          {result?.ended && (msg || retryStatus) && !entityPage && (
            <p className="lookup-notice" role="status">{msg || retryStatus}</p>
          )}
        </Reveal>
        {!loading && result?.source === 'HK' && result.kind === 'user' &&
          result.failed?.includes('HK') && !result.items.length && (
            <p className="empty">
              {cn('可输入 id: 加作者编号，或粘贴好看视频作者主页链接。', 'Enter id: followed by the author ID, or paste a Haokan profile link.')}
            </p>
          )}
        {result?.source === 'HK' && result.kind === 'mv' && result.songs[0]?.catalogueMatch && (
          <p role="status">{cn('好看视频搜索受限，仅显示公开索引、榜单或首页推荐中的匹配项。', 'Haokan search is restricted. Showing matches from the public index, chart or home feed.')}</p>
        )}
        {result?.source === 'YY' && result.kind === 'mv' && result.songs[0]?.catalogueMatch && (
          <p role="status">{cn('全站搜索暂不可用，当前匹配公开频道、精选悦单和艺人作品。', 'Site search is unavailable. Showing matches from public channels, selected playlists and artist videos.')}</p>
        )}
        {result?.source === 'YY' && result.kind === 'playlist' && (
          <p role="status">{cn('仅匹配精选悦单标题，其他悦单可粘贴分享链接打开。', 'Only selected playlist titles are indexed. Paste a share link to open another playlist.')}</p>
        )}
        {result?.source === 'XM' && result.kind === 'radioId' && result.songs[0]?.catalogueMatch && (
          <p role="status">{cn('完整节目单暂不可用，仅显示同一主播在该专辑中公开收录的节目。', 'Only indexed episodes from this album and host are available.')}</p>
        )}
        {result?.source === 'XM' && (
          <XmPanel episodePicker={episodePicker} initialEpisode={result.episodeId} key={result.xm?.groups ? result.kind : result.kind + ':' + result.term}
            kind={result.kind} term={result.term} en={en}
            recording={s.fmRecording} record={id=>send({type:'fmRecord',id})}
            data={result.xm} songs={result.songs} playing={s.playing} current={activeTrack(s)?.id || ''} busy={loading}
            play={id => send(activeTrack(s)?.id === id ? { type: 'toggle' } : { type: 'play', ids: [id] })}
            open={(kind, id, label, filter) =>
              void load(kind, id, 1, filter ? result.name : label, filter ? 'replace' : kind !== result.kind, 'XM')
            }
          />
        )}
        {!artistView && kugouPanel}
        {sheetSection && toolbar}
        {result?.bili && (
          <BiliPanel
            key={result.kind + result.term}
            details={result.bili}
            en={en}
            matches={matches}
            open={(id, title) => void window.light.openBiliDetails(id, title.slice(0, 240))}
          />
        )}
        {result?.source === 'QI' && !loading && (
          <QiPanel
            kind={result.kind}
            term={result.term}
            en={en}
            open={(kind, id, label) => void load(kind, id, 1, label, true, 'QI')}
          />
        )}
        {!artistView && qqPanel}
        {result?.detailCard && (loading || msg) && (
          <div className="detail-feedback" role="status">
            {loading ? cn('正在加载…', 'Loading…') : (
              <>
                {msg}
                <button className="pill" onClick={attempt}>{cn('重试', 'Retry')}</button>
              </>
            )}
          </div>
        )}
        {result?.photos && (
          <Gallery
            key={result.source + result.kind + result.term}
            photos={result.photos}
            name={result.name}
            en={en}
            filter={filter}
          />
        )}
        {loading && (!result || (result.pendingView && !detail && isRecommendation(result.kind))) && (
          <div aria-hidden className="album-skeletons">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        )}
        <div className={'tiles' + (collectionGrid ? ' collection-grid' : '') + (feature ? ' featured-grid' : '')}>
          {result?.kind !== 'qqCreditsId' && result?.kind !== 'qqMomentsId' && result?.notes?.filter(matches).map((tag) => (
            <button
              className="pill"
              key={tag}
              onClick={() => void load('byTag', tag, 1, tag, result.kind === 'byTag' ? 'replace' : true, result.source)}
            >
              {tag}
            </button>
          ))}
          {cards.map((t, index) => {
            const key = entityKey(t)
            const hero = feature && index < 3
            // Aggregated charts can come from different providers on the same row.
            const top = hero && t.kind === 'rank' && supports(t.source || 'NC', 'rankId')
            const previewLabel = cn('查看榜单前三名', 'View top 3')
            const art = t.image || result?.kind === 'saved' ? 'light://art/tile-' + key : undefined
            const url = (hero && t.kind !== 'user' ? largeCover(art) : tileCover(art)) || fallback
            const number = (n: number) => localizedCount(n, en)
            const external = (t.source === 'DB' && /^(?:book|game)_/.test(t.id)) ||
              !supports(t.source || 'NC', t.kind + 'Id')
            const playAll = !external && directoryKind(t) ? () => send({ type: 'playDirectory', key }) : undefined
            const medium = t.kind === 'radio' && t.source === 'DB'
              ? t.id.startsWith('book_') ? cn('图书', 'Book')
                : t.id.startsWith('game_') ? cn('游戏', 'Game') : cn('电影', 'Movie')
              : ''
            const subtitle = [
              medium,
              (saved || source === 'ALL' || t.source !== source || !t.by || t.kind === 'user' || t.kind === 'artist') && sourceName(t.source),
              t.catalogueMatch && cn('目录匹配', 'Catalogue match'),
              t.suggestion && cn('搜索建议', 'Suggestion'),
              t.trackCount != null && (t.kind === 'radio' || result?.kind === 'qqShowSearch'
                ? cn(number(t.trackCount) + ' 集', number(t.trackCount) + ' episodes')
                : cn(number(t.trackCount) + ' 首', number(t.trackCount) + ' tracks')),
              t.albumCount != null && cn(number(t.albumCount) + ' 张专辑', number(t.albumCount) + ' albums'),
              t.mvCount != null && cn(number(t.mvCount) + ' 支 MV', number(t.mvCount) + ' videos'),
              t.published,
              t.userStats?.fans != null &&
                cn(number(t.userStats.fans) + ' 粉丝', number(t.userStats.fans) + ' followers'),
              t.userStats?.works != null &&
                (t.source === 'QQ'
                  ? cn(number(t.userStats.works) + ' 个歌单', number(t.userStats.works) + ' playlists')
                  : cn(number(t.userStats.works) + ' 作品', number(t.userStats.works) + ' works')),
              t.by
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <Fragment key={entityKey(t)}>
                {feature && index === 3 && (
                  <h2 className="other-charts">
                    <Icon name="moreCharts" size={17} />
                    {featureRank ? cn('更多榜单', 'More charts') : cn('更多推荐', 'More recommendations')}
                  </h2>
                )}
                <div
                  {...tileMenu.bind(key)}
                  className={'tile' + (hero ? ' chart-feature' : '')}
                  data-result-id={key}
                  data-favorite-key={savedKey(t)}
                  data-favorite-kind={result?.kind === 'saved' ? t.kind : undefined}
                >
                  <TileButton
                    en={en}
                    imageKey={key}
                    cover={url}
                    open={(origin) => openTile(t, origin)}
                    play={playAll}
                    title={<>{favoriteMark(t)}{t.name}</>}
                    subtitle={subtitle}
                    plays={!result?.ended || !('showSongPlays' in s.prefs) || s.prefs.showSongPlays !== false
                      ? detailCounts.current.get(key) ?? t.plays : undefined}
                    hint={
                      t.userStats || t.trackCount != null || t.description || t.published
                        ? [
                            t.name,
                            subtitle,
                            t.description,
                            t.userStats?.following != null &&
                              cn('关注 ' + t.userStats.following, 'Following ' + t.userStats.following),
                            t.userStats?.gender === 'male'
                              ? cn('男', 'Male')
                              : t.userStats?.gender === 'female'
                                ? cn('女', 'Female')
                                : undefined
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : [t.name, subtitle].filter(Boolean).join(' · ')
                    }
                    before={hero && (
                      <span
                        className="chart-wash"
                        aria-hidden
                        style={{ backgroundImage: 'url(' + JSON.stringify(url) + ')' }}
                      />
                    )}
                    overlay={result?.ended && external && (
                      <span className="lookup-external" data-tip={cn('在来源网站打开', 'Open source website')}>
                        <ArrowUpRight size={16} aria-label={cn('外部链接', 'External link')} />
                      </span>
                    )}
                    after={hero && !top && <ArrowUpRight size={18} aria-hidden />}
                  />
                  {top && (
                    <button className="pill chart-preview-link" type="button" aria-haspopup="dialog"
                      aria-label={previewLabel + ' · ' + t.name} data-tip={previewLabel}
                      onClick={() => leaders.show(t)}>
                      <Icon name="chartLeaders" size={16} />
                      {cn('前三名', 'Top 3')}
                    </button>
                  )}
                  {tileMenu.render(key, t.name, (row) => (
                    <>
                      {top && <Choice icon="chartLeaders" click={() => leaders.show(t)}>{previewLabel}</Choice>}
                      {playAll && (
                        <Choice icon="play" click={playAll}>
                          {cn('播放全部歌曲', 'Play all songs')}
                        </Choice>
                      )}
                      {resourceActions(t)}
                      <DownloadAll item={t} en={en} send={send} />
                      <Choice icon={external ? 'external' : 'open'} click={() => openTile(t, row)}>
                        {external ? cn('打开来源网页', 'Open source page') : cn('查看详情', 'View details')}
                      </Choice>
                      <hr />
                      <Choice icon={favorite(t) ? 'selectionUnlike' : 'favorite'}
                        click={() => send({ type: 'favorite', key })}>
                        {favorite(t) ? cn('取消收藏', 'Remove favorite') : cn('收藏资源', 'Favorite')}
                      </Choice>
                    </>
                  ))}
                  <button className="btn resource-more" {...tileMenu.trigger(key)}
                    aria-label={cn('更多操作', 'More actions')} data-tip={cn('更多操作', 'More actions')}>
                    <Icon name="entityActions" />
                  </button>
                  <Btn
                    pressed={favorite(t)}
                    title={favorite(t)?cn('取消收藏','Remove favorite'):cn('收藏资源', 'Favorite')}
                    click={() => send({ type: 'favorite', key: entityKey(t) })}
                  >
                    <Icon name={favorite(t) ? 'favorited' : 'favorite'} />
                  </Btn>
                </div>
              </Fragment>
            )
          })}
        </div>
        {!!result &&
          !loading &&
          !msg && !result.failed?.length &&
          !songsVisible?.length &&
          !cards.length &&
          !result.author?.local &&
          !result.bili &&
          !result.xm?.subjects?.length && !(result.kind === 'xmHome' && result.term === 'words') &&
          !result.kg?.excerpt?.length &&
          !result.kg?.collections?.length &&
          !result.notes?.some(matches) &&
          !result.photos?.length &&
          (result.kind === 'saved' && saved ? saved.empty : (
            result.ended && !filter ? (
              <p className="lookup-notice" role="status">
                {cn('没有找到「' + result.term + '」，试试缩短关键词或切换音源。',
                  'No matches for “' + result.term + '”. Shorten your query or change sources.')}
              </p>
            ) : <p>{result.kind === 'userId' && !filter
                ? cn('该用户暂无公开作品', 'No public works to display')
                : cn('没有匹配的内容', 'No matching items')}</p>
          ))}
        {context && currentRow && currentRow.id === context.id && selected.includes(context.index) && (
          <PopupMenu
            cls="discovery-context"
            label={cn('曲目操作', 'Track actions')}
            anchor={context.anchor}
            close={() => showContext(undefined)}
          >
            {playable(currentRow.id) && (
              <Choice icon="play" click={() => play(context.index)}>
                {cn('播放', 'Play')}
              </Choice>
            )}
            {!!playableBatch.length && (
              <>
                <Choice icon="playNext" click={() => send({ type: 'insert', ids: playableBatch })}>
                  {cn('下一首播放', 'Play next')}
                </Choice>
                <Choice icon="append" click={() => send({ type: 'append', ids: playableBatch })}>
                  {cn('追加到队尾', 'Append')}
                </Choice>
              </>
            )}
            <Choice icon={batch.length > 1 ? allLiked ? 'selectionUnlike' : 'selectionLike' : allLiked ? 'favorited' : 'favorite'} click={() => send({ type: 'like', ids: batch })}>
              {cn('切换收藏', 'Toggle favorite')}
            </Choice>
            {s.lists.length > 2 && (
              <Submenu icon="addToPlaylist" label={cn('添加到歌单', 'Add to playlist')}>
                {s.lists.slice(2).map((list) => (
                  <button
                    role="menuitem"
                    key={list.id}
                    onClick={() => send({ type: 'addTo', ids: batch, list: list.id })}
                  >
                    <Icon name="playlistAdd" />
                    <span>{list.title}</span>
                  </button>
                ))}
              </Submenu>
            )}
            <hr />
            {batch.length === 1 ? (
              <><button role="menuitem" onClick={()=>{
                const picked=new Set(selected)
                selectRows(ids.map((_,i)=>i).filter(i=>!picked.has(i)))
              }}><Icon name="invertSelection" />{cn('反选当前列表','Invert selection')}</button>{resourceActions(currentRow)}</>
            ) : (
              <SelectionDownloads s={s} en={en} send={send} ids={batch} name={result?.name} />
            )}
          </PopupMenu>
        )}
        <div className={hasVideo ? 'video-grid' : 'song-results'}>
          {!hasVideo && !!songsVisible?.length && <TrackHeading en={en} showPlays={showPlays} extra />}
          {songsVisible?.map((t, i) => {
            // A combined feed has one order even when several sources report their own top three.
            const original = resultPositions[i] ?? i
            const rowTitle = mediaTitle(t.title, en, t.video)
            const videoSource = t.video && result?.ended
              ? sourceName(t.source) + (t.catalogueMatch ? cn(' · 目录匹配', ' · Catalogue match') : '')
              : ''
            const rank = inDiscover && result?.source === 'ALL' ? undefined : positions?.[original] ?? t.chart?.rank
            // Only chart views have a podium. A recommendation's list index
            // changes when filtered and must not imply a ranking.
            const ordinal = positions ? rank ?? original + 1 : undefined
            const leader = t.video ? undefined : leaderRank(ordinal)
            const playing = chartRow === undefined ? t.id === playingId : chartRow === i
            return <div
              key={t.id + i}
              data-result-id={t.id}
              data-result-index={i}
              data-leader={leader}
              data-tip={t.chart && [
                t.chart.period,
                cn('排名 ', 'Rank ') + t.chart.rank,
                t.chart.value && t.chart.change === 1 && cn('上升 ', 'Up ') + t.chart.value,
                t.chart.value && t.chart.change === 2 && cn('下降 ', 'Down ') + t.chart.value
              ].filter(Boolean).join(' · ')}
              data-plays={!t.video && showPlays || undefined}
              data-extra={!t.video || undefined}
              aria-current={playing || undefined}
              tabIndex={0}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                e.currentTarget.focus({ preventScroll: true })
                rowMenu(i, { x: e.clientX, y: e.clientY, origin: e.currentTarget })
              }}
              onKeyDown={(e) => {
                if (e.ctrlKey || e.metaKey || e.altKey || blockedShortcut(e.nativeEvent)) return
                if (e.target === e.currentTarget) {
                  if (e.key === 'Enter' && !e.repeat) play(i)
                  const to = rowDestination(e.key, i, ids.length)
                  if (to !== undefined || e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    if (to === undefined && e.repeat) return
                    if (!selected.length) anchor.current = i
                    selectRows(pickRows(selected, to ?? i, anchor, e.shiftKey, to === undefined && !e.shiftKey))
                    if (to !== undefined) {
                      const row = e.currentTarget.parentElement?.querySelector<HTMLElement>('[data-result-index="' + to + '"]')
                      row?.focus({ preventScroll: true })
                      row?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                    }
                  }
                  if (listDelete(e.nativeEvent) && result?.kind === 'saved' && selected.length && batch.length) {
                    e.preventDefault()
                    e.stopPropagation()
                    send({ type: 'like', ids: batch, value: false })
                  }
                }
                if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
                  e.preventDefault()
                  const rect = e.currentTarget.getBoundingClientRect()
                  rowMenu(i, { x: rect.left + 32, y: rect.top + rect.height / 2, origin: e.currentTarget })
                }
              }}
              className={
                'resource-song' +
                (t.video ? ' video-card' : ' track item track-line' + (lyricSearch ? ' lyric-result' : '')) +
                (playing ? ' current' : '') +
                (selected.includes(i) ? ' selected' : '')
              }
              onMouseDown={(e) => {
                if (e.shiftKey && e.button === 0) e.preventDefault()
              }}
              onClick={(e) => {
                if (selectedTextIn(e)) return
                const selectPoster = (e.ctrlKey || e.metaKey || e.shiftKey) && (e.target as Element).closest('.video-poster')
                if (!selectPoster && !isRowContent(e)) return
                e.currentTarget.focus({ preventScroll: true })
                selectRows(pickRows(selected, i, anchor, e.shiftKey, e.ctrlKey || e.metaKey))
              }}
              onClickCapture={(e) => captureRowClick(e, t.id)}
              onDoubleClick={(e) => {
                if (isRowDoubleClick(e, t.id)) play(i, true)
              }}
            >
              {!t.video ? (
                <TrackCells
                  s={s} send={send} en={en} track={s.tracks[t.id] ?? t} index={ordinal == null ? i : ordinal - 1}
                  leader={leader} ranked={rank != null}
                  current={playing} selected={selected.includes(i)} liked={favorites.has(t.id)}
                  play={() => play(i)} external={!playable(t.id)}
                  page={result}
                  queueStatus={result?.kind === 'kgSheetsId' && supportsSheets(t) && (
                    <button
                      className="kg-open-score"
                      aria-label={cn('查看曲谱 · ', 'Sheet music · ') + rowTitle}
                      data-tip={cn('查看曲谱', 'Sheet music')}
                      onClick={() => open('sheets:' + (result.term.startsWith('pick_') ? '' : result.term.split('_')[1] + ':') + t.id)}
                    >
                      <Icon name="sheetMusic" size={16} />
                    </button>
                  )}
                  navigate={target => void load(target.kind, target.term, 1, target.name, true, target.source)}
                  more={(button) => rowMenu(i, button)}
                  closeMore={context?.index === i && context.anchor instanceof HTMLElement ? () => showContext(undefined) : undefined}
                >
                  {lyricSearch && <LyricExcerpt hit={t.lyricHit} en={en} />}
                </TrackCells>
              ) : (
                <>
                  <VideoPoster
                    title={rowTitle}
                    cover={t.cover}
                    en={en}
                    external={!playable(t.id)}
                    open={() => play(i)}
                    plays={s.tracks[t.id]?.plays ?? t.plays ?? t.videoPlays}
                    seconds={t.duration}
                  />
                  <div className="song grow">
                    <strong data-tip={videoSource ? rowTitle + ' · ' + videoSource : rowTitle}>
                      {favoriteMark(t)}{rowTitle}
                    </strong>
                    <span>
                      <TrackLinks
                        page={result}
                        track={t}
                        en={en}
                        navigate={(target) =>
                          void load(target.kind, target.term, 1, target.name, true, target.source)
                        }
                      />
                      {videoSource && (result?.source !== t.source || t.catalogueMatch || !t.artist) && (
                        (t.artist || t.credits?.length || (t.album && t.album !== 'MV') ? ' · ' : '') + videoSource
                      )}
                    </span>
                  </div>
                  <div className="video-actions">
                    <Btn
                      cls="save-resource"
                      pressed={favorites.has(t.id)}
                      title={favorites.has(t.id) ? cn('取消收藏', 'Remove favorite') : cn('收藏', 'Favorite')}
                      click={() => send({ type: 'like', ids: [t.id] })}
                    >
                      <Icon name={favorites.has(t.id) ? 'favorited' : 'favorite'} />
                    </Btn>
                    {playable(t.id) && (
                      <Btn
                        title={queueNext ? cn('下一首播放', 'Play next') : cn('追加到队尾', 'Append')}
                        click={() => send({ type: queueNext ? 'insert' : 'append', ids: [t.id] })}
                      >
                        <Icon name={queueNext ? 'playNext' : 'append'} />
                      </Btn>
                    )}
                    <button
                      className="btn resource-more"
                      aria-label={result?.ended ? cn('更多操作 · ', 'More actions · ') + rowTitle : cn('更多操作', 'More actions')}
                      data-tip={cn('更多操作', 'More actions')}
                      {...menuTrigger(context?.index === i && context.anchor instanceof HTMLElement,
                        (button) => rowMenu(i, button), () => showContext(undefined))}
                    >
                      <Icon name="entityActions" size={18} />
                    </button>
                  </div>
                </>
              )}
            </div>
          })}
        </div>
        {result?.kind === 'saved' && saved && (saved.more ? (
          <button className="pill fav-more" onClick={saved.more}>{cn('加载更多收藏', 'Load more favorites')}</button>
        ) : saved.rows.length && !loading && !msg ? (
          <ListEnd en={en} kind="favorites" />
        ) : null)}
        {result && !loading && !msg && moreAvailable && (
          <LazyTail
            batch={result.ended ? result.page + 1 : undefined}
            key={JSON.stringify([result.kind, result.source, result.term, result.page, result.batches])}
            fill={batched && !result.deferFill && portions.short && result.more === true && !result.failed?.length}
            en={en}
            auto={
              !filter &&
              // An artist's entire page may already be saved. Keep the
              // next artist accessible without polling the whole library.
              !(result.source === 'YY' && localVideoFeed(result.term) && result.emptyPages) &&
              (result.more === true ||
                !result.failed?.length ||
                result.items.length + result.songs.length >= 8)
            }
            load={() => moreResults(result)}
          />
        )}
        {!loading && !msg && !!atEnd && (
          <ListEnd en={en} kind={ids.length ? (hasVideo ? 'videos' : 'songs') : 'results'} />
        )}
      </ListViewport>
    </>
  )
}
