import type { LibraryControls, ListControls } from '../../ui/listControls'
import { useListViewport } from '../../ui/useBrowsePosition'
import { favoritePages } from '../../../../core/libraryPage'
import { launchPage, listMemoryKey } from '../../../../core/browseMemory'
import { choice, recall, remember, useRecord } from '../../ui/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import { useMusic } from './useMusic'
import { SmartPanel } from './SmartPanel'
import { MusicCarePanel } from './MusicCarePanel'
import { MusicNavigation, MusicGrid } from './MusicBrowse'
import { LocalMatches, type Origin } from './LocalMatches'
import { MusicChips, MusicPanels, MusicSummary } from './MusicTools'
import { blockedShortcut, editingShortcut } from '../../../../shared/keys'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { ResultBack } from '../catalogue/LookupSummary'
import { listPrimary } from '../../ui/listKeys'
import { HistoryPage, type HistoryMemory } from '../history/HistoryPage'
import { defaultHistory, historyDrillFilter } from '../../../../core/historyView'
import type { ReportBookmark } from '../annual/AnnualReport'
import { AnnualReport } from '../annual/AnnualReport'
import { useReportExit } from '../annual/annualMotion'
import { DownloadAll } from '../tracks/DownloadAll'
import { ChevronRight, Search, Disc3 } from 'lucide-react'
import { useRef, useState, useEffect, useLayoutEffect, useMemo, useImperativeHandle, type Ref } from 'react'
import { DownloadList, DownloadActions } from './DownloadList'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { useArtworkMotion } from '../../lib/entityMotion'
import { Choice, Layer, Submenu } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import type { VisitCredit } from '../../../../shared/trackCredits'
import { active, entityKey, type Track } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { AccountNavigation, useAccountNavigation } from '../accounts/AccountNavigation'
import { AccountPage } from '../accounts/AccountPage'
import { Tags } from '../catalogue/Tags'
import { SearchPanel, type CatalogueRequest } from '../catalogue/SearchPanel'
import { canAttemptPlayback as canPlay, channels } from '../../../../shared/sources'
import { Comments } from '../comments/Comments'
import { Discover } from '../catalogue/Discover'
import '../catalogue/discover.css'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import { QueueBoard, type QueueContext } from '../player/Queue'
import { StartCard, TrackHint } from './QuickStart'
import { guidedStart, type Guide } from './useQuickStart'
import { candidate } from '../../../../core/quickStart'
import { FavoriteTabs, FavoriteTools, FavoriteResults, FavoriteEmpty, useFavorites } from './Favorites'
import { trackKey } from '../../../../core/favorites'
import { useLibrarySearch } from './useLibrarySearch'
import { useLibraryRows } from './useLibraryRows'
import { LibrarySidebar, libraryNavigation, PlaylistFiles } from './LibrarySidebar'
import { LibraryTrackList } from './LibraryTrackList'
import { LibraryTrackMenu } from './LibraryTrackMenu'
import { LibraryToolbar } from './LibraryToolbar'
import { playlistOrder } from './playlistOrder'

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
  const headingMenu = useItemMenu()
  const [start] = useState(() => launchPage(s))
  const [section,rememberSection]=useState(start?.section)
  const fixedStart = useRef(!s.prefs.rememberLibraryPage && !!s.prefs.fixedPage)
  const [editing, edit] = useState<Track[]>([])
  const [creditView, showCredit] = useState<CatalogueRequest & { accountVisit?: number }>()
  const [comments, setComments] = useState<Track>()
  const memory = useRef<HistoryMemory>({ filter: defaultHistory(), top: 0 })
  const reportPage = useRef<ReportBookmark>({})
  const beforeReport = useRef<HistoryMemory | undefined>(undefined)
  const [reportFromHistory, setReportFromHistory] = useState(false)
  const [page, go] = useState(start?.page==='find-user'?'search':start?.page||'local'),
    [filter, find] = useState(() => recall('text', listMemoryKey(start.page)) ?? '')
  const input = useRef<HTMLInputElement>(null)
  const viewport = useListViewport()
  const { scroll, bind: bindList } = viewport
  const lookup = useLibrarySearch({
    s, send, en, page, start, input, scroll, filter, find,
    resetSelection: () => { choose([]); context(null) },
    beginSearch: () => { if (guiding && guide.active) guide.beginSearch() }
  })
  const {
    catalogue, setCatalogue, kind, source, returnTo, search, query, changeKind,
    message, report, condensed, condense, retrying, backToSearch
  } = lookup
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
  const covered = !!creditPage || !!account
  const [initialFavorite] = useState(() => start.page === 'liked' || s.navigation
    ? start.page === 'liked' ? start.favorite : choice('tab', 'favorites.tab', favoritePages, s.navigation!.favorite)
    : favoritePages.find((id) => id === recall('tab', 'favorites.tab')))
  const fav=useFavorites(s,page==='liked',initialFavorite,filter,find,()=>{choose([]);context(null)})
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
  const cn = (a: string, b: string) => (en ? b : a)
  const nav = libraryNavigation(s, en)
  const tabs = s.prefs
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
  const queueApi=useRef<ListControls>(null)
  const queue = page === 'queue',
    online = page === 'search',
    catalogSearch = online && kind !== 'music',
    showingDetail = online && !!catalogue,
    download = page === 'downloads',
    p = s.prefs
  const liked = useMemo(() => new Set(s.lists.find((l) => l.id === 'liked')?.ids), [s.lists])

  const saved = fav.on && (fav.mixed || favoriteTab !== 'song')
  const navigate = (id: string) => leaveReport(id, () => openLibraryPage(id))
  function openLibraryPage(id: string) {
    if (id === 'find-user') {
      change('search')
      changeKind('user')
      requestAnimationFrame(() => input.current?.focus())
    } else {
      // 跨页保留用户搜索分类，离开再返回时仍区分侧栏的两个入口。
      if (id === 'search' && kind === 'user' && s.prefs.userTabEnabled) changeKind('music')
      change(id)
    }
  }
  function playlistActions(nested = false) {
    return (
      <>
        {!!sources.size && (
          <Submenu icon="listFilter" label={cn('按来源查看', 'View by source')}>
            {([['', list!.ids.length], ...sources] as [string, number][]).map(([key, count]) =>
              <Choice key={key} icon="listFilter" active={laterSource === key} click={() => {
                setLaterView(key)
                choose([])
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
        {!nested && list && <PlaylistFiles s={s} en={en} send={send} id={list.id} count={list.ids.length} />}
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
  const [origin,setOrigin] = useState<Origin>()
  const [returned,setReturned] = useState<Origin>()
  function change(id: string, linked = false) {
    setOrigin(undefined)
    setReturned(undefined)
    // 再次选择当前曲库不清空筛选或选区。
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
  // 列表筛选与在线搜索共用引用，旧输入框可能尚未卸载。先提交目标再聚焦。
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
    if (destination === 'search') lookup.startQuery(pageRequest.kind || 'music', pageRequest.source, pageRequest.query)
    const frame = requestAnimationFrame(() => {
      const target = destination === 'search' ? input.current : scroll.current?.querySelector<HTMLElement>('[data-row]')
      const nav = sidebar.current?.querySelector<HTMLElement>('[aria-current="page"]')
      const focus = target ?? nav
      focus?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [pageRequest])
  // 播放器链接有独立导航栈，查看演职信息时保留底层列表、查询、筛选及滚动位置。
  const creditSequence = useRef(0)
  const visitCredit: VisitCredit = target => showCredit({ ...target, id: ++creditSequence.current })
  useLayoutEffect(() => {
    if (creditRequest) showCredit({ ...creditRequest, id: ++creditSequence.current, fromPlayer: true })
  }, [creditRequest])
  // 同步主进程排序，确保保存的顺序与用户所见一致。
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
        const { sort, desc } = playlistOrder(savedOrder)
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
  const leaveReport = useReportExit(content, page === 'annual' && !covered)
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
  // 不同路由共用外层分区，仅内层列表恢复已保存的行。
  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0)
  }, [page])
  const motion = useMotion(p)
  const covers = useArtworkMotion(motion.collections)
  useLayoutEffect(() => covers.cancel, [covers, page, music.view])
  // 历史与听歌报告各自处理分阶段入场。
  const skipPageFade =
    motion.overlays ||
    (creditPage || discovering ? motion.collections : motion.lists || page === 'history' || page === 'annual')
  usePaneMotion(content, creditPage?.id ?? account?.source ?? selectedPage, skipPageFade)
  const task = guide.task
  const [guideRow, setGuideRow] = useState<HTMLDivElement | null>(null)
  const guidePage = covered || catalogue || catalogSearch || saved || download || discovering || page === 'annual' || page === 'history' ? '' : page
  useLayoutEffect(() => guide.setLibraryPage(guidePage), [guidePage, guide.setLibraryPage])
  const guiding = guidedStart && guide.visibleTask && task.page === guidePage
  const rows = useLibraryRows({
    s, send, page, list, title, filter, laterSource, music, fav, saved, liked, guide, guiding,
    lookup, viewport, playingPage, visitCredit
  })
  const {
    tracks, scoped, canEditList, hasMissing, v, anchor, choose, chosen, menu, context, ids,
    available, play, clearSelection, locate, editList, action, selectAll, invert
  } = rows
  const { a, b, density, width } = music.layout
  // 排序或移除详情项后也返回稳定条目。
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
  useEffect(() => {
    // 已隐藏的导航项仍可从播放历史打开。
    if (!title && page !== 'annual') change('local')
  }, [title, page])
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return
      const primary = listPrimary(e)
      const focusSearch = primary && e.key.toLowerCase() === 'f'
      // 滚动收起标题时，其查询框可能仍有焦点。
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
        // 再次聚焦活动输入框不会自动将它从结果区滚回。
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
        if (!e.repeat) invert()
      }
      if (primary && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        selectAll()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [tracks, chosen, menu, page, saved, showingDetail, covered, online, catalogSearch, report, message,fav.mode,fav.term,music.browsing,inResult,origin,filter])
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
      selectAll,
      invert,
      clear: clearSelection,
      play: () => {
        const playable = rows.playable()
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

  return (
    <AccountNavigation.Provider value={personal.navigation}>
    <div className="library" data-import-list={!account && songList ? page : undefined}>
      <LibrarySidebar
        s={s} en={en} send={send} open={open} sidebar={sidebar} account={!!account}
        nav={nav} page={page} selectedPage={selectedPage} navigate={navigate}
        liked={liked} defaultOrder={defaultOrder.current} fav={fav}
        openFavorite={mode => { change('liked'); fav.show(mode) }}
        listActions={canEditList ? () => playlistActions(true) : undefined}
      />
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
            entryMotion={account || (fav.on && fav.mixed) ? covers : undefined}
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
        onScrollCapture={(e) => lookup.onScroll(e.target as HTMLElement)}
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
        {online && <SearchPanel {...lookup.panel} />}
        {page === 'annual' ? (
          <AnnualReport
            s={s}
            en={en}
            send={send}
            open={open}
            library={() => navigate('local')}
            bookmark={reportPage.current}
            back={
              reportFromHistory || !tabs.annualTabEnabled
                ? () => leaveReport('history', () => {
                    if (beforeReport.current) memory.current = beforeReport.current
                    change('history')
                  })
                : undefined
            }
            visitHistory={(input) => leaveReport('history', () => {
              memory.current = {
                top: 0,
                filter: historyDrillFilter(input),
                revision: s.historyRevision,
                returnTo: reportPage.current,
                from: beforeReport.current
              }
              change('history')
            })}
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
              lookup.openHistory(term)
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
                <LibraryToolbar musicProps={musicProps} rows={rows} lookup={lookup}
                  page={page} title={title} songList={songList} favorite={fav.on}
                  playlistActions={playlistActions} add={add} inGuide={!!(guiding && guide.active)} />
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
                  <LibraryTrackList
                    s={s} send={send} en={en} rows={rows} lookup={lookup}
                    list={list} local={local} online={online} filtered={!!filter} laterSource={laterSource}
                    fav={fav} liked={liked} music={music} bindList={bindList}
                    highlighted={highlighted} setGuideRow={setGuideRow} visitCredit={visitCredit}
                  />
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
      <LibraryTrackMenu s={s} send={send} en={en} open={open}
        local={local} online={online} title={title} music={music} rows={rows}
        fav={fav} lookup={lookup} visitFavorite={visitFavorite}
        edit={edit} setComments={setComments} songList={songList} />
    </div>
    </AccountNavigation.Provider>
  )
}
