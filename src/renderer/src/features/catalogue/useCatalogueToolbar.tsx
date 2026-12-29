import { AccountLink } from '../accounts/AccountNavigation'
import { Reveal } from '../../ui/Disclosure'
import { LookupSummary, ResultBack } from './LookupSummary'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { RecommendationChoices } from './RecommendationChoices'
import { favoritePlaylistTag, favoriteVideoTag, isRecommendation, recommendationTags } from '../../../../shared/recommendations'
import { Icon } from '../../ui/Controls'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, LoaderCircle } from 'lucide-react'
import type { Entity } from '../../../../shared/model'
import { sourceIcon } from '../tracks/TrackBadges'
import { installedSources } from '../../../../shared/sources'
import { sourceName } from '../../../../shared/catalogue'
import { entityKey } from '../../../../shared/model'
import { canComment, type CommentTarget } from '../../../../shared/comments'
import { api } from '../../audio/audio'
import { SourcePicker, idTypeLabels } from './SearchTypes'
import { DownloadAll } from '../tracks/DownloadAll'
import { Choice, MenuButton } from '../../ui/Popups'
import { Btn } from '../../ui/Btn'
import type { StationProps } from './catalogueResult'
import type { CatalogueSession } from './useCatalogueSession'

const noSelection: string[] = []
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

export function useCatalogueToolbar(
  props: StationProps,
  session: CatalogueSession,
  setComments: (value: CommentTarget | undefined) => void
) {
  const { s, en, send, saved, request, source, changeSource, memoryScope } = props
  const { result, loading, msg, retryStatus, load, retrySite, attempt, pop, view } = session
  const { selected, selectRows, batch, anchor, ids, allLiked, playableBatch, canPlay, downloadable } = session.tracks
  const { detail, entityPage, openingId, pageTitle } = session.header
  const { section, station, active, kinds, sourceRoot, available, choose, tagRefresh, reloadTags, inDiscover } = session.nav
  const { filterOpen, filter, toggleFilter, filterBy, filterInput, openFilter } = session.search
  const { canPage } = session
  const cn = (a: string, b: string) => (en ? b : a)
  const [feed, setFeed] = useState<{ kind: string; source: string; tags: string[]; failed: string[] }>()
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
          else openFilter()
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
            e.currentTarget.parentElement?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus()
            closeFilter()
          }
        }}
        onBlur={() => {
          if (!filter) toggleFilter(false)
        }}
      />
      <FieldClear
        visible={!!filter}
        label={cn('清空页内筛选', 'Clear page filter')}
        onClear={() => {
          toggleFilter(true)
          filterBy('')
        }}
      />
    </div>
  )
  const heading = (
    <>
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
  // 加载和详情使用相同的根节点及返回键，内容到达时保留键盘焦点。
  const toolbar = openingId ? (
    <div className="row discoveryTitle entity-detail">
      <ResultBack back={pop} en={en} autoFocus />
      <strong>{idTypeLabels(en)[openingId.kind]}</strong>
    </div>
  ) : (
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

  return {
    heading, toolbar,
    videoActions: videoTools?.(selected.length ? batch : noSelection, selectionActions, clearVideoSelection),
    videoMode: !!videoTools
  }
}
