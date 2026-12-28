import { selectedTextIn } from '../../ui/textSelection'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { listDelete, pickRows, rowDestination } from '../../ui/listKeys'
import { blockedShortcut } from '../../../../shared/keys'
import { chartRanks, leaderRank } from '../../../../shared/chartLeaders'
import { VideoPoster } from './VideoPoster'
import { supportsSheets } from '../../../../shared/sheets'
import { Icon } from '../../ui/Controls'
import { Fragment, useMemo } from 'react'
import type { LyricHit, Track } from '../../../../shared/model'
import { TrackCells, TrackHeading } from '../tracks/TrackRow'
import { mediaTitle } from '../tracks/mediaTitle'
import { supports, sourceName } from '../../../../shared/catalogue'
import { SelectionDownloads } from '../tracks/TrackShortcuts'
import { TrackLinks } from '../tracks/TrackLinks'
import { Choice, PopupMenu, Submenu } from '../../ui/Popups'
import { menuTrigger } from '../../ui/useItemMenu'
import { Btn } from '../../ui/Btn'
import type { StationProps } from './catalogueResult'
import type { CatalogueSession } from './useCatalogueSession'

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

type Props = Pick<StationProps, 's' | 'send' | 'en' | 'open'> & {
  session: CatalogueSession
  favoriteMark: (item: Track) => React.ReactNode
  resourceActions: (item: Track) => React.ReactNode
}

export function CatalogueSongs({ s, send, en, open, session, favoriteMark, resourceActions }: Props) {
  const cn = (a: string, b: string) => (en ? b : a)
  const { result, visit, nav: { inDiscover }, header: { rankId } } = session
  const {
    selected, selectRows, anchor, context, showContext, rowMenu, currentRow, invert,
    lyricSearch, hasVideo, showPlays, ids, batch, allLiked, favorites, resultPositions, songsVisible,
    playable, playableBatch, play, chartRow, playingId
  } = session.tracks
  const positions = useMemo(() => {
    if (!result || result.source === 'ALL') return
    const chartTab = result.kind === 'hotSongs' && supports(result.source, 'rankId') ||
      result.source === 'KW' && result.kind === 'new'
    if (!rankId && !chartTab && !['rising', 'userWeekId', 'userAllId'].includes(result.kind)) return
    return chartRanks(result.songs.map((song) => song.chart?.rank),
      result.ncGap?.positions ?? result.kg?.unavailablePositions)
  }, [rankId, result])
  const queueNext = s.prefs.queuePlacement === 'insert'
  return (
    <>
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
            <><button role="menuitem" onClick={invert}>
              <Icon name="invertSelection" />{cn('反选当前列表','Invert selection')}
            </button>{resourceActions(currentRow)}</>
          ) : (
            <SelectionDownloads s={s} en={en} send={send} ids={batch} name={result?.name} />
          )}
        </PopupMenu>
      )}
      <div className={hasVideo ? 'video-grid' : 'song-results'}>
        {!hasVideo && !!songsVisible?.length && <TrackHeading en={en} showPlays={showPlays} extra />}
        {songsVisible?.map((t, i) => {
          // 合并列表共用一个顺序，即使各音源均返回各自前三名。
          const original = resultPositions[i] ?? i
          const rowTitle = mediaTitle(t.title, en, t.video)
          const videoSource = t.video && result?.ended
            ? sourceName(t.source) + (t.catalogueMatch ? cn(' · 目录匹配', ' · Catalogue match') : '')
            : ''
          const rank = inDiscover && result?.source === 'ALL' ? undefined : positions?.[original] ?? t.chart?.rank
          // 仅榜单展示领奖台，推荐列表筛选后的序号不表示排名。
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
                navigate={visit}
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
                      navigate={visit}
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
    </>
  )
}
