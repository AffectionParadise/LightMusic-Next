import { currentChartRow } from '../../../../shared/chartLeaders'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CatalogueTrack } from '../../../../shared/model'
import { visiblePlays } from '../tracks/TrackRow'
import { canAttemptPlayback } from '../../../../shared/sources'
import { canRequestDownload } from '../../../../shared/download'
import { sourceName } from '../../../../shared/catalogue'
import { active as activeTrack } from '../../../../shared/model'
import type { MenuAnchor } from '../../ui/Popups'
import { favoritePlayable } from '../../../../core/favorites'
import { restoreCatalogueSelection, type Result, type StationProps } from './catalogueResult'
import { visibleTrackIndices } from '../tracks/trackSelection'

type Input = Pick<StationProps, 's' | 'saved' | 'playingPage' | 'send'> & {
  result?: Result
  filter: string
  appended: React.RefObject<Result | undefined>
  restoring: React.RefObject<Result | undefined>
  limit?: number
}

export function useCatalogueTracks({
  s, saved, send, playingPage, result, filter, appended, restoring, limit
}: Input) {
  const [selected, selectRows] = useState<number[]>([])
  const [context, showContext] = useState<{ index: number; id: string; anchor: MenuAnchor }>()
  const anchor = useRef(0)
  const matches = (text: string) => text.toLowerCase().includes(filter.toLowerCase())
  const liked = s.lists.find((l) => l.id === 'liked')
  const savedVideos =
    result?.kind === 'saved' && (!saved || saved.kind === 'mv')
      ? saved?saved.rows.flatMap(r=>r.track?[r.track]:[]):(liked?.ids ?? []).map((id) => s.tracks[id]).filter((t) => t?.video)
      : []
  const lyricSearch = result?.kind === 'lyricSearch'
  const resultSongs: CatalogueTrack[] | undefined =
    result?.kind === 'saved' ? savedVideos : limit != null ? result?.songs.slice(0, limit) : result?.songs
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
  // 置顶和排序可能在数量不变时替换所选位置的条目。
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
    const restored = restoreCatalogueSelection(ids, picked, late ? anchor.current : snapshot?.rangeStart)
    selectRows(restored.selected)
    showContext(undefined)
    anchor.current = restored.anchor
  }, [result, filter, savedOrder])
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

  function invert() {
    selectRows(visibleTrackIndices(ids.length, selected))
  }
  function selectAll() {
    selectRows(visibleTrackIndices(ids.length))
  }
  return {
    selected, selectRows, anchor, context, showContext, rowMenu, currentRow, invert, selectAll,
    lyricSearch, hasVideo, showPlays, ids, batch, allLiked, favorites, resultPositions, songsVisible,
    playable, playableBatch, canPlay, downloadable, play, chartRow, playingId
  }
}
