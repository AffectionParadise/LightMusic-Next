import { ListViewport } from '../../ui/ListViewport'
import type { LibraryControls, ListControls } from '../../ui/listControls'
import { listRows, useBrowsePosition, useListViewport } from '../../ui/useBrowsePosition'
import { favoritePages } from '../../../../core/libraryPage'
import { launchPage, listMemoryKey, viewId } from '../../../../core/browseMemory'
import { choice, recall, remember, useRecord, useText } from '../../ui/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import {rowKeys,visibleRows} from '../../../../core/localMusic'
import {useMusic} from './useMusic'
import {SmartPanel} from './SmartPanel'
import {MusicCarePanel} from './MusicCarePanel'
import {cell,labelOf} from './musicLayout'
import {MusicNavigation,MusicGrid} from './MusicBrowse'
import {LocalMatches, type Origin} from './LocalMatches'
import {MusicActions,MusicAdd,MusicChips,MusicPanels,MusicSummary} from './MusicTools'
import { blockedShortcut, editingShortcut } from '../../../../shared/keys'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { LookupSummary, ResultBack } from '../catalogue/LookupSummary'
import { RefreshCw as ActionRefreshCw } from 'lucide-react'
import { selectedTextIn } from '../../ui/textSelection'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { listDelete, listPrimary, pickRows, rowDestination } from '../../ui/listKeys'
import { HistoryPage, type HistoryMemory } from '../history/HistoryPage'
import { defaultHistory, historyDrillFilter } from '../../../../core/historyView'
import type { ReportBookmark } from '../annual/AnnualReport'
import { AnnualReport } from '../annual/AnnualReport'
import { ResourceMenu } from '../../ui/ResourceTools'
import { helpTip, settingHelp } from '../settings/settingHelp'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackShortcuts, SelectionDownloads } from '../tracks/TrackShortcuts'
import { supportsSheets } from '../../../../shared/sheets'
import { batchWindow } from '../../../../core/batches'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { appendPage } from '../../../../core/appendPage'
import { ChevronRight, Search, Disc3 } from 'lucide-react'
import { compareTracks, sorts, type ListEdit } from '../../../../core/lists'
import { useRef, useState, useEffect, useLayoutEffect, useMemo, useImperativeHandle, type ReactNode, type Ref } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { DownloadStatus } from './DownloadTools'
import { DownloadList, DownloadActions } from './DownloadList'
import { SlidingMark } from '../../ui/SlidingMark'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { useArtworkMotion } from '../../lib/entityMotion'
import { type MenuAnchor, Choice, Layer, MenuButton, PopupMenu, Submenu } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { ListPlayback } from './ListPlayback'
import { TrackCells, TrackHeading, trackHeight, visiblePlays } from '../tracks/TrackRow'
import type { VisitCredit } from '../../../../shared/trackCredits'
import { userInput } from '../../../../shared/user'
import { programInput, programLink, radioInput } from '../../../../shared/radio'
import { artistInput } from '../../../../shared/artist'
import { albumInput } from '../../../../shared/album'
import { playlistInput } from '../../../../shared/playlist'
import { active, entityKey, type Track } from '../../../../shared/model'
import { LinkedPlaylistActions } from './PlaylistLinks'
import { Icon } from '../../ui/Controls'
import { AccountNavigation, AccountSidebar, useAccountNavigation } from '../accounts/AccountNavigation'
import { useCompactLibrary, useNarrowAccount } from '../accounts/accountViewport'
import { AccountPage } from '../accounts/AccountPage'
import { Tags } from '../catalogue/Tags'
import { anotherPage, repeatedSites, type SearchPage } from '../../../../shared/lookup'
import { SearchPanel, sourceMode, searchSources, type CatalogueRequest } from '../catalogue/SearchPanel'
import { canAttemptPlayback as canPlay, channels } from '../../../../shared/sources'
import { Comments } from '../comments/Comments'
import { relatedTerm, songVideoTerm, videoParent } from '../../../../shared/related'
import { Discover } from '../catalogue/Discover'
import '../catalogue/discover.css'
import { api } from '../../audio/audio'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../App'
import { QueueBoard,type QueueContext } from '../player/Queue'
import { StartCard, TrackHint } from './QuickStart'
import { guidedStart, type Guide } from './useQuickStart'
import { candidate } from '../../../../core/quickStart'
import {FavoriteTabs,FavoriteTools,FavoriteResults,FavoriteEmpty,FavoritePinChoice,useFavorites} from './Favorites'
import { buildFavorites, favoritePlayable, orderFavorites, trackKey } from '../../../../core/favorites'
export type LibraryRequest = { page: string; queueContext?:QueueContext; favoriteKey?:string; guide?: boolean; query?: string; kind?: string; source?: string }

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
  creditRequest,
  accountNotice
}: Shared & {
  playingPage: () => void
  guide: Guide
  playerHint?: React.ReactNode
  controls?: Ref<LibraryControls | undefined>
  accountNotice: (message: string, failed: boolean) => void
  pageRequest?: LibraryRequest
  creditRequest?: Omit<CatalogueRequest, 'id'>
}) {
  const sidebarMenu = useItemMenu()
  const headingMenu = useItemMenu()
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
    [creditView, showCredit] = useState<CatalogueRequest & { accountVisit?:number }>(),
    [catalogSource, pickCatalog] = useState(() => {
      const sites = searchSources(kind)
      const selected = (s.prefs.rememberSources && s.sourceMemory[kind]) || initialSource
      return sites.includes(selected) ? selected : sites[0] ?? 'ALL'
    }),
    [comments, setComments] = useState<Track>()
  const memory = useRef<HistoryMemory>({ filter: defaultHistory(), top: 0 })
  const reportPage = useRef<ReportBookmark>({})
  const beforeReport = useRef<HistoryMemory | undefined>(undefined)
  const [reportFromHistory, setReportFromHistory] = useState(false)
  const [page, go] = useState(start?.page==='find-user'?'search':start?.page||'local'),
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
    [pickedKeys, pickKeys] = useState<string[]>([]),
    [menu, context] = useState<{ i: number; anchor: MenuAnchor } | null>(null)
  const personal = useAccountNavigation(() => {
    showCredit(undefined)
    context(null)
  })
  const account = personal.current
  const creditPage = creditView?.accountVisit && (!account || creditView.accountVisit !== personal.route?.visitId)
    ? undefined : creditView
  useLayoutEffect(() => {
    if (creditView?.accountVisit && !creditPage) showCredit(undefined)
  }, [creditPage, creditView])
  const narrowAccount = useNarrowAccount()
  const compact = useCompactLibrary()
  const sidebarLabels = s.prefs.showTabText && !compact && !(account && narrowAccount)
  const covered = !!creditPage || !!account
  const [initialFavorite] = useState(() => start.page === 'liked' || s.navigation
    ? start.page === 'liked' ? start.favorite : choice('tab', 'favorites.tab', favoritePages, s.navigation!.favorite)
    : favoritePages.find((id) => id === recall('tab', 'favorites.tab')))
  const fav=useFavorites(s,page==='liked',initialFavorite,filter,find,()=>{pickKeys([]);context(null)})
  const favoriteTab=fav.tab
  useRecord('tab', 'favorites.tab', favoriteTab, page === 'liked' && !filter)
  useRecord('text', listMemoryKey(page), filter, page === 'liked' || s.lists.some((l) => l.id === page))
  const discovering = page === 'discover' || page.startsWith('discover:')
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
  const sidebar = useRef<HTMLElement>(null)
  const { scroll, bind: bindList, bottom } = useListViewport()
  const newSearch = useRef(false),
    returnTo = useRef<{ y: number; index: number; id: string; credit: number; compact: boolean } | null>(null),
    input = useRef<HTMLInputElement>(null),
    request = useRef(0),
    anchor = useRef(0)
  const cn = (a: string, b: string) => (en ? b : a)
  const nav: [string, string, ReactNode][] = [
    ['local', cn('本地音乐', 'Local music'), <Icon name="local" />],
    ['liked', cn('我的收藏', 'Favorites'), <Icon name="likedLibrary" />],
    ['history', cn('播放历史', 'History'), <Icon name="history" />],
    ['queue', cn('播放队列', 'Play queue'), <Icon name="queue" />],
    ['downloads', cn('下载管理', 'Downloads'), <Icon name="downloads" />]
  ]
  const tabs = s.prefs
  if (tabs.annualTabEnabled) nav.push(['annual', cn('听歌报告', 'Listening report'), <Icon name="annual" />])
  nav.push(['search', cn('搜索', 'Search'), <Icon name="search" />])
  if (tabs.recommendTabEnabled) nav.push(['discover', cn('推荐', 'Discover'), <Icon name="hall" />])
  if (tabs.rankTabEnabled) nav.push(['discover:rank', cn('榜单', 'Charts'), <Icon name="charts" />])
  if (tabs.playlistTabEnabled) nav.push(['discover:hot', cn('歌单', 'Playlists'), <Icon name="playlists" />])
  if (tabs.albumTabEnabled) nav.push(['discover:newAlbum', cn('专辑', 'Albums'), <Icon name="albums" />])
  if (tabs.artistTabEnabled) nav.push(['discover:singers', cn('歌手', 'Artists'), <Icon name="artists" />])
  if (tabs.radioTabEnabled) nav.push(['discover:hotRadio', cn('电台', 'Radio'), <Icon name="radios" />])
  if (tabs.mvTabEnabled) nav.push(['discover:mvTop', 'MV', <Icon name="mvTop" />])
  if (tabs.userTabEnabled) nav.push(['find-user', cn('用户', 'Users'), <Icon name="users" />])
  const list = s.lists.find((x) => x.id === page),
    title = nav.find((x) => x[0] === page)?.[1] || list?.title
  const [laterView, setLaterView] = useState('')
  const sources = useMemo(() => {
    const counts = new Map<string, number>()
    if (list?.id === 'scratchpad') for (const id of list.ids) {
      const key = s.tracks[id]?.source || 'local'
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }, [list, s.tracks])
  const laterSource = sources.has(laterView) ? laterView : ''
  const sourceName = (key: string) => !key ? cn('全部来源', 'All sources') :
    key === 'local' ? cn('本地音乐', 'Local music') :
      Object.hasOwn(channels, key) ? channels[key as keyof typeof channels] : key
  const listHeading = laterSource ? title + ' · ' + sourceName(laterSource) : title
  function jotHint(id: string) {
    const note = list?.id === 'scratchpad' ? list.jotted?.[id] : undefined
    if (!note || !Number.isFinite(note.at)) return
    return [cn('加入时间', 'Added'), new Date(note.at).toLocaleString(en ? 'en' : 'zh-CN'),
      typeof note.origin === 'string' && note.origin].filter(Boolean).join(' · ')
  }
  const queueApi=useRef<ListControls>(null)
  const queue = page === 'queue',
    online = page === 'search',
    catalogSearch = online && kind !== 'music',
    showingDetail = online && !!catalogue,
    download = page === 'downloads',
    p = s.prefs
  const liked = useMemo(() => new Set(s.lists.find((l) => l.id === 'liked')?.ids), [s.lists])
  const saved = fav.on && (fav.mixed || favoriteTab !== 'song')
  const available=(t:Track)=>fav.on?favoritePlayable(t):canPlay(t)&&(page!=='local'||!t.missing)
  function navigate(id: string) {
    if (id === 'find-user') {
      change('search')
      changeKind('user')
      requestAnimationFrame(() => input.current?.focus())
    } else {
      // The user search category survives visits to other pages. Keep the two
      // sidebar destinations distinct even after navigating away and back.
      if (id === 'search' && kind === 'user' && s.prefs.userTabEnabled) changeKind('music')
      change(id)
    }
  }
  function playlistFiles(id: string, count: number) {
    return <>
      <LinkedPlaylistActions list={s.lists.find(l=>l.id===id)} s={s} en={en} send={send} />
      <Choice icon="playlistFileImport" click={() => send({ type: 'playlistFile', action: 'import' })}>
        {cn('导入歌单文件', 'Import playlist file')}
      </Choice>
      <Choice icon="playlistFileExport" disabled={!count}
        click={() => send({ type: 'playlistFile', action: 'export', list: id })}>
        {cn('导出完整歌单', 'Export entire playlist')}
      </Choice>
    </>
  }
  function playlistActions(nested = false) {
    return (
      <>
        {!!sources.size && (
          <Submenu icon="listFilter" label={cn('按来源查看', 'View by source')}>
            {([['', list!.ids.length], ...sources] as [string, number][]).map(([key, count]) =>
              <Choice key={key} icon="listFilter" active={laterSource === key} click={() => {
                setLaterView(key)
                pickKeys([])
                context(null)
                anchor.current = 0
                scroll.current?.scrollTo(0, 0)
              }}>
                {sourceName(key)} · {count}
              </Choice>
            )}
          </Submenu>
        )}
        {!nested && list && (
          <DownloadAll en={en} send={send} name={title || list.title}
            getIds={() => laterSource ? tracks.map(({ t }) => t.id) : list.ids}
            enabled={() => laterSource ? tracks.some(({ t }) => !!t.source) : list.ids.some(id => !!s.tracks[id]?.source)} />
        )}
        {!nested && list && playlistFiles(list.id, list.ids.length)}
        <Choice icon="saveOrder" disabled={scoped || !p.sort} click={() => editList('sort')}>
          {cn('保存当前排序', 'Save current order')}
        </Choice>
        <Choice icon="reverse" disabled={scoped || !!laterSource} click={() => editList('reverse')}>
          {cn('倒序', 'Reverse')}
        </Choice>
        <hr />
        <Choice icon="deduplicate" disabled={scoped || !!laterSource} click={() => editList('dedupe')}>
          {cn('移除重复项', 'Remove duplicates')}
        </Choice>
        <Choice
          icon="reloadTags"
          disabled={!tracks.some(({ t }) => !t.source)}
          click={() => send({ type: 'refreshTracks', items: tracks.map(({ t }) => t.id) })}
        >
          {cn('重新读取标签', 'Reload tags')}
        </Choice>
        <Choice
          icon="missingFile"
          disabled={!hasMissing}
          click={() => choose(tracks.flatMap(({ t }, i) => (t.missing ? [i] : [])))}
        >
          {cn('选中失效文件', 'Select missing files')}
        </Choice>
        <hr />
        <Choice icon="playlistEmpty" danger disabled={scoped || !!laterSource} click={() => editList('clear')}>
          {cn('清空歌单', 'Clear playlist')}
        </Choice>
      </>
    )
  }
  function navigationMenu(id: string, name: string, playlist = false) {
    return sidebarMenu.render(id, name, () => {
      const group = s.lists.find((l) => l.id === id)
      const playable = (key: string) => {
        const t = s.tracks[key]
        return t && !t.missing && (id === 'liked' ? !t.video && favoritePlayable(t) : canPlay(t))
      }
      function getIds() {
        if (id === 'liked') {
          const songs = (fav.on ? fav.all : buildFavorites(s)).filter((r) => r.kind === 'song')
          return orderFavorites(songs, s.favoriteViews?.song ?? 'manual')
            .flatMap((r) => r.track && playable(r.track.id) ? [r.track.id] : [])
        }
        const ids = group?.ids.filter(playable) ?? []
        const saved = id !== page && p.rememberSort
          ? recall('sort', listMemoryKey(id)) ?? defaultOrder.current
          : undefined
        const field = saved === undefined ? p.sort : saved.split('/')[0]
        const sort = sorts.find(([key]) => key === field)?.[0]
        if (!sort) return ids
        const compare = compareTracks(sort, saved === undefined ? p.desc : saved.endsWith('/desc'))
        return ids.sort((a, b) => compare(s.tracks[a], s.tracks[b]))
      }
      return (
        <>
          <Choice icon="open" click={() => navigate(id)}>{cn('打开', 'Open')}</Choice>
          {group && (
            <ListPlayback
              list={id} origin={name} send={send} en={en}
              available={group.ids.some(playable)} getIds={getIds}
            />
          )}
          {group && (
            <DownloadAll en={en} send={send} name={name} getIds={() => group.ids}
              enabled={() => group.ids.some(key => !!s.tracks[key]?.source)} />
          )}
          {id === 'liked' && (
            <>
              <Choice icon="recentLikes" click={() => { change(id); fav.show('recent') }}>
                {cn('最近收藏', 'Recently saved')}
              </Choice>
              <Choice icon="pinnedItems" click={() => { change(id); fav.show('pins') }}>
                {cn('查看置顶', 'View pinned')}
              </Choice>
            </>
          )}
          {group && playlistFiles(id, group.ids.length)}
          {(id === 'local' || playlist) && (
            <>
              <hr />
              <Choice icon="file" click={() => send({ type: 'files', list: id })}>
                {cn('添加文件', 'Add files')}
              </Choice>
              <Choice icon="addFolder" click={() => send({ type: 'folder', list: id })}>
                {cn('添加文件夹', 'Add folder')}
              </Choice>
            </>
          )}
          {id === page && canEditList && (
            <Submenu icon="playlistActions" label={cn('歌单操作', 'Playlist actions')}>
              {playlistActions(true)}
            </Submenu>
          )}
          {playlist ? (
            <Choice icon="managePlaylist" click={() => open('rename:' + id)}>
              {cn('管理歌单', 'Edit playlist')}
            </Choice>
          ) : (
            <>
              <hr />
              {id === 'local' && (
                <Choice icon="librarySettings" click={() => open('settings:local')}>
                  {cn('本地曲库设置', 'Local library settings')}
                </Choice>
              )}
              <Choice icon="appearanceSettings" click={() => open('settings:query:' + cn('侧栏', 'Sidebar'))}>
                {cn('侧栏与快捷入口', 'Sidebar & shortcuts')}
              </Choice>
            </>
          )}
        </>
      )
    })
  }
  const [origin,setOrigin] = useState<Origin>()
  const [returned,setReturned] = useState<Origin>()
  function change(id: string, linked = false) {
    setOrigin(undefined)
    setReturned(undefined)
    // Re-selecting the active library is not a request to clear its filter or selection.
    personal.close()
    if (id === 'local' && page === id && !linked && !catalogue && !creditPage) return
    if (id !== page) {
      setReportFromHistory(page === 'history' && id === 'annual' && (!linked || !!beforeReport.current))
      if (id === 'annual' && !linked) {
        reportPage.current = {}
        beforeReport.current = page === 'history' ? memory.current : undefined
      }
    }
    showCredit(undefined)
    if (id==='liked')fav.entry()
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
    if (pageRequest.page === 'account') {
      lastRequest.current = pageRequest
      const target = personal.navigation.accounts.find(a => a.source === pageRequest.source && String(a.revision) === pageRequest.query)
      if (target) {
        const preview = pageRequest.kind === 'sync' && target.sync
        personal.navigation.visit(target, preview ? 1 : 0, preview ? 'likes' : undefined, preview)
      } else accountNotice(cn('账号已变化，请重新选择', 'Account changed. Select it again.'), true)
      return
    }
    personal.close()
    lastRequest.current = pageRequest
    const destination = pageRequest.page
    if (!pageRequest.guide || destination !== page) change(destination)
    if (destination==='liked'&&(pageRequest.guide||pageRequest.favoriteKey)) {
      find('')
      const id=pageRequest.guide&&(guide.task.target||active(s)?.id)
      fav.entry(pageRequest.favoriteKey||(id?trackKey(id):undefined),pageRequest.guide)
      return
    }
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
  const visitCredit: VisitCredit = target => showCredit({ ...target, id: ++creditSequence.current })
  useLayoutEffect(() => {
    if (creditRequest) showCredit({ ...creditRequest, id: ++creditSequence.current, fromPlayer: true })
  }, [creditRequest])
  const [batches, setBatches] = useState(1)
  const batch = batchWindow(p.pageSize, batches, results.length)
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
  const local = page==='local'
  const music = useMusic(s,local,filter,liked)
  const content = useRef<HTMLElement>(null)
  const inResult = origin && (origin.kind === 'playlist' ? page === origin.key
    : local && music.view === 'albums' && music.current?.key === origin.key)
  function openMatch(hit: Origin) {
    if (hit.kind === 'playlist') change(hit.key)
    else {
      music.switchView('albums')
      music.pick(hit.key)
    }
    setReturned(undefined)
    setOrigin(hit)
    find('')
    choose([])
    context(null)
    scroll.current?.scrollTo(0,0)
  }
  function returnToMatches() {
    if (!inResult || !origin) return
    if (!local) change('local')
    music.switchView('songs')
    music.pick(undefined)
    setOrigin(undefined)
    setReturned(origin)
    find(origin.query)
    choose([])
    context(null)
  }
  useLayoutEffect(()=>{
    if (!inResult) {
      if(origin)setOrigin(undefined)
      return
    }
    content.current?.querySelector<HTMLButtonElement>('.music-release .btn,.heading > .result-back')?.focus()
  },[origin,inResult])
  useLayoutEffect(()=>{
    if (!returned) return
    const target = content.current?.querySelector<HTMLButtonElement>('[data-local-match="'+returned.kind+'"]')
    ;(target ?? input.current)?.focus()
    setReturned(undefined)
  },[returned])
  // Routes share the outer section. Only the inner lists restore saved rows.
  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0)
  }, [page])
  const motion = useMotion(p)
  const covers = useArtworkMotion(motion.collections)
  useLayoutEffect(() => covers.cancel, [covers, page, music.view])
  // History and the listening report have their own staged entrance.
  const skipPageFade =
    motion.overlays ||
    (creditPage || discovering ? motion.collections : motion.lists || page === 'history' || page === 'annual')
  usePaneMotion(content, creditPage?.id ?? account?.source ?? selectedPage, skipPageFade)
  const scoped = !!filter || (local && music.narrowed) || (fav.on && fav.narrowed)
  const playlistRows = useMemo(() => {
    if (local || fav.on) return []
    const values = online ? results : (list?.ids ?? []).map(id => s.tracks[id])
      .filter(t => t && (page !== 'liked' || !t.video))
    const rows = values.map((t, i) => ({t, i}))
    return laterSource ? rows.filter(({ t }) => (t.source || 'local') === laterSource) : rows
  }, [local, fav.on, online, results, list, s.tracks, page, laterSource])
  const manual=useMemo(()=>fav.on?fav.sort==='manual'&&!fav.rows.some(r=>r.pinned):!p.sort,[fav.on,fav.rows,fav.sort,p.sort])
  const tracks = useMemo(() => {
    if(fav.on)return saved?[]:fav.rows.map(row=>({t:row.track!,i:row.position}))
    if(local){
      if(music.browsing)return []
      const result=music.filtered
      if(!p.sort||music.rule||music.view!=='songs')return result
      const compare=compareTracks(p.sort,p.desc)
      return result.slice().sort((a,b)=>compare(a.t,b.t))
    }
    const query = filter.toLocaleLowerCase()
    const filtered = query
      ? playlistRows.filter(({ t }) => [t.title, t.artist, t.album].join(' ').toLocaleLowerCase().includes(query))
      : list && p.sort ? playlistRows.slice() : playlistRows
    if (list && p.sort) {
      const compare = compareTracks(p.sort, p.desc)
      filtered.sort((a, b) => compare(a.t, b.t))
    }
    return online && !filter ? filtered.slice(0, batch.limit) : filtered
  }, [
    playlistRows,
    batch.limit,
    fav.on,fav.rows,saved,
    local,
    music.filtered,
    music.browsing,
    music.view,
    music.rule,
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
  const keys = useMemo(()=>rowKeys(tracks,undefined),[tracks])
  const chosen = useMemo(()=>visibleRows(keys,pickedKeys),[keys,pickedKeys])
  const picked = useMemo(()=>new Set(chosen),[chosen])
  function choose(indices:number[]){
    pickKeys(indices.flatMap(i=>keys[i]?[keys[i]]:[]))
  }
  function openTrackMenu(i: number, at: NonNullable<typeof menu>['anchor']) {
    if (!picked.has(i)) {
      anchor.current = i
      choose([i])
    }
    context({ i, anchor: at })
  }
  const beforeRows=useRef(keys)
  useLayoutEffect(()=>{
    const old=beforeRows.current
    if(old===keys)return
    beforeRows.current=keys
    if(menu && old[menu.i]!==keys[menu.i])context(null)
    if(pickedKeys.length && old[anchor.current]!==keys[anchor.current])anchor.current=Math.max(0,keys.indexOf(old[anchor.current]))
    if(chosen.length!==pickedKeys.length)pickKeys(chosen.map(i=>keys[i]))
  },[keys,menu,chosen,pickedKeys])
  // Queue changes also update history and clone preferences. Neither should
  // rescan the background library for every handoff or drawer interaction.
  const showPlays = useMemo(
    () => tracks.some(({ t }) => visiblePlays(t, p) != null),
    [tracks, p.showSongPlays]
  )
  // Sorting, missing-file selection and edits belong to the current filtered view only.
  const canEditList = list && !fav.on && !music.browsing && !!(tracks.length || scoped) &&
    (!local || (!music.rule && music.view === 'songs'))
  const hasMissing = useMemo(() => tracks.some(({ t }) => t.missing), [tracks])
  const {a,b,density,width}=music.layout
  const height=local&&density!=='auto'?(density==='roomy'?76:trackHeight(density==='tight')):trackHeight(p.compact)
  const v = useVirtualizer({
    count: tracks.length,
    scrollPaddingEnd: bottom,
    getScrollElement: () => scroll.current,
    estimateSize: () => height,
    overscan: 8
  })
  // Repeated keydowns can arrive before the next paint. Move focus now for
  // mounted neighbours and keep just the latest jump across a virtual gap.
  const listScope = local ? 'local.' + music.view + '.' + viewId(music.current?.key ?? '') :
    fav.on ? 'favorites.' + favoriteTab : listMemoryKey(page)
  useBrowsePosition(scroll, (list && !saved && !online && !music.browsing && keys.length && !music.searching)
    ? listScope + '.' + viewId(filter) : '', listRows(keys.length, (i) => keys[i], height))
  const pendingRow = useRef<{ from: HTMLElement; index: number; key: string } | null>(null)
  function focusPendingRow() {
    const target = pendingRow.current
    if (!target) return
    const list = scroll.current
    // Unmounting the source moves focus to body. Any other focus change
    // belongs to the user and must cancel this jump.
    const unmounted = !target.from.isConnected && document.activeElement === document.body
    if (!list || keys[target.index] !== target.key || (!unmounted && document.activeElement !== target.from)) {
      pendingRow.current = null
      return
    }
    const row = list.querySelector<HTMLElement>('[data-row="' + target.index + '"]')
    if (row) {
      pendingRow.current = null
      row.focus({ preventScroll: true })
      list.scrollIntoView({ block: 'nearest' })
    }
  }
  useLayoutEffect(focusPendingRow)
  useEffect(() => {
    v.measure()
  }, [height, v])
  // The virtualizer keeps the previous offset while the result list is unmounted.
  // Reset only after the first batch has mounted, never when appending.
  useLayoutEffect(() => {
    if (!newSearch.current || !scroll.current || !online || catalogue || !results.length) return
    newSearch.current = false
    v.scrollToOffset(0)
  }, [results, online, catalogue, v])
  const task = guide.task
  const [guideRow, setGuideRow] = useState<HTMLDivElement | null>(null)
  // Return to a stable item even after sorting or removing the item opened in detail.
  const favoriteFocus=useRef<{key:string;index:number}|undefined>(undefined)
  const wasDetail=useRef(false)
  useLayoutEffect(()=>{
    if(!fav.on){favoriteFocus.current=undefined;return}
    if(creditPage){wasDetail.current=true;return}
    const last=favoriteFocus.current
    const lost=last&&!fav.rows.some(r=>r.key===last.key)
    const returning=wasDetail.current
    wasDetail.current=false
    if(!fav.target&&!returning&&(!lost||document.activeElement!==document.body))return
    const key=fav.target||last?.key
    let pos=fav.rows.findIndex(r=>r.key===key)
    if(pos<0)pos=Math.min(last?.index??0,fav.rows.length-1)
    if(!saved&&pos>=0)v.scrollToIndex(pos,{align:'auto'})
    if(saved&&pos>=fav.visible.length&&!fav.mixed){fav.more();return}
    let frame=0
    const focus=(tries:number)=>{
      const dest=fav.rows[pos]?.key
      const node=dest?document.querySelector<HTMLElement>('.favorites-page [data-favorite-key="'+CSS.escape(dest)+'"]'):null
      if(!node&&tries&&dest){frame=requestAnimationFrame(()=>focus(tries-1));return}
      const target=node?.matches('[data-row]')?node:node?.querySelector<HTMLElement>('button')
      const focusable=target||document.querySelector<HTMLElement>('.favorite-tabs [aria-current]')||input.current
      focusable?.focus({preventScroll:true})
      focusable?.scrollIntoView({block:'nearest',behavior:'instant'})
      if (returning && fav.mixed) covers.arrive(node)
      if(!node)favoriteFocus.current=undefined
      fav.point('')
    }
    if (returning && fav.mixed) focus(4)
    else frame=requestAnimationFrame(()=>focus(4))
    return ()=>cancelAnimationFrame(frame)
  },[fav.on,fav.rows,fav.target,fav.visible.length,creditPage,saved,v,covers,fav.mixed])
  const guidePage = covered || catalogue || catalogSearch || saved || download || discovering || page === 'annual' || page === 'history' ? '' : page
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
    if (node && document.activeElement?.closest('.track-toolbar, .lookup-tools')) {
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
    const y = saved.y + (index - saved.index) * height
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
      target?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [online, catalogue])
  useEffect(() => {
    // A hidden navigation item can still be opened from playback history.
    if (!title && page !== 'annual') change('local')
  }, [title, page])
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return
      const primary = listPrimary(e)
      const focusSearch = primary && e.key.toLowerCase() === 'f'
      // Scrolling can collapse the heading while its own query still has focus.
      const inQuery = focusSearch && e.target === input.current
      const back = inResult && !menu && !chosen.length && !e.defaultPrevented && !e.isComposing &&
        (e.altKey && e.key === 'ArrowLeft' || e.key === 'Escape' && !filter)
      if (!back && e.key !== 'Escape' && (blockedShortcut(e) || (!inQuery && editingShortcut(e)))) return
      if (
        queue ||
        covered ||
        page === 'annual' || page === 'history' ||
        discovering ||
        document.querySelector('.popup-layer:not([inert]) > .backdrop,.popup-menu,dialog:modal') ||
        document.querySelector('.library-wrap[hidden]')
      )
        return
      if (back && !showingDetail) {
        e.preventDefault()
        returnToMatches()
        return
      }
      if (focusSearch && !showingDetail && input.current) {
        e.preventDefault()
        if (online) condense(false)
        input.current.focus()
        input.current.select()
        // Focusing an already active field won't scroll it back from the results.
        const field = online ? input.current.form : input.current.closest('.filter')
        field?.scrollIntoView({ block: 'nearest' })
        return
      }
      if (download || catalogSearch || music.browsing) return
      if(fav.on&&e.key==='Escape'&&!menu&&!chosen.length&&!document.querySelector('.favorites-page .entity-detail')){
        if(fav.term||fav.mode!=='normal'){e.preventDefault();fav.search('');input.current?.focus()}
        return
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
      if (primary && e.key.toLowerCase() === 'i') {
        e.preventDefault()
        if (!e.repeat) choose(tracks.map((_, i) => i).filter((i) => !picked.has(i)))
      }
      if (primary && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        choose(tracks.map((_, i) => i))
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [tracks, chosen, menu, page, saved, showingDetail, covered, online, catalogSearch, report, message,fav.mode,fav.term,music.browsing,inResult,origin,filter])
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
  function play(i: number, doubleClick = false, bulk = false) {
    const row = tracks[i]?.t
    if(fav.on&&row&&!favoritePlayable(row)){
      if(row.missing)send({type:'checkFiles',list:'liked'})
      else if(row.source)send({type:'sourcePage',id:row.id})
      return
    }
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
      const valid = (item: (typeof tracks)[number]) => available(item.t) || (local&&item.t===row&&!!row.missing&&canPlay(row))
      let scope = tracks
      let position = i
      if (!bulk && !p.filteredQueue && scoped && row) {
        const original = local ? music.originalRows() : fav.on
          ? fav.originalSongs().map(item=>({t:item.track!,i:item.position}))
          : playlistRows
        const compare = p.sort && !fav.on && (local ? !music.rule && music.view === 'songs' : !!list)
          ? compareTracks(p.sort, p.desc) : undefined
        const ordered = compare ? original.slice().sort((a, b) => compare(a.t, b.t)) : original
        const index = ordered.findIndex(item=>item.i===tracks[i].i && item.t.id===row.id)
        if (index>=0) {
          scope = ordered
          position = index
        }
      }
      send({
        type: 'play',
        list: list?.id,
        origin: (local ? music.rule?.name || music.current?.name || title : title)?.slice(0,180),
        doubleClick,
        ids: scope.filter(valid).map((x) => x.t.id),
        index: scope.slice(0, position).filter(valid).length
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
        hfMaintenance: cn('HiFiTi 正在维护，请稍后重试', 'HiFiTi is under maintenance. Try again later.'),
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
  const selected = useMemo(()=>chosen.filter((i) => tracks[i]),[chosen,tracks]),
    ids = useMemo(()=>selected.map((i) => tracks[i].t.id),[selected,tracks]),
    allLiked = ids.length > 0 && ids.every((id) => liked.has(id))
  const editList = (action: ListEdit['action'], positions?: number[], target?: number) => {
    if (!list) return
    send({ type: 'listEdit', id: list.id, action, snapshot: list.ids, positions, target,
      source: laterSource && (action === 'move' || action === 'sort') ? laterSource : undefined })
    choose([])
    context(null)
  }
  const action = (type: 'append' | 'insert' | 'like' | 'remove' | 'addTo', target = page) => {
    if(fav.on&&(type==='insert'||type==='append')){
      const ready=ids.filter(id=>favoritePlayable(s.tracks[id]))
      if(ready.length)send({type,ids:ready})
      context(null)
      return
    }
    if(fav.on&&(type==='like'||type==='remove'||type==='addTo')){
      if(type==='addTo')send({type:'favoriteCopy',target,items:ids})
      else send({type:'like',ids,value:false})
      context(null)
      return
    }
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
  useImperativeHandle(controls, (): LibraryControls | undefined => {
    if (account) return
    if(queue&&!creditPage)return queueApi.current??undefined
    if (music.browsing || creditPage || catalogue || catalogSearch || saved || download || discovering || page === 'annual' || page === 'history') return
    return {
      count: tracks.length,
      selected: ids.length,
      filter(text) {
        if(fav.on)return fav.search(text)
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
        const playable = ids.filter(id => available(s.tracks[id]))
        if (playable.length) send({ type: 'play', ids: playable })
      },
      append: () => action('append'),
      insert: () => action('insert'),
      like: () => action('like'),
      jot: () => send({ type: 'jot', ids, origin: title?.slice(0, 180) }),
      playlist: list?.title,
      filtered: scoped,
      saveSort: () => fav.on ? (!scoped && send({type:'favoriteOrder',items:tracks.map(r=>r.t.id),snapshot:list!.ids})) : editList('sort'),
      remove: () => action('remove'),
      visible: (type) => {
        const playable = tracks.filter(({ t }) => available(t)).map(({ t }) => t.id)
        if (playable.length) send({ type, ids: playable })
      }
    }
  })
  const songList = !!list && !saved
  const localSelection = songList && !fav.on && selected.some((i) => !tracks[i].t.source)
  const current = active(s)
  const favProps={s,en,send,view:fav}
  const visitFavorite=(destination:string,mode?:string,term?:string)=>{
    if(destination==='search'&&mode==='rank'&&!term){change('discover:rank');return}
    change(destination)
    if(destination!=='search')return
    const key=mode||'music'
    changeKind(key)
    if(term){query(term);void search(term,1,source,key)}
    requestAnimationFrame(()=>input.current?.focus())
  }
  const musicProps = {s,en,open,set,send,music,search:find,query:filter,reset:()=>{choose([]);context(null);scroll.current?.scrollTo(0,0)}}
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
  const playSelection = cn('播放所选', 'Play') + ' · ' + ids.length
  const cancelSelection = cn('取消选择', 'Cancel')
  const selectionTools = ids.length ? (
    <>
      <button
        className="pill primary"
        data-count={online ? ids.length : undefined}
        aria-label={online ? playSelection : undefined}
        data-tip={online ? playSelection : undefined}
        disabled={!ids.some((id) => available(s.tracks[id]))}
        onClick={() =>
          send({
            type: 'play',
            ids: ids.filter((id) => available(s.tracks[id])),
            list: local ? 'local' : undefined,
            origin: local ? (music.rule?.name || music.current?.name || title)?.slice(0, 180) : undefined
          })
        }
      >
        <Icon name="playSelection" />
        <span>{playSelection}</span>
      </button>
      <Btn
        title={
          s.prefs.queuePlacement === 'insert' ? cn('下一首播放', 'Play next') : cn('追加到队尾', 'Append')
        }
        click={() => action(s.prefs.queuePlacement === 'insert' ? 'insert' : 'append')}
      >
        <Icon name={s.prefs.queuePlacement === 'insert' ? 'playNext' : 'append'} />
      </Btn>
      {local && (
        <Btn title={cn('音乐资料与维护', 'Details and library care')} click={() => music.show('details')}>
          <Icon name="musicDetails" />
        </Btn>
      )}
      <Btn
        pressed={allLiked}
        title={allLiked ? cn('取消收藏', 'Remove favorite') : cn('收藏', 'Favorite')}
        click={() => action('like')}
      >
        <Icon
          name={
            ids.length > 1
              ? allLiked
                ? 'selectionUnlike'
                : 'selectionLike'
              : allLiked
                ? 'favorited'
                : 'favorite'
          }
        />
      </Btn>
      {!online && (
        <Btn title={cn('移除', 'Remove')} click={() => action('remove')}>
          <Icon name="listRemove" />
        </Btn>
      )}
      <Btn
        title={cn('反选当前列表', 'Invert selection')}
        click={() => {
          const picked = new Set(selected)
          choose(tracks.map((_, i) => i).filter((i) => !picked.has(i)))
        }}
      >
        <Icon name="invertSelection" />
      </Btn>
      <button
        className="pill"
        onClick={clearSelection}
        aria-label={online ? cancelSelection : undefined}
        data-tip={online ? cancelSelection : undefined}
      >
        <Icon name="clearSelection" />
        <span>{cancelSelection}</span>
      </button>
    </>
  ) : null

  return (
    <AccountNavigation.Provider value={personal.navigation}>
    <div className="library" data-import-list={!account && songList ? page : undefined}>
      <aside ref={sidebar} className={'sliding' + (sidebarLabels ? '' : ' icons-only')}>
        <SlidingMark />
        <div className="caption">{cn('我的音乐', 'LIBRARY')}</div>
        {nav.map(([id, name, icon]) => (
          <div key={id}>
            {id === 'search' && <AccountSidebar en={en} labels={sidebarLabels} login={() => open('sourceLogin')} />}
            {id === 'search' && <div className="caption">{cn('在线音乐', 'ONLINE')}</div>}
            <button
              aria-current={!account && id === selectedPage ? 'page' : undefined}
              aria-label={name}
              data-tip={!sidebarLabels ? name : undefined}
              className={'nav ' + (!account && id === selectedPage ? 'selected' : '')}
              {...sidebarMenu.bind(id)}
              onClick={() => navigate(id)}
            >
              {navigationMenu(id, name)}
              {icon}
              {sidebarLabels && name}
              {id==='downloads'&&<DownloadStatus jobs={s.jobs} en={en} small={!sidebarLabels}/>}
              {sidebarLabels && id === 'liked' && liked.size + s.favorites.length > 0 && (
                <small>{liked.size + s.favorites.length}</small>
              )}
            </button>
          </div>
        ))}
        <div className="caption row">
          {sidebarLabels && cn('我的歌单', 'PLAYLISTS')}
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
              className={'nav playlist-nav' + (!account && l.id === page ? ' selected' : '')}
              key={l.id}
              aria-label={l.title}
              aria-description={description}
              data-tip={l.title + ' · ' + description}
              aria-current={!account && l.id === page ? 'page' : undefined}
              {...sidebarMenu.bind(l.id)}
              onClick={() => change(l.id)}
            >
              {navigationMenu(l.id, l.title, true)}
              {sidebarLabels ? (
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
        {p.showMotto&&sidebarLabels&&<SidebarMotto en={en}/>}
      </aside>
      {creditPage && (
        <section ref={content} className="content discover-page player-credit-page" data-kind={creditPage.kind} data-term={creditPage.term}>
          <Discover
            key={creditPage.id}
            open={open}
            s={s}
            send={send}
            en={en}
            playingPage={playingPage}
            request={creditPage}
            entryMotion={fav.on && fav.mixed ? covers : undefined}
            back={() => showCredit(undefined)}
          />
        </section>
      )}
      {account && personal.route && (
        <section ref={creditPage ? undefined : content} hidden={!!creditPage} className="content account-content">
          <AccountPage key={account.source + ':' + account.revision + ':' + personal.route.visitId} account={account} en={en}
            covered={!!creditPage} covers={covers} pageSize={s.prefs.commentPageSize} showPlays={s.prefs.showSongPlays !== false}
            discover={target => showCredit({...target,id:++creditSequence.current,accountVisit:personal.route?.visitId})}
            send={send}
            isResourceFavorite={key => s.favorites.some(item => entityKey(item) === key)}
            toggleResourceFavorite={key => send({ type: 'favorite', key })}
            initial={personal.route} changeSection={personal.changeSection} back={personal.back} notice={accountNotice} />
        </section>
      )}
      {queue?<section ref={covered ? undefined : content} hidden={covered} className="content qb-content">
        <QueueBoard onJot={ids=>send({type:'jot',ids,origin:cn('播放队列','Play queue')})} api={queueApi} s={s} en={en} send={send} open={open}
          initial={pageRequest?.page==='queue'?pageRequest.queueContext:undefined}
          locate={pageRequest?.page==='queue'&&pageRequest.kind==='locate'}
          comments={setComments}
          details={visitCredit}/>
      </section>:<section
        ref={covered ? undefined : content}
        hidden={covered}
        data-density={local?(density==='auto'?(p.compact?'tight':'standard'):density):undefined}
        data-cols={local?(a==='hidden'?'1':'0')+(b==='hidden'?'1':'0'):undefined}
        style={local?{'--title-fr':width+'fr','--field-fr':(100-width)/(a==='hidden'||b==='hidden'?1:2)+'fr'} as React.CSSProperties:undefined}
        data-condensed={online && condensed || undefined}
        onFocusCapture={(e) => {
          if(fav.on){
            const key=(e.target as HTMLElement).closest<HTMLElement>('[data-favorite-key]')?.dataset.favoriteKey
            if(key||!(e.target as Element).closest('.entity-detail'))favoriteFocus.current=key?{key,index:fav.rows.findIndex(r=>r.key===key)}:undefined
          }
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
          'content' + (local?' local-music':'') + (page === 'annual' ? ' annual-content' : page==='history'?' history-content':'') +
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
              if (mode==='biliInfoId') {
                rememberKeyword()
                void window.light.openBiliDetails(id, cn('哔哩哔哩详情', 'Bilibili details'))
                return
              }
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
          <AnnualReport
            s={s}
            en={en}
            send={send}
            open={open}
            library={() => change('local')}
            bookmark={reportPage.current}
            back={
              reportFromHistory || !tabs.annualTabEnabled
                ? () => {
                    if (beforeReport.current) memory.current = beforeReport.current
                    change('history')
                  }
                : undefined
            }
            visitHistory={(input) => {
              memory.current = {
                top: 0,
                filter: historyDrillFilter(input),
                revision: s.historyRevision,
                returnTo: reportPage.current,
                from: beforeReport.current
              }
              change('history')
            }}
          />
        ) : page === 'history' ? (
          <HistoryPage
            key={s.historyAccountRevision}
            s={s}
            en={en}
            send={send}
            set={set}
            open={open}
            memory={memory.current}
            playingPage={playingPage}
            library={change}
            details={visitCredit}
            report={(range, selection) => {
              beforeReport.current = memory.current
              reportPage.current = { query: range, selection }
              change('annual', true)
            }}
            returnReport={() => {
              if (!memory.current.returnTo) return
              reportPage.current = memory.current.returnTo
              beforeReport.current = memory.current.from
              change('annual', true)
            }}
            lookup={(term) => {
              change('search')
              setKind('music')
              pick('ALL')
              query(term)
              void search(term, 1, 'ALL', 'music')
            }}
          />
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
              <div className="row heading" {...(canEditList && headingMenu.bind(page))}>
                {canEditList && headingMenu.render(page, cn('歌单操作', 'Playlist actions'), () => playlistActions(), 'library-actions')}
                {inResult && !local && <ResultBack en={en} back={returnToMatches}/>}
                {local?<div className="music-heading"><h1>{title}</h1><MusicSummary music={music} en={en}/></div>:<h1 data-tip={list ? listHeading : undefined}>{listHeading}</h1>}
                {!local && <span className="count">
                  {page === 'liked'
                    ? fav.all.length + cn(' 项',' items')
                    : download
                      ? s.jobs.length
                      : tracks.length}
                </span>}
                <div className="grow" />
                {list && page !== 'local' && page !== 'liked' && (
                  <Btn title={cn('管理歌单', 'Edit playlist')} click={() => open('rename:' + page)}>
                    <Icon name="managePlaylist" />
                  </Btn>
                )}
                {local && !music.source.rows.length && <Btn title={cn('选择扫描条件','Import options')} click={()=>music.show('import')}><Icon name="scanOptions" /></Btn>}
                {local && <Btn title={cn('曲库维护','Library care')} click={()=>music.show('care')}><Icon name="libraryCare" /></Btn>}
                {local && (
                  <Btn title={cn('本地曲库设置', 'Local library settings')} click={() => open('settings:local')}>
                    <Icon name="librarySettings" />
                  </Btn>
                )}
                {download ? (
                  <DownloadActions s={s} en={en} send={send} />
                ) : (
                  <div className="filter">
                    <Icon name="search" />
                    <FilterInput
                      ref={input}
                      placeholder={
                        fav.on?cn('搜索全部收藏','Search all favorites'):cn('搜索列表','Filter tracks')
                      }
                      value={filter}
                      aria-label={fav.on?cn('搜索全部收藏','Search all favorites'):local?cn('搜索本地音乐','Search local music'):undefined}
                      onValue={(text) => {
                        if(fav.on)return fav.search(text)
                        choose([])
                        find(text)
                        if(local)scroll.current?.scrollTo(0,0)
                      }}
                      onKeyDown={(e) => {
                        if (fav.on && e.key === 'Escape' && !menu && !chosen.length && (fav.term || fav.mode !== 'normal')) {
                          e.preventDefault()
                          e.stopPropagation()
                          fav.search('')
                          return
                        }
                      }}
                    />
                    <FieldClear
                      visible={!!filter}
                      label={cn('清除输入', 'Clear input')}
                      onClear={() => {
                        if (fav.on) fav.search('')
                        else find('')
                        choose([])
                      }}
                    />
                  </div>
                )}
              </div>
            )}
            {fav.on&&<>
              <FavoriteTabs {...favProps} />
              {fav.scope !== 'mv' && <FavoriteTools {...favProps} selected={ids} choose={choose} locate={locate}/>}
            </>}
            {fav.on&&!fav.rows.length&&!saved?<FavoriteEmpty {...favProps} visit={visitFavorite}/>:fav.on&&fav.mixed?
              (fav.rows.length?<FavoriteResults {...favProps} open={open} playingPage={playingPage}
                detail={(kind,term,source,name,cover)=>{
                  covers.capture(cover)
                  showCredit({kind,term,source,name,id:++creditSequence.current})
                }}/>:<FavoriteEmpty {...favProps} visit={visitFavorite}/>)
            :saved && favoriteTab!=='song' ? (
              <Discover
                open={open}
                key={favoriteTab}
                s={s}
                send={send}
                en={en}
                playingPage={playingPage}
                saved={{
                  kind: favoriteTab,
                  rows: fav.visible,
                  more: fav.visible.length < fav.rows.length ? fav.more : undefined,
                  empty: <FavoriteEmpty {...favProps} visit={visitFavorite}/>,
                  videoTools: (selection, menu, clear) => (
                    <FavoriteTools {...favProps} selected={selection} choose={clear} locate={locate} videoMenu={menu} />
                  )
                }}
                back={() => fav.select('song')}
              />
            ) : download ? (
              <DownloadList open={open} s={s} en={en} send={send} searchInput={input} navigate={visitCredit} />
            ) : (
              <>
                {local&&<><MusicPanels {...musicProps}/><SmartPanel {...musicProps} rows={tracks}/><MusicCarePanel {...musicProps} ids={ids} edit={edit}/>{!!music.source.rows.length&&<MusicNavigation {...musicProps} covers={covers} backToMatches={inResult?returnToMatches:undefined}/>}<MusicChips {...musicProps}/>
                  <LocalMatches {...musicProps} enter={openMatch} returned={returned}/>
                </>}
                {!online && <Reveal key={page} mode="block" className="track-toolbar">
                  {!fav.on && !music.browsing && !!(tracks.length || scoped) && (
                    <ActionSwitch selected={!!ids.length} className="row toolbar">
                      {selectionTools ? (
                        <div className="music-toolbar-group music-selection-group" role="group" aria-label={cn('已选歌曲操作', 'Selected track actions')}>
                          {selectionTools}
                        </div>
                      ) : (
                        <>
                          <div className="music-toolbar-group music-playback-group" role="group" aria-label={cn('播放控制', 'Playback')}>
                            <button
                              className="pill primary music-play-all"
                              disabled={local ? !tracks.some(({t}) => available(t)) : !tracks.length}
                              onClick={() => play(local ? tracks.findIndex(({t}) => available(t)) : 0, false, true)}
                            >
                              <Icon name={scoped ? 'playResults' : 'playAll'} />
                              {scoped
                                ? cn('播放筛选结果', 'Play results') + ' · ' + tracks.length
                                : cn('播放全部', 'Play all')}
                            </button>
                          </div>
                          <div className="music-toolbar-group music-library-group" role="group" aria-label={cn('曲库工具', 'Library tools')}>
                            {local ? <><MusicActions {...musicProps} playable={()=>tracks.filter(({t})=>!t.missing&&canPlay(t)).map(({t})=>t.id)}/><MusicAdd {...musicProps}/></> : songList && add}
                            {songList && !local && (
                              <Btn
                                title={cn('检查本地文件', 'Check local files')}
                                click={() => send({ type: 'checkFiles', list: page })}
                              >
                                <Icon name="checkFiles" />
                              </Btn>
                            )}
                          </div>
                          {current && (
                            <div className="music-toolbar-group music-current-group" role="group" aria-label={cn('当前曲目', 'Current track')}>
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
                            </div>
                          )}
                          <div className="grow" />
                          {canEditList && (
                            <div className="music-toolbar-group music-sort-group" role="group" aria-label={cn('排序与更多', 'Sort and more')}>
                              <select
                                className="music-sort-select"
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
                              <MenuButton
                                title={cn('歌单操作', 'Playlist actions')}
                                hint={settingHelp('playlistActions', en)}
                                cls="list-more"
                                align="end"
                                menuClass="library-actions"
                                content={playlistActions()}
                              >
                                <Icon name="playlistActions" size={17} />
                                <span>{cn('更多', 'More')}</span>
                              </MenuButton>
                            </div>
                          )}
                        </>
                      )}
                    </ActionSwitch>
                  )}
                </Reveal>}
                {online && report && (
                  <LookupSummary back={backToSearch} term={submitted.current} source={source} kind="music" count={results.length}
                    en={en} loading={retrying} original={originalOrder} failures={source === 'ALL' ? s.partial : []}
                    pending={s.partialPages} issues={report.issues} retry={retrySite}
                    sort={() => {
                      keepOrder(!originalOrder)
                      void search(submitted.current, 1, source, kind, !originalOrder)
                    }}>
                    {filter && <button className="link" onClick={() => find('')}><Icon name="clearFilters" size={15} />{cn('清除筛选','Clear filter')} · {filter}</button>}
                    {!!tracks.length && (
                      <ActionSwitch selected={!!ids.length} className="lookup-tools">
                        {selectionTools ?? (
                          <>
                            <Btn title={cn('播放全部', 'Play all')} click={() => play(0, false, true)}>
                              <Icon name="playAll" />
                            </Btn>
                            {current && tracks.some(({ t }) => t.id === current.id) && (
                              <Btn
                                title={cn('定位当前曲目', 'Locate current track')}
                                click={() => locate(tracks.findIndex(({ t }) => t.id === current.id))}
                              >
                                <Icon name="locatePlaying" />
                              </Btn>
                            )}
                          </>
                        )}
                      </ActionSwitch>
                    )}
                  </LookupSummary>
                )}
                {online && message && (
                    <div className="search-feedback" aria-busy={retrying && !report}>
                      {!report && <ResultBack back={backToSearch} en={en} />}
                      <span className="search-status" role="status">
                        {retrying && !report && <BusyIcon />}
                        {message}
                        {!retrying && (!report || ((source !== 'ALL' || (guiding && guide.active && !report.responded)) && !!report.failed.length)) && <button className="link" onClick={()=>void search(submitted.current||q)}><ActionRefreshCw size={15} aria-hidden="true" className="action-symbol" />{cn('重试','Retry')}</button>}
                      </span>
                    </div>
                )}
                {online && retrying && !report && (
                  <div className="search-placeholder" aria-hidden="true" inert>
                    {Array.from({length: 9}, (_, i) => <i key={i} />)}
                  </div>
                )}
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
                {music.browsing&&music.groups.length?<MusicGrid {...musicProps} covers={covers}/>:!tracks.length ? (
                  online ? null : local && scoped ? (
                    <div className="empty">{music.searching ? <BusyIcon size={28} inline={false} /> : <Search aria-hidden="true" />}<h2>{music.searching?cn('正在匹配拼音和简繁体…','Checking spelling and transliterations…'):cn('没有匹配的音乐','No matching tracks')}</h2>
                    <button className="pill" onClick={()=>{music.activate(undefined);music.setConditions({});music.pick(undefined);music.switchView('songs');find('');musicProps.reset()}}><Icon name="clearFilters" size={15} />{cn('清除筛选','Clear filters')}</button></div>
                  ) : invite ? (
                    <div className="empty qs-empty">
                      <StartCard s={s} en={en} send={send} guide={guide} open={() => open('guide')} />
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
                            <Icon name="settingsGuide" />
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
                    <TrackHeading en={en} showPlays={showPlays} extra columns={local?{first:labelOf(a,en),second:labelOf(b,en)}:undefined}/>
                    <ListViewport en={en} className="scroll" ref={bindList}>
                      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
                        {v.getVirtualItems().map((item) => {
                          const i = item.index,
                            { t } = tracks[i]
                          const on = t.id === current?.id
                          return (
                            <div
                              key={keys[i]}
                              className={
                                'track item track-line ' +
                                (on ? 'current ' : '') +
                                (picked.has(i) ? 'selected' : '')
                              }
                              data-extra
                              data-plays={showPlays || undefined}
                              data-track={t.title}
                              data-tip={jotHint(t.id)}
                              data-favorite-key={fav.on?trackKey(t.id):undefined}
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
                              draggable={(!!list && manual) && !scoped}
                              onMouseDown={(e) => {
                                if (e.shiftKey && e.button === 0) e.preventDefault()
                              }}
                              onPointerDown={(e) => {
                                // Let Chromium start a text selection instead of reordering the row.
                                e.currentTarget.draggable =
                                  (!!list && !p.sort) && !scoped &&
                                  !(e.target as Element).closest('.trackTitle strong, .bound-mv, .credit, span[data-tip]')
                              }}
                              onDragStart={(e) => {
                                if (list?.id === 'scratchpad') e.dataTransfer.setData('application/x-lightmusic-scratchpad', JSON.stringify([laterSource, t.id]))
                                e.dataTransfer.setData('application/x-lightmusic-row', String(i))
                              }}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                if (scoped || !list || !manual) return
                                const from = e.dataTransfer.getData('application/x-lightmusic-row')
                                if (!/^\d+$/.test(from) || +from >= tracks.length) return
                                if (list.id === 'scratchpad' &&
                                  e.dataTransfer.getData('application/x-lightmusic-scratchpad') !== JSON.stringify([laterSource, tracks[+from].t.id])) return
                                e.stopPropagation()
                                e.preventDefault()
                                const positions = selected.includes(+from) ? selected : [+from]
                                editList('move', positions, i)
                              }}
                              onKeyDown={(e) => {
                                if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey || blockedShortcut(e.nativeEvent)) return
                                if (e.key === 'Enter' && !e.repeat) play(i)
                                if (listDelete(e.nativeEvent) && list && !online && selected.length && !menu) {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  action('remove')
                                  return
                                }
                                if (e.key === ' ') {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  if (!e.repeat) {
                                    if (!chosen.length) anchor.current = i
                                    choose(pickRows(chosen, i, anchor, e.shiftKey, !e.shiftKey))
                                  }
                                  return
                                }
                                const pending = pendingRow.current
                                const index = pending?.from === e.currentTarget ? pending.index : i
                                const to = rowDestination(e.key, index, tracks.length)
                                if (to !== undefined) {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  if (!chosen.length) anchor.current = index
                                  choose(pickRows(chosen, to, anchor, e.shiftKey, false))
                                  pendingRow.current = { from: e.currentTarget, index: to, key: keys[to] }
                                  v.scrollToIndex(to, { align: 'auto' })
                                  focusPendingRow()
                                }
                                if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                                  e.preventDefault()
                                  const r = e.currentTarget.getBoundingClientRect()
                                  openTrackMenu(i, { x: r.left + 42, y: r.top + r.height / 2, origin: e.currentTarget })
                                }
                              }}
                              onClickCapture={(e) => captureRowClick(e, keys[i])}
                              onDoubleClick={(e) => {
                                if (isRowDoubleClick(e, keys[i])) play(i, true)
                              }}
                              onClick={(e) => {
                                if (!isRowContent(e) || selectedTextIn(e)) return
                                e.currentTarget.focus({ preventScroll: true })
                                choose(pickRows(chosen, i, anchor, e.shiftKey, e.ctrlKey || e.metaKey))
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault()
                                e.currentTarget.focus({ preventScroll: true })
                                openTrackMenu(i, { x: e.clientX, y: e.clientY, origin: e.currentTarget })
                              }}
                            >
                              <TrackCells
                                columns={local?{first:cell(t,a,en),second:cell(t,b,en),firstKey:a,secondKey:b}:undefined}
                                s={s} send={send} en={en} track={t} index={i}
                                current={on} selected={picked.has(i)} liked={liked.has(t.id)}
                                savedRow={fav.on?fav.rows[i]:undefined}
                                guided={i === highlighted}
                                play={() => play(i)} external={(online||fav.on) && !available(t)&&!t.missing}
                                navigate={online ? (target) => {
                                  rememberRow(i)
                                  setCatalogue({ ...target, id: ++creditSequence.current })
                                  setRetrying(false)
                                  context(null)
                                } : visitCredit}
                                more={(button) => openTrackMenu(i, button)}
                                closeMore={menu?.i === i && menu.anchor instanceof HTMLElement ? () => context(null) : undefined}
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
                      {online && !retrying && !message && !hasMore && num < 500 &&
                        (!batch.pending || !!filter) && !s.partial.length && !report?.failed.length && (
                          <ListEnd en={en} kind="songs" />
                        )}
                    </ListViewport>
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
            onAuthor={(a,coverOrigin)=>{
              setComments(undefined)
              showCredit({id:++creditSequence.current,kind:'userId',term:a.id,name:a.name,source:a.source,author:a,coverOrigin})
            }}
            close={() => setComments(undefined)}
            en={en}
          />
        )}
      </Layer>
      <Layer portal>
        {!!editing.length && <Tags tracks={editing} send={send} close={() => edit([])} en={en} />}
      </Layer>
      {menu && tracks[menu.i] && picked.has(menu.i) && (
        <PopupMenu
          anchor={menu.anchor}
          label={cn('歌曲操作', 'Track actions')}
          close={() => context(null)}
          cls="track-menu"
        >
          <button role="menuitem" onClick={() => play(menu.i)}>
            {fav.on && !available(tracks[menu.i].t) ? (
              tracks[menu.i].t.missing ? (
                <><Icon name="inspectFile" />{cn('检查本地文件', 'Check local files')}</>
              ) : (
                <><Icon name="external" />{cn('在来源网站打开', 'Open source page')}</>
              )
            ) : (
              <><Icon name="play" />{cn('播放', 'Play')}</>
            )}
          </button>
          <button role="menuitem" disabled={fav.on&&!ids.some(id=>available(s.tracks[id]))} onClick={() => action('insert')}>
            <Icon name="playNext" />
            {cn('下一首播放', 'Play next')}
          </button>
          <button role="menuitem" disabled={fav.on&&!ids.some(id=>available(s.tracks[id]))} onClick={()=>{send({type:'queueEdit',action:'addLast',keys:fav.on?ids.filter(id=>available(s.tracks[id])):ids});context(null);clearSelection()}}>
            <Icon name="requestEnd" />{cn('加到点播末尾','End of requests')}
          </button>
          <button role="menuitem" disabled={fav.on&&!ids.some(id=>available(s.tracks[id]))} onClick={() => action('append')}>
            <Icon name="append" />
            {cn('追加到队尾', 'Append')}
          </button>
          <button role="menuitem" onClick={() => action('like')}>
            <Icon name={ids.length > 1 ? allLiked ? 'selectionUnlike' : 'selectionLike' : allLiked ? 'favorited' : 'favorite'} />
            {allLiked ? cn('取消收藏', 'Remove favorite') : cn('收藏', 'Favorite')}
          </button>
          <button role="menuitem" onClick={()=>choose(tracks.map((_,i)=>i))}>
            <Icon name="selectAll" />
            {cn('全选当前列表', 'Select all visible tracks')}
          </button>
          {local&&<button role="menuitem" onClick={()=>music.show('details')}><Icon name="musicDetails" size={17} />{cn('音乐资料与维护','Details and library care')}</button>}
          {fav.on && <FavoritePinChoice favoriteKey={fav.rows[menu.i].key} s={s} send={send} en={en} />}
          {fav.on&&<button role="menuitem" onClick={()=>visitFavorite('search','music',tracks[menu.i].t.title+' '+tracks[menu.i].t.artist)}>
            <Icon name="findTrack" />
            {cn('查找其他版本','Find other versions')}
          </button>}
          <ResourceMenu item={tracks[menu.i].t} en={en}/>
          {s.lists.length > 2 && (
            <Submenu icon="addToPlaylist" label={cn('添加到歌单', 'Add to playlist')}>
              {s.lists.slice(2).map((l) => (
                <button role="menuitem" key={l.id} data-tip={l.title} onClick={() => action('addTo', l.id)}>
                  <Icon name="playlistAdd" />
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
                (['related', 'songVideosId', 'partsId', 'biliInfoId'] as const).map((kind) => {
                  const track = tracks[menu.i].t
                  const term = kind==='biliInfoId' ? (track.source==='BI' && track.resourceId) :
                    kind === 'partsId'
                      ? videoParent(track)
                      : kind === 'songVideosId'
                        ? songVideoTerm(track)
                        : relatedTerm(track)
                  const name = kind==='biliInfoId' ? cn('哔哩哔哩详情','Bilibili details') :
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
                        if (kind === 'biliInfoId') {
                          void window.light.openBiliDetails(term, track.title.slice(0, 240))
                          setRetrying(false)
                          context(null)
                          return
                        }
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
                          kind === 'biliInfoId' ? (track.video?'videoInfo':'songInfo') : kind === 'partsId'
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
              {ids.length === 1 ? (
                <TrackShortcuts track={tracks[menu.i].t} en={en} send={send} open={open} jobs={s.jobs} onComments={setComments} />
              ) : (
                <SelectionDownloads s={s} en={en} send={send} ids={ids} name={title} />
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
            </>
          ) : (
            <button role="menuitem" onClick={() => send({ type: 'reveal', id: tracks[menu.i].t.id })}>
              <Icon name="locateFile" />
              {cn('打开所在位置', 'Show in folder')}
            </button>
          )}
          {!online && !fav.on && (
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
    </AccountNavigation.Provider>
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
          <Icon name="nextMotto" size={15} />
        </Btn>
      </div>
    </section>
  )
}
