import { listRows, useBrowsePosition } from '../../ui/useBrowsePosition'
import { favoritePages } from '../../../../core/libraryPage'
import { launchPage, listMemoryKey, viewId } from '../../../../core/browseMemory'
import { choice, recall, remember, useRecord, useText } from '../../ui/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { LookupSummary, ResultBack } from '../catalogue/LookupSummary'
import { RefreshCw as ActionRefreshCw, BookOpen as ActionBookOpen } from 'lucide-react'
import { selectedTextIn } from '../../ui/textSelection'
import { isRowContent } from '../../ui/rowActions'
import { AnnualReport } from '../annual/AnnualReport'
import { RefreshCw as ReloadMotto } from 'lucide-react'
import { ResourceMenu } from '../../ui/ResourceTools'
import { helpTip, settingHelp } from '../settings/settingHelp'
import { MvActions } from '../tracks/TrackShortcuts'
import { supportsSheets } from '../../../../shared/sheets'
import { batchWindow } from '../../../../core/batches'
import { LazyTail } from '../../ui/LazyTail'
import { appendPage } from '../../../../core/appendPage'
import {
  Compass,
  ChevronRight,
  CalendarRange,
  Search,
  ChartNoAxesColumn,
  ListMusic,
  Disc3,
  MicVocal,
  Music2,
  Radio,
  Clapperboard,
  Users
} from 'lucide-react'
import { compareTracks, sorts, type ListEdit } from '../../../../core/lists'
import { useRef, useState, useEffect, useLayoutEffect, useMemo, useImperativeHandle, type ReactNode, type Ref } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { DownloadList, DownloadActions } from './DownloadList'
import { useSlidingSelection } from '../../lib/Interactions'
import { Layer, PopupMenu, Submenu } from '../../ui/Popups'
import { TrackCells, TrackHeading, trackHeight, visiblePlays } from '../tracks/TrackRow'
import { userInput } from '../../../../shared/user'
import { programInput, programLink, radioInput } from '../../../../shared/radio'
import { artistInput } from '../../../../shared/artist'
import { albumInput } from '../../../../shared/album'
import { playlistInput } from '../../../../shared/playlist'
import { active, type Entity, type Track } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { Tags } from '../catalogue/Tags'
import { anotherPage, repeatedSites, type SearchPage } from '../../../../shared/lookup'
import { SearchPanel, sourceMode, searchSources, type CatalogueRequest } from '../catalogue/SearchPanel'
import { canAttemptPlayback as canPlay, lyricSources } from '../../../../shared/sources'
import { Comments } from '../comments/Comments'
import { CommentMenuItem } from '../comments/CommentMenuItem'
import { relatedTerm, songVideoTerm, videoParent } from '../../../../shared/related'
import { canComment } from '../../../../shared/comments'
import { canRequestDownload } from '../../../../shared/download'
import { Discover } from '../catalogue/Discover'
import '../catalogue/discover.css'
import { api } from '../../audio/audio'
import { Btn, type Shared } from '../../App'
import { QueueBoard,type QueueContext,type QueueControls } from '../player/Queue'
import { StartCard, TrackHint } from './QuickStart'
import { guidedStart, type Guide } from './useQuickStart'
import { candidate } from '../../../../core/quickStart'
type FavoriteKind = 'song' | 'mv' | Entity['kind']
const favoriteIcons = {
  song: Music2, mv: Clapperboard, playlist: ListMusic, album: Disc3,
  artist: MicVocal, rank: ChartNoAxesColumn, radio: Radio, user: Users
} satisfies Record<FavoriteKind, typeof Disc3>
const favoriteTabs: [FavoriteKind, string, string][] = [
  ['song', '歌曲', 'Songs'],
  ['mv', 'MV', 'Videos'],
  ['playlist', '歌单', 'Playlists'],
  ['album', '专辑', 'Albums'],
  ['artist', '歌手', 'Artists'],
  ['rank', '榜单', 'Charts'],
  ['radio', '电台', 'Radio'],
  ['user', '用户', 'Users']
]
export type LibraryRequest = { page: string; queueContext?:QueueContext; guide?: boolean; query?: string; kind?: string; source?: string }
export type ListControls = {
  count: number
  selected: number
  filter: (text: string) => void
  selectAll: () => void
  invert: () => void
  clear: () => void
  play: () => void
  append: () => void
  insert: () => void
  like: () => void
}

export function Library({
  s,
  en,
  send,
  set,
  open,
  playingPage,
  guide,
  playerHint,
  controls,
  pageRequest,
  creditRequest
}: Shared & {
  playingPage: () => void
  guide: Guide
  playerHint?: React.ReactNode
  controls?: Ref<ListControls | undefined>
  pageRequest?: LibraryRequest
  creditRequest?: Omit<CatalogueRequest, 'id'>
}) {
  const [start] = useState(() => launchPage(s))
  const [section,rememberSection]=useState(start?.section)
  const fixedStart = useRef(!s.prefs.rememberLibraryPage && !!s.prefs.fixedPage)
  const [editing, edit] = useState<Track[]>([])
  const initialSource = (s.prefs.rememberSources && s.sourceMemory.music) || s.prefs.defaultSource
  const [kind, setKind] = useState(() => {
    if (start.page === 'find-user') return 'user'
    const saved = choice<string>('tab', 'search.kind', [
      'music','programSearch','artist','album','playlist','lyricSearch','mv','radio','user',
      'playlistId','rankId','albumId','artistId','radioId','userId'
    ], sourceMode(initialSource))
    return searchSources(saved).some((id) => id !== 'ALL') ? saved : sourceMode(initialSource)
  }),
    [catalogue, setCatalogue] = useState<CatalogueRequest>(),
    [creditPage, showCredit] = useState<CatalogueRequest>(),
    [catalogSource, pickCatalog] = useState(() => {
      const sites = searchSources(kind)
      const selected = (s.prefs.rememberSources && s.sourceMemory[kind]) || initialSource
      return sites.includes(selected) ? selected : sites[0] ?? 'ALL'
    }),
    [comments, setComments] = useState<Track>()
  const [reportFromHistory, setReportFromHistory] = useState(false)
  const [page, go] = useState(start?.page==='find-user'?'search':start?.page||'local'),
    [favoriteTab, setFavoriteTab] = useState<FavoriteKind>(start?.favorite||'song'),
    [filter, find] = useState(() => recall('text', listMemoryKey(start.page)) ?? ''),
    [q, query] = useText('search.draft', 'search'),
    [source, pick] = useState(sourceMode(initialSource) === 'music' ? initialSource : 'ALL'),
    [num, setPage] = useState(1),
    [hasMore, setMore] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [originalOrder,keepOrder]=useState(() => recall('sort', 'search.order') === 'source')
  useRecord('tab', 'search.kind', kind, page === 'search')
  useRecord('sort', 'search.order', originalOrder ? 'source' : '')
  const [report,summary]=useState<SearchPage>()
  const submitted=useRef('')
  const keywordMode = useRef<{ kind: string; source: string; draft: string } | null>(null)
  const scrollMark = useRef(0)
  const [condensed, condense] = useState(false)
  function rememberKeyword() {
    if (!kind.endsWith('Id'))
      keywordMode.current = { kind, source: kind === 'music' ? source : catalogSource, draft: q }
  }
  function restoreKeyword() {
    const previous = keywordMode.current
    clearResults()
    const mode = previous?.kind || 'music'
    setKind(mode)
    if (mode === 'music') pick(previous?.source || source)
    else pickCatalog(previous!.source)
    query(previous?.draft ?? '')
    input.current?.focus()
  }
  const ended=useRef<string[]>([])
  useEffect(()=>()=>api.cancelLookup(),[])
  const [results, rows] = useState<Track[]>([]),
    [message, hint] = useState(''),
    [chosen, choose] = useState<number[]>([]),
    [menu, context] = useState<{ x: number; y: number; i: number } | null>(null)
  const discovering = page === 'discover' || page.startsWith('discover:')
  useRecord('tab', 'favorites.tab', favoriteTab, page === 'liked' && !filter)
  useRecord('text', listMemoryKey(page), filter, page === 'liked' || s.lists.some((l) => l.id === page))
  const selectedPage = page === 'search' && kind === 'user' && s.prefs.userTabEnabled ? 'find-user' : page
  useEffect(() => {
    if (s.prefs.rememberLibraryPage)
      send({
        type: 'libraryPage',
        navigation: {
          page: selectedPage,
          favorite: s.prefs.rememberTabs ? favoriteTab : 'song',
          section: discovering && s.prefs.rememberTabs ? section : undefined
        }
      })
  }, [selectedPage, favoriteTab, section, s.prefs.rememberLibraryPage, s.prefs.rememberTabs])
  const sidebar = useSlidingSelection(selectedPage)
  const scroll = useRef<HTMLDivElement>(null),
    newSearch = useRef(false),
    returnTo = useRef<{ y: number; index: number; id: string; credit: number; compact: boolean } | null>(null),
    input = useRef<HTMLInputElement>(null),
    request = useRef(0),
    anchor = useRef(0)
  const cn = (a: string, b: string) => (en ? b : a)
  const nav: [string, string, ReactNode][] = [
    ['local', cn('本地音乐', 'Local music'), <Icon name="local" />],
    ['liked', cn('我的收藏', 'Favorites'), <Icon name="favorite" />],
    ['history', cn('播放历史', 'History'), <Icon name="history" />],
    ['queue', cn('播放队列', 'Play queue'), <Icon name="queue" />],
    ['downloads', cn('下载管理', 'Downloads'), <Icon name="downloads" />]
  ]
  const tabs = s.prefs
  if (tabs.annualTabEnabled) nav.push(['annual', cn('听歌报告', 'Listening report'), <CalendarRange />])
  nav.push(['search', cn('搜索', 'Search'), <Search />])
  if (tabs.recommendTabEnabled) nav.push(['discover', cn('推荐', 'Discover'), <Compass />])
  if (tabs.rankTabEnabled) nav.push(['discover:rank', cn('榜单', 'Charts'), <ChartNoAxesColumn />])
  if (tabs.playlistTabEnabled) nav.push(['discover:hot', cn('歌单', 'Playlists'), <ListMusic />])
  if (tabs.albumTabEnabled) nav.push(['discover:newAlbum', cn('专辑', 'Albums'), <Disc3 />])
  if (tabs.artistTabEnabled) nav.push(['discover:singers', cn('歌手', 'Artists'), <MicVocal />])
  if (tabs.radioTabEnabled) nav.push(['discover:hotRadio', cn('电台', 'Radio'), <Radio />])
  if (tabs.mvTabEnabled) nav.push(['discover:mvTop', 'MV', <Clapperboard />])
  if (tabs.userTabEnabled) nav.push(['find-user', cn('用户', 'Users'), <Users />])
  const list = s.lists.find((x) => x.id === page),
    title = nav.find((x) => x[0] === page)?.[1] || list?.title
  const queueApi=useRef<QueueControls>(null)
  const queue = page === 'queue',
    online = page === 'search',
    catalogSearch = online && kind !== 'music',
    showingDetail = online && !!catalogue,
    download = page === 'downloads',
    p = s.prefs
  const liked = useMemo(() => new Set(s.lists.find((l) => l.id === 'liked')?.ids), [s.lists])
  const favoriteCounts = useMemo(() => {
    const counts = new Map<FavoriteKind, number>()
    const add = (key: FavoriteKind) => counts.set(key, (counts.get(key) || 0) + 1)
    for (const id of liked) add(s.tracks[id]?.video ? 'mv' : 'song')
    for (const t of s.favorites) add(t.kind)
    return counts
  }, [liked, s.favorites, s.tracks])
  // Keep the main process sort in sync so "Save current order" always
  // operates on the same order the user sees.
  const orderKey = list && page !== 'liked' ? listMemoryKey(page) : ''
  const priorOrder = useRef<string | undefined>(undefined)
  const defaultOrder = useRef(p.sort + (p.desc ? '/desc' : '/asc'))
  useLayoutEffect(() => {
    const changed = priorOrder.current !== orderKey
    priorOrder.current = orderKey
    if (!orderKey || !p.rememberSort) return
    if (changed) {
      const savedOrder = recall('sort', orderKey) ?? defaultOrder.current
      if (savedOrder) {
        const [field, direction] = savedOrder.split('/')
        const sort = sorts.find(([id]) => id === field)?.[0] ?? ''
        const desc = direction === 'desc'
        if (sort !== p.sort || desc !== p.desc) {
          set({ sort, desc })
          return
        }
      }
    }
    remember('sort', orderKey, p.sort + (p.desc ? '/desc' : '/asc'))
  }, [orderKey, p.sort, p.desc, p.rememberSort])
  const saved = page === 'liked' && favoriteTab !== 'song'
  function change(id: string) {
    if (id !== page) setReportFromHistory(page === 'history' && id === 'annual')
    showCredit(undefined)
    if (id === 'liked' && page !== id)
      setFavoriteTab(favoritePages.find((id) => id === recall('tab', 'favorites.tab')) ?? favoriteTabs.find(([k]) => favoriteCounts.has(k))?.[0] ?? 'song')
    if (page !== id && kind === 'music') {
      returnTo.current = null
      setCatalogue(undefined)
    }
    if(id!==page) {
      fixedStart.current = false
      rememberSection(undefined)
    }
    go(id)
    choose([])
    find(id === page ? '' : recall('text', listMemoryKey(id)) ?? '')
    context(null)
    if (id === page) scroll.current?.scrollTo(0, 0)
  }
  // Commit the destination before focusing. The list filter and the online
  // search box share a ref and the previous input may still be mounted.
  const lastRequest = useRef(pageRequest)
  useLayoutEffect(() => {
    if (!pageRequest || lastRequest.current === pageRequest) return
    lastRequest.current = pageRequest
    const destination = pageRequest.page
    if (!pageRequest.guide || destination !== page) change(destination)
    if (destination === 'liked' && pageRequest.guide) setFavoriteTab('song')
    if (destination === 'local' && pageRequest.query) find(pageRequest.query)
    if (destination === 'queue' || (pageRequest.guide && guide.task.target && destination !== 'search')) return
    if (destination === 'search') {
      const next=pageRequest.kind || 'music'
      const choices=searchSources(next)
      const remembered=p.rememberSources && s.sourceMemory[next]
      const selectedSite = pageRequest.source
      const site = selectedSite && choices.includes(selectedSite) ? selectedSite
        : next === 'music' ? source
        : remembered && choices.includes(remembered) ? remembered
        : choices.includes(catalogSource) ? catalogSource : choices[0]
      changeKind(next)
      if (next !== 'music') pickCatalog(site)
      else pick(site)
      setCatalogue(undefined)
      if (pageRequest.query) void search(pageRequest.query, 1, site, next)
      condense(false)
    }
    const frame = requestAnimationFrame(() => {
      const target = destination === 'search' ? input.current : scroll.current?.querySelector<HTMLElement>('[data-row]')
      const nav = sidebar.current?.querySelector<HTMLElement>('[aria-current="page"]')
      const focus = target ?? nav
      focus?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [pageRequest])
  // Player links have their own navigation stack. Keep the underlying list,
  // query, filters and scroll position mounted while looking at the credits.
  const creditSequence = useRef(0)
  useLayoutEffect(() => {
    if (creditRequest) showCredit({ ...creditRequest, id: ++creditSequence.current, fromPlayer: true })
  }, [creditRequest])
  const [batches, setBatches] = useState(1)
  const batch = batchWindow(p.pageSize, batches, results.length)
  const tracks = useMemo(() => {
    const ids = list?.ids || (page === 'history' ? s.history : [])
    const values = online
      ? results
      : ids.map((id) => s.tracks[id]).filter((t) => t && (page !== 'liked' || !t.video))
    const rows = values.map((t, i) => ({ t, i }))
    const query = filter.toLocaleLowerCase()
    const filtered = query
      ? rows.filter(({ t }) => [t.title, t.artist, t.album].join(' ').toLocaleLowerCase().includes(query))
      : rows
    if (list && p.sort) {
      const compare = compareTracks(p.sort, p.desc)
      filtered.sort((a, b) => compare(a.t, b.t))
    }
    return online && !filter ? filtered.slice(0, batch.limit) : filtered
  }, [
    batch.limit,
    page,
    s.tracks,
    list,
    page === 'history' ? s.history : undefined,
    results,
    p.sort,
    p.desc,
    filter,
    online
  ])
  // Queue changes also update history and clone preferences. Neither should
  // rescan the background library for every handoff or drawer interaction.
  const showPlays = useMemo(
    () => tracks.some(({ t }) => visiblePlays(t, p) != null),
    [tracks, p.showSongPlays]
  )
  const hasMissing = useMemo(() => tracks.some(({ t }) => t.missing), [tracks])
  const v = useVirtualizer({
    count: tracks.length,
    scrollPaddingEnd: 135,
    getScrollElement: () => scroll.current,
    estimateSize: () => trackHeight(p.compact),
    overscan: 8
  })
  useBrowsePosition(scroll, (list && !saved && !online || page === 'history') && tracks.length
    ? listMemoryKey(page) + '.' + viewId(filter) : '', listRows(tracks.length, (i) => tracks[i].t.id, trackHeight(p.compact)))
  useEffect(() => {
    v.measure()
  }, [p.compact, v])
  // The virtualizer keeps the previous offset while the result list is unmounted.
  // Reset only after the first batch has mounted, never when appending.
  useLayoutEffect(() => {
    if (!newSearch.current || !scroll.current || !online || catalogue || !results.length) return
    newSearch.current = false
    v.scrollToOffset(0)
  }, [results, online, catalogue, v])
  const task = guide.task
  const [guideRow, setGuideRow] = useState<HTMLDivElement | null>(null)
  const guidePage = creditPage || catalogue || catalogSearch || saved || download || discovering || page === 'annual' ? '' : page
  useLayoutEffect(() => guide.setLibraryPage(guidePage), [guidePage, guide.setLibraryPage])
  const guiding = guidedStart && guide.visibleTask && task.page === guidePage
  const invite = guidedStart && !guide.dismissed && page === 'local' && !filter && !list?.ids.length &&
    (task.phase === 'idle' || task.phase === 'choose')
  const showHint = guiding && !invite && task.phase !== 'idle' && task.phase !== 'explore' && task.phase !== 'done'
  const highlighted = useMemo(() => {
    if (!showHint) return -1
    if (task.target) return tracks.findIndex(({ t }) => t.id === task.target && candidate(t))
    return task.phase === 'search' ? tracks.findIndex(({ t }) => candidate(t)) : -1
  }, [showHint, task.target, task.phase, tracks])
  const guidedTrack = tracks[highlighted]?.t
  const targetHidden = useMemo(() => !!filter && !!task.target && !guidedTrack && !!list?.ids.includes(task.target),
    [filter, task.target, guidedTrack, list])
  const queueWarning = useMemo(() => {
    if (!guidedTrack || active(s)?.id === guidedTrack.id || queue || !s.queue.length) return false
    const items = tracks.filter(({ t }) => canPlay(t))
    return items.length !== s.queue.length || items.some(({ t }, i) => t.id !== s.queue[i].id)
  }, [guidedTrack, queue, tracks, s.queue, s.current])
  const lastFocus = useRef<Guide['task'] | undefined>(undefined)
  useLayoutEffect(() => {
    if (!guidedTrack || task.failed || task.phase !== 'pick' || lastFocus.current === task || !scroll.current) return
    const focused = document.activeElement
    if (focused !== document.body && !focused?.closest('.qs-start, .qs-hint, .library .nav, .guide, header')) return
    v.scrollToIndex(highlighted, { align: 'center' })
    const frame = requestAnimationFrame(() => {
      const row = scroll.current?.querySelector<HTMLElement>('[data-guide-track]')
      if (row && (document.activeElement === focused || document.activeElement === document.body)) {
        lastFocus.current = task
        row.focus({ preventScroll: true })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [guidedTrack?.id, highlighted, task, v])
  function clearSelection() {
    const node = scroll.current
    if (node && document.activeElement?.closest('.track-toolbar')) {
      // Keep keyboard navigation in view when the focused toolbar becomes inert.
      const visible = v.getVirtualItems().filter(
        (item) => item.start >= node.scrollTop && item.end <= node.scrollTop + node.clientHeight
      )
      const target = visible.find((item) => chosen.includes(item.index)) ?? visible[0]
      if (target) node.querySelector<HTMLElement>('[data-row="' + target.index + '"]')?.focus({ preventScroll: true })
    }
    choose([])
  }
  function rememberRow(index: number) {
    const node = scroll.current
    const row = node?.querySelector('[data-row="' + index + '"]')
    const credit = Array.from(row?.querySelectorAll('.credit') ?? []).indexOf(document.activeElement!)
    returnTo.current = { y: node?.scrollTop || 0, index, id: tracks[index].t.id, credit, compact: condensed }
  }
  useLayoutEffect(() => {
    const saved = returnTo.current
    if (!online || catalogue || !saved || !scroll.current) return
    returnTo.current = null
    const found = tracks.findIndex(({ t }) => t.id === saved.id)
    const index = found < 0 ? saved.index : found
    const y = saved.y + (index - saved.index) * trackHeight(p.compact)
    scrollMark.current = y
    condense(saved.compact)
    scroll.current.scrollTop = y
    const origin = scroll.current
    const frame = requestAnimationFrame(() => {
      const node = scroll.current
      if (node !== origin) return
      node.scrollTop = y
      const row = node.querySelector<HTMLElement>('[data-row="' + index + '"]')
      const target = row?.querySelectorAll<HTMLElement>('.credit')[saved.credit] ?? row
      target?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [online, catalogue])
  useEffect(() => {
    // A hidden navigation item can still be opened from playback history.
    if (!title && page !== 'annual') change('local')
  }, [title, page])
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (
        queue ||
        creditPage ||
        page === 'annual' ||
        discovering ||
        document.querySelector('.popup-layer:not([inert]) > .backdrop,.popup-menu') ||
        document.querySelector('.library-wrap[hidden]')
      )
        return
      if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        if (online) condense(false)
        input.current?.focus()
      }
      if (saved || showingDetail) return
      if (online && !catalogSearch && (report || message) && e.altKey && e.key === 'ArrowLeft' &&
        !e.defaultPrevented && !e.isComposing) {
        e.preventDefault()
        backToSearch()
        return
      }
      if (e.key === 'Escape') {
        if (e.defaultPrevented || e.isComposing) return
        if (menu) context(null)
        else if (chosen.length) clearSelection()
        else find('')
      }
      if (e.target instanceof HTMLInputElement) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault()
        const selected=new Set(chosen)
        choose(tracks.map((_,i)=>i).filter(i=>!selected.has(i)))
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        choose(tracks.map((_, i) => i))
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [tracks, chosen, menu, page, saved, showingDetail, creditPage, online, catalogSearch, report, message])
  const searchDefaults = useRef([p.defaultSource, p.rememberSources])
  useEffect(() => {
    if (searchDefaults.current[0] === p.defaultSource && searchDefaults.current[1] === p.rememberSources) return
    searchDefaults.current = [p.defaultSource, p.rememberSources]
    const nextKind = sourceMode(initialSource)
    const typed = nextKind !== 'music'
    if (!typed) pick(initialSource)
    if (kind !== 'music' && kind !== 'programSearch') return
    if (nextKind === kind && initialSource === (typed ? catalogSource : source)) return
    if (typed) pickCatalog(initialSource)
    setKind(nextKind)
    clearResults()
  }, [p.defaultSource, p.rememberSources])
  function play(i: number, doubleClick = false) {
    const row = tracks[i]?.t
    if (row?.source === 'LZ' && row.album === '专辑' && row.resourceId) {
      const detail = {
        kind: 'albumId', source: row.source, term: row.resourceId, name: row.title, id: ++creditSequence.current
      }
      if (online) {
        rememberRow(i)
        setCatalogue(detail)
      } else showCredit(detail)
      return
    }
    if (row?.source && !canPlay(row)) {
      send({ type: 'sourcePage', id: row.id })
      return
    }
    if (guiding && guide.active && row && candidate(row)) {
      if (!guide.start(row.id)) return
      if (row.id === active(s)?.id) {
        if (!s.playing || s.error || s.deferred) send({ type: 'toggle' })
        return
      }
    }
    {
      const valid = (row: (typeof tracks)[number]) => canPlay(row.t)
      send({
        type: 'play',
        doubleClick,
        ids: tracks.filter(valid).map((x) => x.t.id),
        index: tracks.slice(0, i).filter(valid).length
      })
    }
    if (tracks[i]?.t.video) playingPage()
  }
  function clearResults() {
    scrollMark.current = 0
    find('')
    condense(false)
    returnTo.current = null
    setRetrying(false)
    request.current++
    api.cancelLookup()
    submitted.current=''
    ended.current=[]
    summary(undefined)
    rows([])
    choose([])
    setCatalogue(undefined)
    setPage(1)
    setMore(false)
    hint('')
    context(null)
  }
  function backToSearch() {
    clearResults()
    scroll.current?.scrollTo(0, 0)
    input.current?.focus()
  }
  function changeKind(key: string, quick = false) {
    if (key === kind) return
    if (key.endsWith('Id')) rememberKeyword()
    const options = searchSources(key)
    const remembered = p.rememberSources && s.sourceMemory[key]
    const prior = kind === 'music' ? source : catalogSource
    const preferred = key === 'music' ? source : remembered
    const next =
      (!quick || prior !== 'ALL' && remembered) && preferred && options.includes(preferred)
        ? preferred
        : options.includes(prior)
          ? prior
          : options[0]
    if (key === 'music') pick(next)
    else pickCatalog(next)
    clearResults()
    setKind(key)
    input.current?.focus()
    if (quick && options.includes(prior) && !kind.endsWith('Id') && !key.endsWith('Id') && q.trim() && (catalogue || results.length || message) && !/^https?:/i.test(q.trim())) void search(q.trim(), 1, next, key)
  }
  function changeSource(key: string) {
    const mode = kind === 'music' ? sourceMode(key) : kind
    clearResults()
    setKind(mode)
    input.current?.focus()
    if (mode === 'music') pick(key)
    else pickCatalog(key)
    if (p.rememberSources) send({ type: 'rememberSource', id: mode, name: key })
    if ((!mode.endsWith('Id') && q.trim() && !/^https?:/i.test(q.trim())) || (mode === 'music' && ['LZ', 'FA'].includes(key))) void search(q.trim(), 1, key, mode)
  }
  async function retrySite(site: string) {
    if (!site || source !== 'ALL' || !s.partial.includes(site) || retrying) return
    const token = ++request.current
    setRetrying(true)
    hint('')
    try {
      const page = s.partialPages?.[site]?.[0] ?? num
      const retry=await api.lookup({kind:'music',term:submitted.current,source:site,page,retry:true})
      if(retry.failed.length)throw Error('unavailable')
      const restored = retry.songs
      if (token !== request.current) return
      summary(old=>old&&({...old,responded:old.responded+(page===1?1:0),failed:old.failed.filter(k=>k!==site)}))
      rows((current) => appendPage(current, restored, (t) => t.id))
      if (restored.length && page === num && retry.more) {
        ended.current=ended.current.filter(key=>key!==site)
        setMore(true)
      }
      hint(restored.length ? '' : site + cn(' 没有匹配结果', ' returned no matches'))
    } catch {
      if (token === request.current)
        hint(site + cn(' 仍不可用，可再次重试', ' remains unavailable. Try again.'))
    } finally {
      if (token === request.current) setRetrying(false)
    }
  }
  async function moreSongs() {
    if (!filter && batch.pending) {
      setBatches(batch.next)
      return
    }
    const token = ++request.current
    const next = num + 1
    const data=await api.lookup({kind:'music',term:submitted.current,source,page:next,ended:ended.current,originalOrder})
    if(token!==request.current)return
    if(!data.responded&&data.failed.length)throw Error('unavailable')
    const items=data.songs
    summary(old=>old&&({...old,issues:{...old.issues,...data.issues}}))
    ended.current=repeatedSites(results,data)
    setMore(anotherPage(data,ended.current))
    if (token !== request.current) return
    const merged = appendPage(results, items, (t) => t.id)
    if (merged === results) {
      setMore(false)
      return
    }
    setBatches(batch.next)
    rows(merged)
    setPage(next)
  }
  async function search(term: string, n = 1, src = kind === 'music' ? source : catalogSource, mode = kind, order = originalOrder) {
    if (n === 1) find('')
    if (guiding && guide.active && mode === 'music' && n === 1) guide.beginSearch()
    scrollMark.current = 0
    condense(false)
    setRetrying(false)
    if (mode !== 'music') {
      api.cancelLookup()
      if (term.trim()) {
        if (
          mode === 'playlistId' ||
          mode === 'albumId' ||
          mode === 'artistId' ||
          mode === 'radioId' ||
          mode === 'userId'
        ) {
          const match =
            mode === 'userId'
              ? userInput(term, src)
              : mode === 'radioId'
                ? radioInput(term, src)
                : mode === 'artistId'
                  ? artistInput(term, src)
                  : mode === 'albumId'
                    ? albumInput(term, src)
                    : playlistInput(term, src)
          if (!match) return
          term = match.id
          src = match.source
          pickCatalog(src)
        }
        if (mode === 'programSearch') {
          const direct = programInput(term, src)
          if (direct) {
            term = programLink(direct)
            src = direct.source
            pickCatalog(src)
          } else if (/^https?:\/\//i.test(term.trim())) return
        }
        query(term)
        setCatalogue({ kind: mode, term, source: src, id: ++request.current })
      }
      return
    }
    if (!term.trim() && !['LZ', 'FA'].includes(src)) return
    returnTo.current = null
    setCatalogue(undefined)
    const token = ++request.current
    setRetrying(true)
    setMore(false)
    rows([])
    submitted.current=term||src
    ended.current=[]
    summary(undefined)
    hint(cn('搜索中…', 'Searching…'))
    query(term)
    choose([])
    try {
      let previewed=false
      const data=await api.lookup({kind:'music',term:submitted.current,source:src,page:n,originalOrder:order},partial=>{
        if(token!==request.current||!partial.songs.length)return
        previewed=true
        newSearch.current=true
        setBatches(1)
        rows(partial.songs)
        summary(partial)
        hint('')
      })
      if(token!==request.current)return
      summary(data)
      if(!data.responded&&data.failed.length)throw Error('search-'+Object.values(data.issues)[0])
      ended.current=data.ended
      const items = data.songs
      if (token !== request.current) return
      if (!items.length) {
        if (n === 1) rows([])
        hint(data.failed.length?cn('部分来源未响应，可重试','Some sources failed. Retry.'):cn('没有找到「' + submitted.current + '」，试试缩短关键词或切换音源。','No matches for “' + submitted.current + '”. Shorten your query or change sources.'))
        return
      }
      hint('')
      newSearch.current = n === 1 && !previewed
      setBatches(1)
      rows(items)
      setPage(n)
      setMore(data.more)
    } catch (e) {
      if (token !== request.current) return
      if (n === 1) rows([])
      const messages: Record<string, string> = {
        timeout: cn('请求超时，请重试', 'Request timed out'),
        restricted: cn('平台限制访问，请在原站查看', 'Access restricted. Check the original site.'),
        certificate: cn('来源证书验证失败，连接已停止', 'Source certificate validation failed'),
        limited: cn('请求过于频繁，请稍后重试', 'Rate limited. Try later.'),
        offline: cn('平台接口已下线或地址失效', 'Endpoint unavailable'),
        format: cn('暂时无法解析平台响应', 'Unexpected response format')
      }
      hint(
        messages[/search-(\w+)/.exec(String(e))?.[1] || ''] ||
          cn('音源暂时无法访问，请重试', 'Source unavailable. Try again.')
      )
    } finally {
      if (token === request.current) setRetrying(false)
    }
  }
  function locate(index: number) {
    if (index < 0) return
    choose([index])
    anchor.current = index
    v.scrollToIndex(index, { align: 'center' })
  }
  const selected = chosen.filter((i) => tracks[i]),
    ids = selected.map((i) => tracks[i].t.id),
    allLiked = ids.length > 0 && ids.every((id) => liked.has(id))
  const editList = (action: ListEdit['action'], positions?: number[], target?: number) => {
    if (!list) return
    send({ type: 'listEdit', id: list.id, action, snapshot: list.ids, positions, target })
    choose([])
    context(null)
  }
  const action = (type: 'append' | 'insert' | 'like' | 'remove' | 'addTo', target = page) => {
    if (type === 'remove' && list)
      return editList(
        'remove',
        selected.map((i) => tracks[i].i)
      )
    send({
      type,
      ids,
      list: target
    })
    context(null)
    clearSelection()
  }
  useImperativeHandle(controls, (): ListControls | undefined => {
    if(queue&&!creditPage)return queueApi.current??undefined
    if (creditPage || catalogue || catalogSearch || saved || download || discovering || page === 'annual') return
    return {
      count: tracks.length,
      selected: ids.length,
      filter(text) {
        choose([])
        find(text)
        scroll.current?.scrollTo(0, 0)
      },
      selectAll: () => choose(tracks.map((_, i) => i)),
      invert: () => {
        const selected = new Set(chosen)
        choose(tracks.map((_, i) => i).filter(i => !selected.has(i)))
      },
      clear: clearSelection,
      play: () => {
        const playable = ids.filter(id => canPlay(s.tracks[id]))
        if (playable.length) send({ type: 'play', ids: playable })
      },
      append: () => action('append'),
      insert: () => action('insert'),
      like: () => action('like')
    }
  })
  const songList = !!list && !saved
  const localSelection = songList && selected.some((i) => !tracks[i].t.source)
  const current = active(s)
  const add = (
    <>
      <button className="pill primary" onClick={() => send({ type: 'files', list: page })}>
        <Icon name="file" />
        {cn('添加歌曲文件', 'Add files')}
      </button>
      <button className="pill" onClick={() => send({ type: 'folder', list: page })}>
        <Icon name="addFolder" />
        {cn('添加文件夹', 'Add folder')}
      </button>
    </>
  )
  return (
    <div className="library" data-import-list={songList ? page : undefined}>
      <aside ref={sidebar} className={'sliding' + (p.showTabText ? '' : ' icons-only')}>
        <i className="slide-mark" aria-hidden="true" />
        <div className="caption">{cn('我的音乐', 'LIBRARY')}</div>
        {nav.map(([id, name, icon]) => (
          <div key={id}>
            {id === 'search' && <div className="caption">{cn('在线音乐', 'ONLINE')}</div>}
            <button
              aria-current={id === selectedPage ? 'page' : undefined}
              aria-label={name}
              data-tip={!p.showTabText ? name : undefined}
              className={'nav ' + (id === selectedPage ? 'selected' : '')}
              onClick={() => {
                if (id === 'find-user') {
                  change('search')
                  changeKind('user')
                  requestAnimationFrame(() => input.current?.focus())
                } else {
                  if (id === 'search' && selectedPage === 'find-user') changeKind('music')
                  change(id)
                }
              }}
            >
              {icon}
              {p.showTabText && name}
              {p.showTabText && id === 'liked' && liked.size + s.favorites.length > 0 && (
                <small>{liked.size + s.favorites.length}</small>
              )}
            </button>
          </div>
        ))}
        <div className="caption row">
          {p.showTabText && cn('我的歌单', 'PLAYLISTS')}
          <div className="grow" />
          <Btn title={cn('新建歌单', 'New playlist')} click={() => open('create')}>
            <Icon name="newPlaylist" />
          </Btn>
        </div>
        {s.lists.slice(2).map((l) => {
          const count = l.ids.length
          const description = en ? count + (count === 1 ? ' track' : ' tracks') : count + ' 首'
          return (
            <button
              className={'nav playlist-nav' + (l.id === page ? ' selected' : '')}
              key={l.id}
              aria-label={l.title}
              aria-description={description}
              data-tip={l.title + ' · ' + description}
              aria-current={l.id === page ? 'page' : undefined}
              onClick={() => change(l.id)}
            >
              {p.showTabText ? (
                <>
                  <Icon name="playlistFolder" />
                  <span>{l.title}</span>
                  <small>{count}</small>
                </>
              ) : (
                <span className="playlist-initial">{Array.from(l.title)[0]}</span>
              )}
            </button>
          )
        })}
        {p.showMotto&&p.showTabText&&<SidebarMotto en={en}/>}
      </aside>
      {creditPage && (
        <section className="content discover-page player-credit-page" data-kind={creditPage.kind} data-term={creditPage.term}>
          <Discover
            key={creditPage.id}
            open={open}
            s={s}
            send={send}
            en={en}
            playingPage={playingPage}
            request={creditPage}
            back={() => showCredit(undefined)}
          />
        </section>
      )}
      {queue?<section hidden={!!creditPage} className="content qb-content">
        <QueueBoard api={queueApi} s={s} en={en} send={send} open={open}
          initial={pageRequest?.page==='queue'?pageRequest.queueContext:undefined}
          locate={pageRequest?.page==='queue'&&pageRequest.kind==='locate'}
          comments={setComments}
          details={(track,kind)=>showCredit({kind,term:kind==='artist'?track.artist:track.album||'',source:track.source||'ALL',id:++creditSequence.current})}/>
      </section>:<section
        hidden={!!creditPage}
        data-condensed={online && condensed || undefined}
        onFocusCapture={(e) => {
          if (online && (e.target === input.current || (e.target as Element).closest('.lookup-chrome')))
            condense(false)
        }}
        onScrollCapture={(e) => {
          const node = e.target as HTMLElement
          if (!online || !node.matches('.search-page > .scroll:not(.search-start)') ||
              node.parentElement?.querySelector(':scope > .entity-detail')) return
          const y = node.scrollTop
          const delta = y - scrollMark.current
          if (Math.abs(delta) < 18 && y > 28) return
          scrollMark.current = y
          if (y <= 28 || delta < -18) condense(false)
          else if (delta > 0 && y > 104 && node.scrollHeight - node.clientHeight - y > 80)
            condense(true)
        }}
        className={
          'content' + (page === 'annual' ? ' annual-content' : '') +
          (online
            ? ' search-page'
            : discovering
              ? ' discover-page'
              : page === 'liked'
                ? ' favorites-page'
                : '')
        }
      >
        {online && (
          <SearchPanel
            s={s}
            en={en}
            send={send}
            input={input}
            kind={kind}
            q={q}
            source={catalogSearch ? catalogSource : source}
            hasResults={!!(catalogue || report || results.length || message)}
            changeKind={changeKind}
            restore={restoreKeyword}
            changeSource={changeSource}
            open={(mode,src,id)=>{
              if(mode.endsWith('Id')) rememberKeyword()
              clearResults()
              setKind(mode)
              pickCatalog(src)
              void search(mode==='programSearch'?'id:'+id:id,1,src,mode)
            }}
            edit={query}
            submit={(text) => void search(text)}
          />
        )}
        {page === 'annual' ? (
          <AnnualReport back={reportFromHistory || !tabs.annualTabEnabled ? () => change('history') : undefined} s={s} en={en} send={send} open={open} library={() => change('local')} />
        ) : discovering ? (
          <Discover
            key={page}
            memoryScope={page}
            initialSource={fixedStart.current ? p.fixedSource : undefined}
            initialSection={section||page.split(':')[1]}
            onSection={rememberSection}
            open={open}
            s={s}
            send={send}
            en={en}
            playingPage={playingPage}
            back={() => change('local')}
          />
        ) : catalogSearch || showingDetail ? (
          catalogue && (
            <Discover
              open={open}
              key={catalogue.id}
              s={s}
              send={send}
              en={en}
              playingPage={playingPage}
              request={catalogue}
              back={catalogSearch ? backToSearch : () => setCatalogue(undefined)}
            />
          )
        ) : (
          <>
            {!online && (
              <div className="row heading">
                <h1 data-tip={list ? title : undefined}>{title}</h1>
                <span className="count">
                  {page === 'liked'
                    ? liked.size + s.favorites.length
                    : download
                      ? s.jobs.length
                      : tracks.length}
                </span>
                <div className="grow" />
                {list && page !== 'local' && page !== 'liked' && (
                  <Btn title={cn('管理歌单', 'Edit playlist')} click={() => open('rename:' + page)}>
                    <Icon name="more" />
                  </Btn>
                )}
                {download ? (
                  <DownloadActions s={s} en={en} send={send} />
                ) : (
                  <div className="filter">
                    <Icon name="search" />
                    <input
                      ref={input}
                      placeholder={
                        cn('搜索列表', saved ? 'Filter favorites' : 'Filter tracks')
                      }
                      value={filter}
                      onChange={(e) => {
                        choose([])
                        find(e.target.value)
                      }}
                    />
                    <Reveal mode="inline">
                      {filter && (
                        <Btn
                          title={cn('清除输入', 'Clear input')}
                          click={() => {
                            find('')
                            choose([])
                            input.current?.focus()
                          }}
                        >
                          <Icon name="close" />
                        </Btn>
                      )}
                    </Reveal>
                  </div>
                )}
              </div>
            )}
            {page === 'liked' && (
              <nav className="browse-nav favorite-tabs" aria-label={cn('收藏分类', 'Favorite categories')}>
                {favoriteTabs.map(([key, zh, english]) => {
                  const Glyph = favoriteIcons[key]
                  return (
                    <button
                      key={key}
                      aria-current={favoriteTab === key ? 'page' : undefined}
                      aria-label={cn(zh, english)}
                      onClick={() => {
                        if (favoriteTab === key) return
                        choose([])
                        context(null)
                        find('')
                        setFavoriteTab(key)
                      }}
                    >
                      <span><Glyph size={15} aria-hidden="true" />{cn(zh, english)}</span>
                      <small>{favoriteCounts.get(key) || 0}</small>
                    </button>
                  )
                })}
              </nav>
            )}
            {saved ? (
              <Discover
                open={open}
                key={favoriteTab}
                s={s}
                send={send}
                en={en}
                playingPage={playingPage}
                saved={{ kind: favoriteTab, filter, find }}
                back={() => setFavoriteTab('song')}
              />
            ) : download ? (
              <DownloadList s={s} en={en} send={send} />
            ) : (
              <>
                <Reveal mode="block" className="track-toolbar">
                  {!!(tracks.length || filter) && (!online || !!ids.length) && (
                    <ActionSwitch selected={!!ids.length} className="row toolbar">
                      {ids.length ? (
                        <>
                          <button
                            className="pill primary"
                            disabled={!ids.some((id) => canPlay(s.tracks[id]))}
                            onClick={() =>
                              send({
                                type: 'play',
                                ids: ids.filter((id) => canPlay(s.tracks[id]))
                              })
                            }
                          >
                            <Icon name="play" />
                            {cn('播放所选', 'Play')} · {ids.length}
                          </button>
                          <Btn
                            title={s.prefs.queuePlacement === 'insert' ? cn('下一首播放', 'Play next') : cn('追加到队尾', 'Append')}
                            click={() => action(s.prefs.queuePlacement === 'insert' ? 'insert' : 'append')}
                          >
                            <Icon name={s.prefs.queuePlacement === 'insert' ? 'playNext' : 'append'} />
                          </Btn>
                          <Btn title={allLiked ? cn('取消收藏', 'Remove favorite') : cn('收藏', 'Favorite')} click={() => action('like')}>
                            <Icon name={allLiked ? 'favorited' : 'favorite'} />
                          </Btn>
                          {!online && (
                            <Btn
                              title={cn('移除', 'Remove')}
                              click={() => action('remove')}
                            >
                              <Icon name="listRemove" />
                            </Btn>
                          )}
                          <Btn title={cn('反选当前列表','Invert selection')} click={()=>{
                            const picked=new Set(selected)
                            choose(tracks.map((_,i)=>i).filter(i=>!picked.has(i)))
                          }}>
                            <Icon name="invertSelection" />
                          </Btn>
                          <button className="pill" onClick={clearSelection}>
                            <Icon name="clearSelection" />
                            {cn('取消选择', 'Cancel')}
                          </button>
                        </>
                      ) : (
                        <>
                          <button className="pill primary" disabled={!tracks.length} onClick={() => play(0)}>
                            <Icon name="playList" />
                            {filter
                              ? cn('播放筛选结果', 'Play results') + ' · ' + tracks.length
                              : cn('播放全部', 'Play all')}
                          </button>
                          {songList && add}
                          {songList && (
                            <Btn
                              title={cn('检查本地文件', 'Check local files')}
                              click={() => send({ type: 'checkFiles', list: page })}
                            >
                              <Icon name="checkFiles" />
                            </Btn>
                          )}
                          {current && (
                            <Btn
                              title={cn('定位当前曲目', 'Locate current track')}
                              click={() =>
                                locate(
                                  tracks.findIndex(({t})=>t.id===current.id)
                                )
                              }
                            >
                              <Icon name="locatePlaying" />
                            </Btn>
                          )}
                          <div className="grow" />
                          {page === 'history' && (
                            <Btn
                              title={cn('清空', 'Clear')}
                              disabled={!!filter}
                              click={() => send({ type: 'clearHistory' })}
                            >
                              <Icon name="clear" />
                            </Btn>
                          )}
                          {list && (
                            <>
                              <select
                                aria-label={cn('歌曲排序', 'Sort tracks')}
                                {...helpTip('sort', en)}
                                value={p.sort}
                                disabled={!!filter}
                                onChange={(e) => set({ sort: e.target.value })}
                              >
                                <option value="">{cn('默认顺序', 'Default')}</option>
                                {sorts.map(([key, , zh, eng]) => (
                                  <option key={key} value={key}>
                                    {cn(zh, eng)}
                                  </option>
                                ))}
                              </select>
                              <Btn
                                title={
                                  p.desc
                                    ? cn('改为升序', 'Sort ascending')
                                    : cn('改为降序', 'Sort descending')
                                }
                                hint={settingHelp('desc', en)}
                                disabled={!p.sort || !!filter}
                                click={() => set({ desc: !p.desc })}
                              >
                                <Icon name={p.desc ? 'sortAscending' : 'sort'} />
                              </Btn>
                              <select
                                value=""
                                aria-label={cn('歌单操作', 'Playlist actions')}
                                {...helpTip('playlistActions', en)}
                                onChange={(e) => {
                                  const action = e.target.value
                                  if (action === 'missing')
                                    choose(tracks.flatMap(({ t }, i) => (t.missing ? [i] : [])))
                                  else if (action === 'refresh')
                                    send({ type: 'refreshTracks', items: tracks.map(({ t }) => t.id) })
                                  else if (
                                    action === 'reverse' ||
                                    action === 'dedupe' ||
                                    action === 'clear' ||
                                    action === 'sort'
                                  )
                                    editList(action)
                                }}
                              >
                                <option value="" disabled>
                                  {cn('更多', 'More')}
                                </option>
                                <option value="sort" disabled={!!filter || !p.sort}>
                                  {cn('保存当前排序', 'Save current order')}
                                </option>
                                <option value="reverse" disabled={!!filter}>
                                  {cn('倒序', 'Reverse')}
                                </option>
                                <option value="dedupe" disabled={!!filter}>
                                  {cn('移除重复项', 'Remove duplicates')}
                                </option>
                                <option value="refresh" disabled={!tracks.some(({ t }) => !t.source)}>
                                  {cn('重新读取标签', 'Reload tags')}
                                </option>
                                <option value="missing" disabled={!hasMissing}>
                                  {cn('选中失效文件', 'Select missing files')}
                                </option>
                                <option value="clear" disabled={!!filter}>
                                  {cn('清空歌单', 'Clear playlist')}
                                </option>
                              </select>
                            </>
                          )}
                        </>
                      )}
                    </ActionSwitch>
                  )}
                </Reveal>
                {online && report && (
                  <LookupSummary back={backToSearch} term={submitted.current} source={source} kind="music" count={results.length}
                    en={en} loading={retrying} original={originalOrder} failures={source === 'ALL' ? s.partial : []}
                    pending={s.partialPages} issues={report.issues} retry={retrySite}
                    sort={() => {
                      keepOrder(!originalOrder)
                      void search(submitted.current, 1, source, kind, !originalOrder)
                    }}>
                    {filter && <button className="link" onClick={() => find('')}>{cn('清除筛选','Clear filter')} · {filter}</button>}
                    <Reveal mode="inline" className="lookup-tools">
                      {!!tracks.length && !ids.length && (<>
                        <Btn title={cn('播放全部', 'Play all')} click={() => play(0)}>
                          <Icon name="playList" />
                        </Btn>
                        {current && tracks.some(({ t }) => t.id === current.id) && (
                          <Btn title={cn('定位当前曲目', 'Locate current track')}
                            click={() => locate(tracks.findIndex(({ t }) => t.id === current.id))}>
                            <Icon name="locatePlaying" />
                          </Btn>
                        )}
                      </>)}
                    </Reveal>
                  </LookupSummary>
                )}
                <Reveal>
                  {online && message && (
                    <div className="search-feedback">
                      {!report && <ResultBack back={backToSearch} en={en} />}
                      <span className="search-status" role="status">
                        {retrying && !report && <BusyIcon />}
                        {message}
                        {!retrying && (!report || ((source !== 'ALL' || (guiding && guide.active && !report.responded)) && !!report.failed.length)) && <button className="link" onClick={()=>void search(submitted.current||q)}><ActionRefreshCw size={15} aria-hidden="true" className="action-symbol" />{cn('重试','Retry')}</button>}
                      </span>
                    </div>
                  )}
                </Reveal>
                {playerHint}
                {showHint && <TrackHint
                  guide={guide} en={en} s={s} online={online} track={guidedTrack}
                  row={guideRow}
                  filtered={targetHidden} clear={() => find('')} locate={() => locate(highlighted)}
                  play={() => { if (highlighted >= 0) play(highlighted) }}
                  blocked={online && !guidedTrack ? tracks[0]?.t : undefined}
                  locked={online && !!report && Object.values(report.issues).includes('restricted')}
                  replaceQueue={queueWarning} searching={retrying}
                />}
                {!tracks.length ? (
                  online ? null : invite ? (
                    <div className="empty qs-empty">
                      <StartCard s={s} en={en} guide={guide} open={() => open('guide')} />
                    </div>
                  ) : (
                    <div className="empty">
                      <div className="discArt">
                        <div>
                          <Disc3 />
                        </div>
                      </div>
                      <h2>
                        {songList && !filter
                          ? cn('把喜欢的音乐带进来', 'Bring your music in')
                          : cn('这里还没有歌曲', 'No tracks here')}
                      </h2>
                      <p>
                        {songList && !filter
                          ? cn(
                              '将歌曲或文件夹拖到这里，也可以从电脑中选择',
                              'Drop files or folders here, or select them below'
                            )
                          : filter
                            ? cn('尝试其他关键词', 'Try another keyword')
                            : cn('从本地音乐或推荐页添加歌曲', 'Add songs from your library or Discover')}
                      </p>
                      {songList && !filter && (
                        <>
                          <div className="row">{add}</div>
                          <button
                            className="guide-launch"
                            onClick={() => open('guide')}
                            aria-label={cn('首次使用指南', 'Quick start')}
                          >
                            <ActionBookOpen aria-hidden="true" />
                            <strong>{cn('首次使用指南', 'Quick start')}</strong>
                            <small>{cn('3 步学会播放和看歌词', 'Play music and find lyrics in 3 steps')}</small>
                            <ChevronRight aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  )
                ) : (
                  <>
                    <TrackHeading en={en} showPlays={showPlays} extra={online} />
                    <div className="scroll" ref={scroll}>
                      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
                        {v.getVirtualItems().map((item) => {
                          const i = item.index,
                            { t } = tracks[i]
                          const on = t.id === current?.id
                          return (
                            <div
                              key={item.key}
                              className={
                                'track item track-line ' +
                                (on ? 'current ' : '') +
                                (chosen.includes(i) ? 'selected' : '')
                              }
                              data-extra={online || undefined}
                              data-plays={showPlays || undefined}
                              data-track={t.title}
                              data-row={i}
                              data-guide-track={i === highlighted || undefined}
                              ref={i === highlighted ? setGuideRow : undefined}
                              role={i === highlighted ? 'group' : undefined}
                              aria-label={i === highlighted ? t.title || cn('未命名曲目', 'Untitled track') : undefined}
                              aria-describedby={i === highlighted ? 'qs-row' : undefined}
                              aria-keyshortcuts={i === highlighted ? 'Enter' : undefined}
                              aria-current={on ? 'true' : undefined}
                              style={{ transform: 'translateY(' + item.start + 'px)', height: item.size }}
                              tabIndex={0}
                              draggable={(!!list && !p.sort) && !filter}
                              onMouseDown={(e) => {
                                if (e.shiftKey && e.button === 0) e.preventDefault()
                              }}
                              onPointerDown={(e) => {
                                // Let Chromium start a text selection instead of reordering the row.
                                e.currentTarget.draggable =
                                  (!!list && !p.sort) && !filter &&
                                  !(e.target as Element).closest('.trackTitle strong, .bound-mv, .credit, span[data-tip]')
                              }}
                              onDragStart={(e) =>
                                e.dataTransfer.setData('application/x-lightmusic-row', String(i))
                              }
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                if (filter || !list || p.sort) return
                                const from = e.dataTransfer.getData('application/x-lightmusic-row')
                                if (!/^\d+$/.test(from) || +from >= tracks.length) return
                                e.stopPropagation()
                                e.preventDefault()
                                const positions = selected.includes(+from) ? selected : [+from]
                                editList('move', positions, i)
                              }}
                              onKeyDown={(e) => {
                                if (e.target !== e.currentTarget) return
                                if (e.key === 'Enter') play(i)
                                if (
                                  e.key === 'ArrowDown' ||
                                  e.key === 'ArrowUp' ||
                                  e.key === 'Home' ||
                                  e.key === 'End'
                                ) {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  const to =
                                    e.key === 'Home'
                                      ? 0
                                      : e.key === 'End'
                                        ? tracks.length - 1
                                        : Math.min(
                                            tracks.length - 1,
                                            Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1))
                                          )
                                  if (!e.shiftKey) anchor.current = to
                                  const from = Math.min(anchor.current, to)
                                  choose(
                                    Array.from(
                                      { length: Math.abs(anchor.current - to) + 1 },
                                      (_, n) => n + from
                                    )
                                  )
                                  v.scrollToIndex(to, { align: 'auto' })
                                  requestAnimationFrame(() =>
                                    scroll.current
                                      ?.querySelector<HTMLElement>('[data-row="' + to + '"]')
                                      ?.focus({ preventScroll: true })
                                  )
                                }
                                if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                                  e.preventDefault()
                                  const r = e.currentTarget.getBoundingClientRect()
                                  if (!chosen.includes(i)) choose([i])
                                  context({ x: r.left + 42, y: r.top + r.height / 2, i })
                                }
                              }}
                              onDoubleClick={(e) => {
                                if (isRowContent(e)) play(i, true)
                              }}
                              onClick={(e) => {
                                if (!isRowContent(e) || selectedTextIn(e)) return
                                if (e.shiftKey)
                                  choose(
                                    tracks
                                      .map((_, j) => j)
                                      .filter(
                                        (j) =>
                                          j >= Math.min(anchor.current, i) &&
                                          j <= Math.max(anchor.current, i)
                                      )
                                  )
                                else {
                                  anchor.current = i
                                  choose(
                                    e.ctrlKey
                                      ? chosen.includes(i)
                                        ? chosen.filter((j) => j !== i)
                                        : [...chosen, i]
                                      : [i]
                                  )
                                }
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault()
                                if (!chosen.includes(i)) choose([i])
                                e.currentTarget.focus({ preventScroll: true })
                                context({ x: e.clientX, y: e.clientY, i })
                              }}
                            >
                              <TrackCells
                                s={s} send={send} en={en} track={t} index={i}
                                current={on} selected={chosen.includes(i)} liked={liked.has(t.id)}
                                guided={i === highlighted}
                                play={() => play(i)} external={online && !canPlay(t)}
                                navigate={online ? (target) => {
                                  rememberRow(i)
                                  setCatalogue({ ...target, id: ++creditSequence.current })
                                  setRetrying(false)
                                  context(null)
                                } : undefined}
                                more={online ? (x, y) => {
                                  if (!chosen.includes(i)) choose([i])
                                  context({ x, y, i })
                                } : undefined}
                              />
                            </div>
                          )
                        })}
                      </div>
                      {online && !retrying && ((!filter && batch.pending) || (hasMore && num < 500)) && (
                        <LazyTail
                          key={num + ':' + batches}
                          fill={batch.short && !s.partial.length}
                          en={en}
                          batch={num + 1}
                          load={moreSongs}
                          auto={!filter && (source !== 'ALL' || !s.partial.length || tracks.length >= 8)}
                        />
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
      </section>}
      <Layer portal>
        {comments && (
          <Comments
            pageSize={s.prefs.commentPageSize}
            track={comments}
            onAuthor={(a)=>{
              setComments(undefined)
              showCredit({id:++creditSequence.current,kind:'userId',term:a.id,name:a.name,source:a.source,author:a})
            }}
            close={() => setComments(undefined)}
            en={en}
          />
        )}
      </Layer>
      <Layer portal>
        {!!editing.length && <Tags tracks={editing} send={send} close={() => edit([])} en={en} />}
      </Layer>
      {menu && tracks[menu.i] && (
        <PopupMenu
          anchor={menu}
          label={cn('歌曲操作', 'Track actions')}
          close={() => context(null)}
          cls="track-menu"
        >
          <button role="menuitem" onClick={() => play(menu.i)}>
            <Icon name="play" />
            {cn('播放', 'Play')}
          </button>
          <button role="menuitem" onClick={() => action('insert')}>
            <Icon name="playNext" />
            {cn('下一首播放', 'Play next')}
          </button>
          <button role="menuitem" onClick={()=>{send({type:'queueEdit',action:'addLast',keys:ids});context(null);clearSelection()}}>
            <Icon name="append"/>{cn('加到点播末尾','End of requests')}
          </button>
          <button role="menuitem" onClick={() => action('append')}>
            <Icon name="append" />
            {cn('追加到队尾', 'Append')}
          </button>
          <button role="menuitem" onClick={() => action('like')}>
            <Icon name={allLiked ? 'favorited' : 'favorite'} />
            {allLiked ? cn('取消收藏', 'Remove favorite') : cn('收藏', 'Favorite')}
          </button>
          <button role="menuitem" onClick={()=>choose(tracks.map((_,i)=>i))}>
            <Icon name="selectAll" />
            {cn('全选当前列表', 'Select all visible tracks')}
          </button>
          <ResourceMenu item={tracks[menu.i].t} en={en}/>
          {s.lists.length > 2 && (
            <Submenu icon="addToPlaylist" label={cn('添加到歌单', 'Add to playlist')}>
              {s.lists.slice(2).map((l) => (
                <button role="menuitem" key={l.id} data-tip={l.title} onClick={() => action('addTo', l.id)}>
                  <Icon name="playlistFolder" />
                  <span>{l.title}</span>
                </button>
              ))}
            </Submenu>
          )}
          <hr />
          {!tracks[menu.i].t.source && !tracks[menu.i].t.video && (
            <button
              role="menuitem"
              onClick={() => edit(selected.map((i) => tracks[i].t).filter((t) => !t.source && !t.video))}
            >
              <Icon name="editTags" />
              {cn('编辑文件标签', 'Edit file tags')}
            </button>
          )}
          <MvActions track={tracks[menu.i].t} en={en} send={send} />
          {!tracks[menu.i].t.video && (
            <button role="menuitem" onClick={() => open('mv:' + tracks[menu.i].t.id)}>
              <Icon name="videoSearch" />
              {cn('查找 MV', 'Find music videos')}
            </button>
          )}
          {supportsSheets(tracks[menu.i].t) && (
            <button role="menuitem" onClick={() => open('sheets:' + tracks[menu.i].t.id)}>
              <Icon name="sheetMusic" />
              {cn('查看曲谱', 'Sheet music')}
            </button>
          )}
          {tracks[menu.i].t.source ? (
            <>
              {online &&
                (['related', 'songVideosId', 'partsId'] as const).map((kind) => {
                  const track = tracks[menu.i].t
                  const term =
                    kind === 'partsId'
                      ? videoParent(track)
                      : kind === 'songVideosId'
                        ? songVideoTerm(track)
                        : relatedTerm(track)
                  const name =
                    kind === 'partsId'
                      ? cn('视频分集', 'Video parts')
                      : kind === 'songVideosId'
                        ? cn('相关视频', 'Related videos')
                        : cn('相关推荐', 'Related')
                  return term && track.source ? (
                    <button
                      role="menuitem"
                      key={kind}
                      onClick={() => {
                        rememberRow(menu.i)
                        setCatalogue({
                          kind,
                          term,
                          source: track.source!,
                          name: name + ' · ' + track.title,
                          id: ++request.current
                        })
                        setRetrying(false)
                        context(null)
                      }}
                    >
                      <Icon
                        name={
                          kind === 'partsId'
                            ? 'videoParts'
                            : kind === 'songVideosId'
                              ? 'relatedVideos'
                              : 'relatedItems'
                        }
                      />
                      <span>{name}</span>
                    </button>
                  ) : null
                })}
              {canComment(tracks[menu.i].t) && (
                <CommentMenuItem
                  target={tracks[menu.i].t}
                  label={cn(tracks[menu.i].t.video ? '视频评论' : '歌曲评论', 'Comments')}
                  onClick={() => setComments(tracks[menu.i].t)}
                />
              )}
              {tracks[menu.i].t.source && (
                <button
                  role="menuitem"
                  onClick={() => send({ type: 'sourcePage', id: tracks[menu.i].t.id })}
                >
                  <Icon name="external" />
                  {cn('打开来源网页', 'Open original page')}
                </button>
              )}
              {ids.some((id) => canRequestDownload(s.tracks[id])) && (
                <button
                  role="menuitem"
                  onClick={() =>
                    ids
                      .filter((id) => canRequestDownload(s.tracks[id]))
                      .forEach((id) => send({ type: 'download', id }))
                  }
                >
                  <Icon name={tracks[menu.i].t.video ? 'downloadVideo' : 'download'} />
                  {tracks[menu.i].t.video ? cn('下载视频', 'Download video') : cn('下载歌曲', 'Download')}
                </button>
              )}
              {ids.some(
                (id) => !s.tracks[id]?.video && lyricSources.includes(s.tracks[id]?.source || '')
              ) && (
                <button
                  role="menuitem"
                  onClick={() =>
                    ids
                      .filter(
                        (id) => !s.tracks[id]?.video && lyricSources.includes(s.tracks[id]?.source || '')
                      )
                      .forEach((id) => send({ type: 'downloadLyric', id }))
                  }
                >
                  <Icon name="lyricDownload" />
                  {cn('仅下载歌词', 'Lyrics only')}
                </button>
              )}
            </>
          ) : (
            <button role="menuitem" onClick={() => send({ type: 'reveal', id: tracks[menu.i].t.id })}>
              <Icon name="locateFile" />
              {cn('打开所在位置', 'Show in folder')}
            </button>
          )}
          {!online && (
            <button role="menuitem" onClick={() => action('remove')}>
              <Icon name="listRemove" />
              {cn('从列表移除', 'Remove')}
            </button>
          )}
          {localSelection && !tracks[menu.i].t.source && (
            <button role="menuitem" onClick={() => send({ type: 'refreshTracks', items: ids })}>
              <Icon name="reloadTags" />
              {cn('重新读取标签', 'Reload tags')}
            </button>
          )}
          {localSelection && <hr />}
          {localSelection && (
            <button
              role="menuitem"
              className="recycle"
              onClick={() => {
                send({ type: 'recycle', ids })
                context(null)
              }}
            >
              <Icon name="remove" />
              {cn('将本地文件移到回收站', 'Move local files to Recycle Bin')}
            </button>
          )}
        </PopupMenu>
      )}
    </div>
  )
}

function SidebarMotto({ en }: { en: boolean }) {
  const [text, show] = useState('')
  const [revision, reload] = useState(0)
  const [busy, wait] = useState(true)
  useEffect(() => {
    let live = true
    wait(true)
    void window.light
      .send({ type: 'motto' })
      .then((v) => {
        if (live && v) show(v)
      })
      .finally(() => {
        if (live) wait(false)
      })
    return () => {
      live = false
    }
  }, [revision])
  return (
    <section
      className="sidebar-motto"
      style={{
        padding: '14px 10px',
        color: 'var(--muted)',
        fontSize: 12,
        lineHeight: 1.6,
        overflowWrap: 'anywhere'
      }}
    >
      <div>{text || (busy ? '…' : en ? 'Quote unavailable' : '一言暂不可用')}</div>
      <div className="row">
        <Btn title={en ? 'Next quote' : '下一条格言'} disabled={busy} click={() => reload((i) => i + 1)}>
          <ReloadMotto size={15} />
        </Btn>
      </div>
    </section>
  )
}
