import { deferredPage } from '../../ui/deferredPage'
import { useGuideTarget } from './useGuideTarget'
import { useFavoriteFocus } from './useFavoriteFocus'
import { libraryRoute } from './libraryRoute'
import { useLibraryCommands } from './useLibraryCommands'
import { PlaylistActions, usePlaylistSources } from './PlaylistActions'
import type { LibraryControls, ListControls } from '../../ui/listControls'
import { useListViewport } from '../../ui/useBrowsePosition'
import { favoritePages } from '../../../../core/libraryPage'
import { launchPage, listMemoryKey } from '../../../../core/browseMemory'
import { choice, recall, useRecord } from '../../ui/browseMemory'
import { useMusic } from './useMusic'
import { SmartPanel } from './SmartPanel'
import { MusicCarePanel } from './MusicCarePanel'
import { MusicNavigation, MusicGrid } from './MusicBrowse'
import { LocalMatches, useMatchNavigation } from './LocalMatches'
import { MusicChips, MusicPanels } from './MusicTools'
import type { HistoryMemory } from '../history/HistoryPage'
import { defaultHistory, historyDrillFilter } from '../../../../core/historyView'
import type { ReportBookmark } from '../annual/AnnualReport'
import { useReportExit } from '../annual/annualMotion'
import { useRef, useState, useEffect, useLayoutEffect, useMemo, type Ref } from 'react'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { useArtworkMotion } from '../../lib/entityMotion'
import { Layer } from '../../ui/Popups'
import { entityKey, type Track } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { AccountNavigation } from '../accounts/AccountNavigation'
import { Tags } from '../catalogue/Tags'
import { SearchPanel, type CatalogueRequest } from '../catalogue/SearchPanel'
import { Comments } from '../comments/Comments'
import '../catalogue/discover.css'
import type { Shared } from '../../lib/appContract'
import { QueueBoard } from '../player/Queue'
import { TrackHint } from './QuickStart'
import { guidedStart, type Guide } from './useQuickStart'
import { FavoriteTabs, FavoriteTools, FavoriteResults, FavoriteEmpty, useFavorites } from './Favorites'
import { useLibrarySearch } from './useLibrarySearch'
import { useLibraryRows } from './useLibraryRows'
import { LibrarySidebar, libraryNavigation } from './LibrarySidebar'
import { LibraryTrackList } from './LibraryTrackList'
import { LibraryTrackMenu } from './LibraryTrackMenu'
import { LibraryHeading } from './LibraryHeading'
import { LibraryEmpty } from './LibraryEmpty'
import { LibraryToolbar } from './LibraryToolbar'
import { usePlaylistOrder } from './usePlaylistOrder'
import { useLibraryOverlay } from './useLibraryOverlay'
import { useLibraryDestinations, type LibraryRequest } from './useLibraryDestinations'
import { libraryColumnLayout, libraryContentClass, rememberedLibraryNavigation } from './libraryViewModel'

export type { LibraryRequest }

const HistoryPage = deferredPage(() => import('../history/HistoryPage').then(module => module.HistoryPage))
const AnnualReport = deferredPage(() => import('../annual/AnnualReport').then(module => module.AnnualReport))
const DownloadList = deferredPage(() => import('./DownloadList').then(module => module.DownloadList))
const AccountPage = deferredPage(() => import('../accounts/AccountPage').then(module => module.AccountPage))
const Discover = deferredPage(() => import('../catalogue/Discover').then(module => module.Discover))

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
  const [start] = useState(() => launchPage(s))
  const [section,rememberSection]=useState(start?.section)
  const fixedStart = useRef(!s.prefs.rememberLibraryPage && !!s.prefs.fixedPage)
  const [editing, edit] = useState<Track[]>([])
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
    resetSelection,
    beginSearch: () => { if (guiding && guide.active) guide.beginSearch() }
  })
  const {
    catalogue, setCatalogue, kind, returnTo,
    report, condensed, condense, retrying, backToSearch
  } = lookup
  const { personal, account, covered, creditPage, visitCredit, closeCredit, visitAccountCredit } =
    useLibraryOverlay(creditRequest, () => context(null))
  const [initialFavorite] = useState(() => start.page === 'liked' || s.navigation
    ? start.page === 'liked' ? start.favorite : choice('tab', 'favorites.tab', favoritePages, s.navigation!.favorite)
    : favoritePages.find((id) => id === recall('tab', 'favorites.tab')))
  const fav=useFavorites(s,page==='liked',initialFavorite,filter,find,resetSelection)
  const favoriteTab=fav.tab
  useRecord('tab', 'favorites.tab', favoriteTab, page === 'liked' && !filter)
  useRecord('text', listMemoryKey(page), filter, page === 'liked' || s.lists.some((l) => l.id === page))
  const saved = fav.on && (fav.mixed || favoriteTab !== 'song')
  const route = libraryRoute(page, kind, { hasCatalogue: !!catalogue, covered, saved })
  const { local, queue, online, download, discovering, showingDetail, catalogSearch, guidePage } = route
  const selectedPage = page === 'search' && kind === 'user' && s.prefs.userTabEnabled ? 'find-user' : page
  useEffect(() => {
    const navigation = rememberedLibraryNavigation({
      rememberPage: s.prefs.rememberLibraryPage,
      rememberTabs: s.prefs.rememberTabs,
      page: selectedPage,
      favorite: favoriteTab,
      section,
      discovering
    })
    if (navigation) send({ type: 'libraryPage', navigation })
  }, [selectedPage, favoriteTab, section, s.prefs.rememberLibraryPage, s.prefs.rememberTabs])
  const sidebar = useRef<HTMLElement>(null)
  const cn = (a: string, b: string) => (en ? b : a)
  const nav = libraryNavigation(s, en)
  const list = s.lists.find((x) => x.id === page),
    title = nav.find((x) => x[0] === page)?.[1] || list?.title
  const sourceFilter = usePlaylistSources(list, s, en)
  const { laterSource, sourceName } = sourceFilter
  const listHeading = laterSource ? title + ' · ' + sourceName(laterSource) : title
  const queueApi=useRef<ListControls>(null)
  const p = s.prefs
  const liked = useMemo(() => new Set(s.lists.find((l) => l.id === 'liked')?.ids), [s.lists])

  const navigate = (id: string) => leaveReport(id, () => openLibraryPage(id))
  const { openLibraryPage, visitFavorite, cancelFocus } = useLibraryDestinations({
    page, pageRequest, change, covered, personal, accountNotice, s, en, lookup, fav, guide,
    find, scroll, input, sidebar
  })
  function playlistActions(nested = false) {
    return (
      <PlaylistActions s={s} en={en} send={send} list={list} title={title} rows={rows}
        filter={sourceFilter} nested={nested} onSource={key => {
          sourceFilter.setLaterView(key)
          resetSelection()
          anchor.current = 0
          scroll.current?.scrollTo(0, 0)
        }} />
    )
  }
  function change(id: string, linked = false) {
    cancelFocus()
    clearMatch()
    // 再次选择当前曲库不清空筛选或选区。
    personal.close()
    if (id === 'local' && page === id && !linked && !creditPage) return
    if (id !== page) {
      setReportFromHistory(page === 'history' && id === 'annual' && (!linked || !!beforeReport.current))
      if (id === 'annual' && !linked) {
        reportPage.current = {}
        beforeReport.current = page === 'history' ? memory.current : undefined
      }
      if (kind === 'music') {
        returnTo.current = null
        setCatalogue(undefined)
      }
      fixedStart.current = false
      rememberSection(undefined)
    }
    closeCredit()
    if (id === 'liked') fav.entry()
    go(id)
    resetSelection()
    find(id === page ? '' : recall('text', listMemoryKey(id)) ?? '')
    if (id === page) scroll.current?.scrollTo(0, 0)
  }
  const defaultOrder = usePlaylistOrder(list && page !== 'liked' ? listMemoryKey(page) : '', p, set)
  const music = useMusic(s,local,filter,liked)
  const content = useRef<HTMLElement>(null)
  const leaveReport = useReportExit(content, page === 'annual' && !covered)
  const { inResult, openMatch, returnToMatches, returned, clearMatch } = useMatchNavigation({
    page, music, change, find, input, content, resetSelection, resetList
  })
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
  useLayoutEffect(() => guide.setLibraryPage(guidePage), [guidePage, guide.setLibraryPage])
  const guiding = guidedStart && guide.visibleTask && task.page === guidePage
  const rows = useLibraryRows({
    s, send, page, list, title, filter, laterSource, music, fav, saved, liked, guide, guiding,
    lookup, viewport, playingPage, visitCredit
  })
  const {
    tracks, scoped, canEditList, v, anchor, choose, context, ids, play, locate
  } = rows
  const { a, b, density, width } = music.layout
  const columnLayout = libraryColumnLayout(local, density, p.compact, a, b, width)
  const rememberFavorite = useFavoriteFocus(fav, saved, !!creditPage, v, covers, input)
  const { invite, showHint, highlighted, guidedTrack, targetHidden, queueWarning } = useGuideTarget({
    s, page, filter, list, guide, guiding, rows, scroll
  })
  useEffect(() => {
    // 已隐藏的导航项仍可从播放历史打开。
    if (!title && page !== 'annual') change('local')
  }, [title, page])
  function resetSelection() {
    choose([])
    context(null)
  }
  function resetList() {
    resetSelection()
    scroll.current?.scrollTo(0, 0)
  }
  function applyFilter(text: string) {
    if (fav.on) return fav.search(text)
    find(text)
    resetList()
  }
  const canClearFavorites = useLibraryCommands({
    controls, queueApi, input, rows, lookup, fav, send, list, title, route,
    browsing: music.browsing, inResult: !!inResult, returnToMatches, filter, applyFilter
  })
  const songList = !!list && !saved
  const favProps={s,en,send,view:fav}
  const musicProps = {s,en,open,set,send,music,search:find,query:filter,reset:resetList}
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
        liked={liked} defaultOrder={defaultOrder} fav={fav}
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
            back={closeCredit}
          />
        </section>
      )}
      {account && personal.route && (
        <section ref={creditPage ? undefined : content} hidden={!!creditPage} className="content account-content">
          <AccountPage key={account.source + ':' + account.revision + ':' + personal.route.visitId} account={account} en={en}

            covered={!!creditPage} covers={covers} commentOptions={s.prefs} showPlays={s.prefs.showSongPlays !== false}
            discover={visitAccountCredit}
            send={send}
            jobs={s.jobs}
            lists={s.lists}
            open={open}
            queueNext={s.prefs.queuePlacement === 'insert'}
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
        data-density={columnLayout.density}
        data-cols={columnLayout.columns}
        style={columnLayout.style as React.CSSProperties | undefined}
        data-condensed={online && condensed || undefined}
        onFocusCapture={(e) => {
          rememberFavorite(e.target)
          if (online && (e.target === input.current || (e.target as Element).closest('.lookup-chrome')))
            condense(false)
        }}
        onScrollCapture={(e) => lookup.onScroll(e.target as HTMLElement)}
        className={libraryContentClass(page, online, discovering)}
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
              reportFromHistory || !p.annualTabEnabled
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
              keywords={catalogSearch ? lookup.keywords : undefined}
              onLookupSettled={catalogSearch ? lookup.settleLookup : undefined}
              back={catalogSearch ? backToSearch : () => setCatalogue(undefined)}
            />
          )
        ) : (
          <>
            {!online && (
              <LibraryHeading musicProps={musicProps} fav={fav} page={page} input={input} list={!!list}
                title={listHeading} count={tracks.length} canClearFavorites={canClearFavorites}
                playlistActions={canEditList ? () => playlistActions() : undefined} applyFilter={applyFilter}
                back={inResult && !local ? returnToMatches : undefined} />
            )}
            {fav.on&&<>
              <FavoriteTabs {...favProps} />
              {fav.scope !== 'mv' && <FavoriteTools {...favProps} selected={ids} choose={choose} locate={locate}/>}
            </>}
            {fav.on&&!fav.rows.length&&!saved?<FavoriteEmpty {...favProps} visit={visitFavorite}/>:fav.on&&fav.mixed?
              (fav.rows.length?<FavoriteResults {...favProps} open={open} playingPage={playingPage}
                detail={(kind,term,source,name,cover)=>{
                  covers.capture(cover)
                  visitCredit({kind,term,source,name})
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
                  !online && <LibraryEmpty musicProps={musicProps} filtered={local && scoped}
                    guide={guide} invite={!!invite} songList={songList} add={add} />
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
            commentOptions={s.prefs}
            track={comments}
            onAuthor={(a,coverOrigin)=>{
              setComments(undefined)
              visitCredit({kind:'userId',term:a.id,name:a.name,source:a.source,author:a,coverOrigin})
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
