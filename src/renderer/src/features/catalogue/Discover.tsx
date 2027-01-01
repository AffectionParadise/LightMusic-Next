import { ListViewport } from '../../ui/ListViewport'
import { recall, remember as saveView } from '../../ui/browseMemory'
import { Reveal } from '../../ui/Disclosure'
import { listPrimary } from '../../ui/listKeys'
import { blockedShortcut, editingShortcut } from '../../../../shared/keys'
import { ResourceActions } from './ResourceActions'
import { Layer } from '../../ui/Popups'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BiliPanel } from './BiliPanel'
import { useChartPreview } from './ChartLeaders'
import { QqPanel } from './QqPanel'
import { QiPanel } from './QiPanel'
import { Gallery } from './Gallery'
import { XmPanel } from './XmPanel'
import { sourceSectionOwner } from '../../../../shared/sourceSections'
import { localVideoFeed, isRecommendation } from '../../../../shared/recommendations'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { SearchX, UserRoundX } from 'lucide-react'
import type { Entity, Track } from '../../../../shared/model'
import { currentEntity } from '../../../../shared/profiles'
import { installedSources, sourceManifest } from '../../../../shared/sources'
import { supports, sourceName, sourcesFor } from '../../../../shared/catalogue'
import { active as activeTrack, entityKey } from '../../../../shared/model'
import { KugouPanel } from './KugouPanel'
import type { CommentTarget } from '../../../../shared/comments'
import { Comments } from '../comments/Comments'
import { useItemMenu } from '../../ui/useItemMenu'
import { EmptyState } from '../../ui/EmptyState'
import { FavoriteMark, FavoritePinChoice } from '../library/Favorites'
import { resourceKey, trackKey } from '../../../../core/favorites'
import { artistSection, externalTile, type DiscoverProps, type StationProps } from './catalogueResult'
import { DiscoverTiles } from './DiscoverTiles'
import { CatalogueHeader } from './CatalogueHeader'
import { ExcludedSearch } from './LookupSummary'
import { CatalogueSongs } from './CatalogueSongs'
import { useCatalogueToolbar } from './useCatalogueToolbar'
import { useCatalogueSession } from './useCatalogueSession'
import { IdFeedback } from './IdFeedback'
import { discoverAtEnd, discoverLayout, discoverMoreAvailable, discoverNotes } from './discoverModel'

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

function Station(props: StationProps) {
  const { s, send, en, open, source, request, saved } = props
  const session = useCatalogueSession(props)
  const {
    result, loading, attempt, msg, retryStatus, canPage, batched, portions,
    view, episodePicker, captureCover, load, pop, moreResults, openKugou,
    nav: { active, sourceRoot, sheetSection },
    search: { filter, openFilter },
    header: { detail, entityPage, openingId, inspectEmpty, artistView, detailCounts },
    tracks: { selected, selectRows, ids, songsVisible, hasVideo, playable, invert, selectAll }
  } = session
  // 详情和相关推荐复用同一页面，只有原查询的结果可以使用搜索框里的高亮词。
  const keywords = request && result && result.kind === request.kind &&
    result.term === request.term && result.source === request.source ? props.keywords : undefined
  const cn = (a: string, b: string) => (en ? b : a)
  const partialGallery = result?.source === 'DB' && result.album?.partial
  const [comments, setComments] = useState<CommentTarget>()
  const tileMenu = useItemMenu()
  const leaders = useChartPreview({ s, en, send }, (kind, id, site, title, cover) => {
    captureCover(cover)
    if (kind === 'biliInfoId' && site === 'BI') {
      void window.light.openBiliDetails(id, title.slice(0, 240))
      return
    }
    void load(kind, id, 1, title, 'cover', site)
  })
  const normalizedFilter = filter.toLowerCase()
  const matches = (text: string) => text.toLowerCase().includes(normalizedFilter)
  const notes = discoverNotes(result?.kind, result?.notes, matches)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        !view.current || view.current.closest('[hidden],[inert]') ||
        blockedShortcut(e)
      )
        return
      if (detail && !e.defaultPrevented && !e.isComposing && e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        pop()
      }
      const primary = listPrimary(e)
      if (!openingId && (entityPage || (!saved && !request)) && primary && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        openFilter()
      }
      if (editingShortcut(e) || !ids.length) return
      if (primary && e.key.toLowerCase() === 'i') {
        e.preventDefault()
        if (e.repeat) return
        invert()
      }
      if (primary && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        selectAll()
      }
      if (e.key === 'Escape' && selected.length) {
        e.preventDefault()
        selectRows([])
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const entityKeys = useMemo(() => new Set(s.favorites.map(entityKey)), [s.favorites])
  function openTile(t: Entity, card: HTMLElement) {
    const station = t.source || 'NC',
      kind = t.kind + 'Id'
    if (externalTile(t))
      return send({ type: 'sourcePage', id: entityKey(t) })
    captureCover(card.querySelector<HTMLImageElement>('img'))
    void load(kind, t.id, 1, t.name, 'cover', station)
  }
  function savedKey(t: Entity | Track) {
    if (!saved || result?.kind !== 'saved') return
    return 'kind' in t ? resourceKey(t) : trackKey(t.id)
  }
  function favoriteMark(t: Entity | Track) {
    const key = savedKey(t)
    return key && s.favoriteMeta?.[key]?.pinned ? <FavoriteMark en={en} /> : null
  }
  function resourceActions(t: Entity | Track) {
    const key = savedKey(t)
    return (
      <>
        {key && <FavoritePinChoice favoriteKey={key} s={s} send={send} en={en} />}
        <ResourceActions item={t} jobs={s.jobs} en={en} send={send} open={open}
          comments={setComments} external={!('kind' in t) && playable(t.id)}
          biliDetails={result?.kind === 'biliInfoId'}
          visit={session.visit} />
      </>
    )
  }
  const list =
    result?.kind === 'saved'
      ? saved?saved.rows.flatMap(r=>r.entity?[r.entity]:[]):s.favorites
      : batched
        ? result?.items.slice(0, portions.limit)
        : result?.items
  const cards =
    list?.filter(
      (t) =>
        !currentEntity(result, t.source || 'NC', t.kind, t.id) &&
        matches(t.name + ' ' + t.by + ' ' + (t.source || 'NC') + ' ' + sourceName(t.source))
    ) || []
  const suggestionsOnly = !!result?.items.length && result.items.every((t) => t.suggestion)
  const moreAvailable = discoverMoreAvailable({
    batched,
    pending: portions.pending,
    canPage,
    more: result?.more,
    page: result?.page ?? 0,
    suggestionsOnly
  })
  const atEnd = discoverAtEnd({
    kind: result?.kind,
    moreAvailable,
    more: result?.more,
    suggestionsOnly,
    failed: result?.failed,
    incomplete: result?.incomplete,
    ncGap: !!result?.ncGap,
    pendingView: result?.pendingView,
    xmMissingUpdates: !!result?.xm?.missingUpdates,
    kgUnavailable: !!result?.kg?.unavailable,
    retryStatus: !!retryStatus,
    canPage,
    batches: result?.batches,
    visible: !!(ids.length || cards.length || result?.photos?.length || result?.xm?.subjects?.length || notes.visible)
  })
  const { featureRank, feature, collectionGrid } = discoverLayout({
    kind: result?.kind,
    source: result?.source,
    term: result?.term,
    filter,
    cards,
    // 空数组也代表结果已结束，保持原有合集页判定。
    ended: result?.ended !== undefined
  })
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
      facts={notes.facts}
      open={(kind, id, label) => {
        const artist = artistSection(kind).startsWith('artist')
        const replace = artist || kind === 'qqLists'
        void load(kind, id, 1, replace ? result.name : label, replace ? 'replace' : true, 'QQ')
      }}
    />
  )
  // 乐器页有播放操作，合集页没有。分类控件置于此可变高度行上方。
  const { heading, toolbar, videoActions, videoMode } = useCatalogueToolbar(props, session, setComments)
  return (
    <>
      <Layer portal>
        {comments && (
          <Comments
            commentOptions={s.prefs}
            track={comments}
            onAuthor={(a, origin)=>{
              captureCover(origin)
              setComments(undefined)
              void load('userId', a.id, 1, a.name, origin ? 'cover' : true, a.source, false, '', a)
            }}
            close={() => setComments(undefined)}
            en={en}
          />
        )}
      </Layer>
      {heading}
      {leaders.dialog}
      {videoMode ? videoActions : !sheetSection && toolbar}
      <ListViewport en={en} className="scroll catalogue-scroll" ref={view} aria-busy={loading || (!!openingId && !result)}
        data-switched={result?.detailCard ? '' : undefined}
        data-source-section={sourceRoot ? active : undefined}
        data-lookup={result?.ended && !entityPage ? result.kind : undefined}>
        <Reveal className="lookup-id-state" mode="overlay">
          {openingId && <IdFeedback request={openingId} en={en} loading={!result || loading}
            message={msg} retry={attempt} inspect={inspectEmpty} back={pop} />}
        </Reveal>
        {!openingId && (
          <CatalogueHeader s={s} send={send} en={en} session={session}>
            {artistView && kugouPanel}
            {artistView && qqPanel}
          </CatalogueHeader>
        )}
        <Reveal>
          {partialGallery && !msg && (
            <p className="lookup-notice" role="status">
              {result.kind === 'artistId'
                ? result.items.length
                  ? cn('仅列出合作记录中可核对的作品，完整片目暂不可用。', 'Only verified collaborations are shown. The full filmography is unavailable.')
                  : cn('已加载影人资料，完整片目暂不可用。', 'Profile loaded. The filmography is unavailable.')
                : result.photos?.length
                  ? result.kind === 'radioPostersId'
                    ? cn('仅显示影片主海报，完整海报集暂不可用。', 'Only the main poster is available.')
                    : cn('仅显示影片页公开的剧照，完整图集暂不可用。', 'Showing the stills preview. The full gallery is unavailable.')
                  : cn('已加载条目资料，豆瓣图集暂不可用。', 'Details loaded. The Douban gallery is unavailable.')}
              <button type="button" className="pill" disabled={loading}
                onClick={() => void load(result.kind, result.term, 1, result.name, false, result.source, true)}>
                {cn('重新加载', 'Reload')}
              </button>
            </p>
          )}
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
        {!openingId && result?.source === 'XM' && (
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
        {!openingId && !artistView && kugouPanel}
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
        {!openingId && result?.source === 'QI' && !loading && (
          <QiPanel
            kind={result.kind}
            term={result.term}
            en={en}
            open={(kind, id, label) => void load(kind, id, 1, label, true, 'QI')}
          />
        )}
        {!openingId && !artistView && qqPanel}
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
        {!!result?.photos?.length && (
          <Gallery
            key={result.source + result.kind + result.term}
            photos={result.photos}
            name={result.name}
            en={en}
            filter={filter}
          />
        )}
        {loading && !openingId && (!result || (result.pendingView && !detail && isRecommendation(result.kind))) && (
          <div aria-hidden className="album-skeletons">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        )}
        {result && (
          <DiscoverTiles
            keywords={keywords}
            showPlays={!result.ended || s.prefs.showSongPlays !== false}
            send={send}
            en={en}
            source={source}
            result={result}
            cards={cards}
            feature={feature}
            featureRank={featureRank}
            collectionGrid={collectionGrid}
            menu={tileMenu}
            detailCounts={detailCounts}
            tags={notes.tags}
            loadTag={(tag) => void load('byTag', tag, 1, tag, result.kind === 'byTag' ? 'replace' : true, result.source)}
            favoriteKeys={entityKeys}
            savedKey={savedKey}
            favoriteMark={favoriteMark}
            resourceActions={resourceActions}
            openTile={openTile}
            showLeaders={leaders.show}
          />
        )}
        {!!result && !openingId &&
          !loading &&
          !msg && !result.failed?.length &&
          !songsVisible?.length &&
          !cards.length &&
          !result.author?.local &&
          !result.bili &&
          !result.xm?.subjects?.length && !(result.kind === 'xmHome' && result.term === 'words') &&
          !result.kg?.excerpt?.length &&
          !result.kg?.collections?.length &&
          !notes.visible &&
          !result.photos?.length && !partialGallery &&
          (result.kind === 'saved' && saved ? saved.empty : (
            result.sourcesExcluded ? <ExcludedSearch s={s} send={send} en={en} /> : result.ended && !filter ? (
              <EmptyState
                icon={SearchX}
                title={cn('没有找到「' + result.term + '」', 'No matches for “' + result.term + '”')}
                description={cn('试试缩短关键词或切换其他音源。', 'Shorten the query or try another source.')}
              />
            ) : (
              <EmptyState
                icon={result.kind === 'userId' && !filter ? UserRoundX : SearchX}
                title={result.kind === 'userId' && !filter
                  ? cn('该用户暂无公开作品', 'No public works to display')
                  : cn('没有匹配的内容', 'No matching items')}
                description={result.kind === 'userId' && !filter
                  ? cn('可以切换其他分类，或稍后重新打开该用户页面。', 'Try another category or check this profile again later.')
                  : cn('试试缩短关键词、清除筛选，或切换其他音源。', 'Shorten the query, clear the filter, or try another source.')}
              />
            )
          ))}
        <CatalogueSongs s={s} send={send} en={en} open={open} session={session} keywords={keywords}
          favoriteMark={favoriteMark} resourceActions={resourceActions} />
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
              ((batched && portions.pending) || s.prefs.autoLoadNetworkPages) &&
              // 当前歌手整页可能均已保存，仍须允许访问下一位歌手，避免轮询整个曲库。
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
