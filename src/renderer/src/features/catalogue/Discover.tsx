import { ListViewport } from '../../ui/ListViewport'
import { recall, remember as saveView } from '../../ui/browseMemory'
import { largeCover, tileCover } from '../../../../shared/picture'
import { Reveal } from '../../ui/Disclosure'
import { TileButton } from './TileButton'
import { listPrimary } from '../../ui/listKeys'
import { blockedShortcut, editingShortcut } from '../../../../shared/keys'
import { ResourceMenu } from '../../ui/ResourceTools'
import { BiliPanel } from './BiliPanel'
import { useChartPreview } from './ChartLeaders'
import { localizedCount } from '../../../../shared/playCount'
import { QqPanel } from './QqPanel'
import { QiPanel } from './QiPanel'
import { Gallery } from './Gallery'
import { XmPanel } from './XmPanel'
import { sourceSectionOwner } from '../../../../shared/sourceSections'
import { localVideoFeed, isRecommendation } from '../../../../shared/recommendations'
import { supportsSheets } from '../../../../shared/sheets'
import { Icon } from '../../ui/Controls'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { Entity, Track } from '../../../../shared/model'
import { currentEntity } from '../../../../shared/profiles'
import { installedSources, sourceManifest } from '../../../../shared/sources'
import { directoryKind } from '../../../../shared/directoryDownload'
import { supports, sourceName, sourcesFor } from '../../../../shared/catalogue'
import { active as activeTrack, entityKey } from '../../../../shared/model'
import { KugouPanel } from './KugouPanel'
import { relatedTerm, songVideoTerm, videoParent } from '../../../../shared/related'
import { canComment, type CommentTarget } from '../../../../shared/comments'
import { Comments } from '../comments/Comments'
import { CommentMenuItem } from '../comments/CommentMenuItem'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackShortcuts } from '../tracks/TrackShortcuts'
import { Choice, Layer } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { Btn } from '../../ui/Btn'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { FavoriteMark, FavoritePinChoice } from '../library/Favorites'
import { resourceKey, trackKey } from '../../../../core/favorites'
import { artistSection, externalTile, type DiscoverProps, type StationProps } from './catalogueResult'
import { CatalogueHeader } from './CatalogueHeader'
import { CatalogueSongs } from './CatalogueSongs'
import { useCatalogueToolbar } from './useCatalogueToolbar'
import { useCatalogueSession } from './useCatalogueSession'
import { IdFeedback } from './IdFeedback'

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
  const matches = (text: string) => text.toLowerCase().includes(filter.toLowerCase())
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
  const entityKeys=useMemo(()=>new Set(s.favorites.map(entityKey)),[s.favorites])
  function favorite(t: Entity) {
    return entityKeys.has(entityKey(t))
  }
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
        ? result?.items.slice(0, portions.limit)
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
    (result && canPage && result.more !== false && result.page < 500 && !suggestionsOnly)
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
  // 筛选移除前三个推荐项后普通行仍对齐。
  const collectionGrid = feature || collectionFeed || (result?.ended && collectionKinds.includes(result.kind))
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
  // 乐器页有播放操作，合集页没有。分类控件置于此可变高度行上方。
  const { heading, toolbar, videoActions, videoMode } = useCatalogueToolbar(props, session, setComments)
  return (
    <>
      <Layer portal>
        {comments && (
          <Comments
            pageSize={s.prefs.commentPageSize}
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
            // 聚合榜单同一行可含不同音源。
            const top = hero && t.kind === 'rank' && supports(t.source || 'NC', 'rankId')
            const previewLabel = cn('查看榜单前三名', 'View top 3')
            const art = t.image || result?.kind === 'saved' ? 'light://art/tile-' + key : undefined
            const url = (hero && t.kind !== 'user' ? largeCover(art) : tileCover(art)) || fallback
            const number = (n: number) => localizedCount(n, en)
            const external = externalTile(t)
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
          !result.notes?.some(matches) &&
          !result.photos?.length && !partialGallery &&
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
        <CatalogueSongs s={s} send={send} en={en} open={open} session={session}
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
