import { Fragment, type ReactNode } from 'react'
import { highlightKeywords } from '../../ui/searchHighlight'
import { ArrowUpRight } from 'lucide-react'
import type { Entity } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { largeCover, tileCover } from '../../../../shared/picture'
import { localizedCount } from '../../../../shared/playCount'
import { directoryKind } from '../../../../shared/directoryDownload'
import { sourceName, supports } from '../../../../shared/catalogue'
import { entityKey } from '../../../../shared/model'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { Icon } from '../../ui/Controls'
import { Btn } from '../../ui/Btn'
import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { TileButton } from './TileButton'
import { DownloadAll } from '../tracks/DownloadAll'
import { externalTile, type Result } from './catalogueResult'
import { revealResultsOnJump } from './revealResults'

type DiscoverTilesProps = {
  keywords?: readonly string[]
  showPlays: boolean
  send: Shared['send']
  en: boolean
  source: string
  result: Pick<Result, 'kind' | 'ended'>
  cards: readonly Entity[]
  feature: boolean
  featureRank: boolean
  collectionGrid: boolean
  menu: ReturnType<typeof useItemMenu>
  detailCounts: { current: Map<string, number> }
  tags: readonly string[]
  loadTag: (tag: string) => void
  favoriteKeys: ReadonlySet<string>
  savedKey: (item: Entity) => string | undefined
  favoriteMark: (item: Entity) => ReactNode
  resourceActions: (item: Entity) => ReactNode
  openTile: (item: Entity, card: HTMLElement) => void
  showLeaders: (item: Entity) => void
}

/** 渲染目录卡片和卡片操作，页面入口只负责请求状态和面板编排。 */
export function DiscoverTiles({
  keywords,
  showPlays,
  send,
  en,
  source,
  result,
  cards,
  feature,
  featureRank,
  collectionGrid,
  menu,
  detailCounts,
  tags,
  loadTag,
  favoriteKeys,
  savedKey,
  favoriteMark,
  resourceActions,
  openTile,
  showLeaders
}: DiscoverTilesProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  return (
    <div ref={revealResultsOnJump} className={'tiles' + (collectionGrid ? ' collection-grid' : '') + (feature ? ' featured-grid' : '')}>
      {tags.map((tag) => (
        <button className="pill" key={tag} onClick={() => loadTag(tag)}>{tag}</button>
      ))}
      {cards.map((t, index) => {
        const key = entityKey(t)
        const favorite = favoriteKeys.has(key)
        const favoriteTitle = favorite ? cn('取消收藏', 'Remove favorite') : cn('收藏资源', 'Favorite')
        const toggleFavorite = () => send({ type: 'favorite', key })
        const hero = feature && index < 3
        // 聚合榜单同一行可含不同音源。
        const top = hero && t.kind === 'rank' && supports(t.source || 'NC', 'rankId')
        const previewLabel = cn('查看榜单前三名', 'View top 3')
        const art = t.image || result.kind === 'saved' ? 'light://art/tile-' + key : undefined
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
          (result.kind === 'saved' || source === 'ALL' || t.source !== source || !t.by || t.kind === 'user' || t.kind === 'artist') && sourceName(t.source),
          t.catalogueMatch && cn('目录匹配', 'Catalogue match'),
          t.suggestion && cn('搜索建议', 'Suggestion'),
          t.trackCount != null && (t.kind === 'radio' || result.kind === 'qqShowSearch'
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
        ].filter(Boolean).join(' · ')
        return (
          <Fragment key={key}>
            {feature && index === 3 && (
              <h2 className="other-charts">
                <Icon name="moreCharts" size={17} />
                {featureRank ? cn('更多榜单', 'More charts') : cn('更多推荐', 'More recommendations')}
              </h2>
            )}
            <div
              {...menu.bind(key)}
              className={'tile' + (hero ? ' chart-feature' : '')}
              data-result-id={key}
              data-favorite-key={savedKey(t)}
              data-favorite-kind={result.kind === 'saved' ? t.kind : undefined}
            >
              <TileButton
                en={en}
                imageKey={key}
                entityKind={t.kind}
                cover={url}
                open={(origin) => openTile(t, origin)}
                play={playAll}
                title={<>{favoriteMark(t)}{highlightKeywords(t.name, keywords)}</>}
                subtitle={keywords?.length && t.by ? (
                  <>{subtitle.slice(0, -t.by.length)}{highlightKeywords(t.by, keywords)}</>
                ) : subtitle}
                plays={showPlays ? detailCounts.current.get(key) ?? t.plays : undefined}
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
                      ].filter(Boolean).join(' · ')
                    : [t.name, subtitle].filter(Boolean).join(' · ')
                }
                before={hero && (
                  <span
                    className="chart-wash"
                    aria-hidden
                    style={{ backgroundImage: 'url(' + JSON.stringify(url) + ')' }}
                  />
                )}
                overlay={result.ended && external && (
                  <span className="lookup-external" data-tip={cn('在来源网站打开', 'Open source website')}>
                    <ArrowUpRight size={16} aria-label={cn('外部链接', 'External link')} />
                  </span>
                )}
                after={hero && !top && <ArrowUpRight size={18} aria-hidden />}
              />
              {top && (
                <button className="pill chart-preview-link" type="button" aria-haspopup="dialog"
                  aria-label={previewLabel + ' · ' + t.name} data-tip={previewLabel}
                  onClick={() => showLeaders(t)}>
                  <Icon name="chartLeaders" size={16} />
                  {cn('前三名', 'Top 3')}
                </button>
              )}
              {menu.render(key, t.name, (row) => (
                <>
                  {top && <Choice icon="chartLeaders" click={() => showLeaders(t)}>{previewLabel}</Choice>}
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
                  <Choice icon={favorite ? 'selectionUnlike' : 'favorite'}
                    click={toggleFavorite}>
                    {favoriteTitle}
                  </Choice>
                </>
              ))}
              <button className="btn resource-more" {...menu.trigger(key)}
                aria-label={cn('更多操作', 'More actions')} data-tip={cn('更多操作', 'More actions')}>
                <Icon name="entityActions" />
              </button>
              <Btn
                pressed={favorite}
                title={favoriteTitle}
                click={toggleFavorite}
              >
                <Icon name={favorite ? 'favorited' : 'favorite'} />
              </Btn>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}
