import type { Bridge } from '../../../../shared/model'
import type { SearchPage } from '../../../../shared/lookup'
import { localVideoFeed } from '../../../../shared/recommendations'
import { appendPage, missedPages } from '../../../../core/appendPage'
import { entityKey } from '../../../../shared/model'
import { anotherPage, repeatedSites } from '../../../../shared/lookup'
import { type Result } from './catalogueResult'

// 仅合并同一份目录。榜期或游标类型变化时由会话重新读取第一页。
export function appendCatalogue(
  current: Result,
  r: Awaited<ReturnType<Bridge['discover']>>,
  data: SearchPage | undefined,
  batches: number | undefined,
  y: number
): Result | undefined {
  const { kind, term, source } = current
  const page = current.page + 1
  const ended = data ? repeatedSites([...current.items, ...current.songs], data) : undefined
  if (r.failed?.length && !r.items.length && !r.songs.length && !r.photos?.length && !r.notes?.length)
    throw Error('unavailable')
  // 音源在跨页间恢复时不能混用两套游标。
  if (kind === 'xmLatest' && !!current.xm?.latestByAlbum !== !!r.xm?.latestByAlbum) {
    return
  }
  const previousPeriod = current.songs[0]?.chart?.period
  const period = r.songs[0]?.chart?.period
  if (previousPeriod && period && previousPeriod !== period) {
    return
  }
  const items = appendPage(current.items, r.items, entityKey)
  // 歌单有序，相邻页相同编号可能对应不同位置。
  const songs =
    (kind === 'albumId' || kind === 'playlistId') &&
    r.songs.length &&
    (r.total != null || current.total != null || (kind === 'playlistId' && source === 'YY'))
      ? [...current.songs, ...r.songs]
      : appendPage(current.songs, r.songs, (t) => t.id)
  const photos = r.photos ? appendPage(current.photos || [], r.photos, (t) => t.src) : current.photos
  const notes = r.notes ? appendPage(current.notes || [], r.notes, (t) => t) : current.notes
  const subjects = r.xm?.subjects && appendPage(current.xm?.subjects || [], r.xm.subjects, t => t.id)
  const added =
    (subjects?.length || 0) > (current.xm?.subjects?.length || 0) ||
    !!r.kg?.unavailable ||
    items !== current.items ||
    songs !== current.songs ||
    (photos?.length || 0) > (current.photos?.length || 0) ||
    (notes?.length || 0) > (current.notes?.length || 0)
  const pending = missedPages(current.pending, page, r.failed)
  return {
    ...current,
    xm: subjects ? { ...current.xm, subjects } : current.xm?.latestByAlbum
      ? { ...current.xm, missingUpdates: (current.xm.missingUpdates || 0) + (r.xm?.missingUpdates || 0) }
      : current.xm,
    kg: r.kg?.unavailable
      ? {
          ...current.kg,
          unavailable: (current.kg?.unavailable || 0) + r.kg.unavailable,
          unavailablePositions: [
            ...(current.kg?.unavailablePositions || []),
            ...(r.kg.unavailablePositions || [])
          ]
        }
      : current.kg,
    bili: 'bili' in r && r.bili ? r.bili : current.bili,
    ncGap: r.ncGap ? {
      positions: [...(current.ncGap?.positions || []), ...r.ncGap.positions],
      unlisted: r.ncGap.unlisted
    } : current.ncGap,
    issues: data ? { ...current.issues, ...data.issues } : current.issues,
    ended,
    batches,
    deferFill: false,
    items,
    songs,
    photos,
    notes,
    emptyPages: added ? 0 : (current.emptyPages || 0) + 1,
    more:
      (data && ended ? anotherPage(data,ended) : r.more !== false) &&
      (added ||
        (source === 'YY' && localVideoFeed(term) && r.more === true) ||
        !!(
          r.more &&
          !current.emptyPages &&
          !r.items.length &&
          !r.songs.length &&
          !r.photos?.length &&
          !r.notes?.length
        )),
    total: r.total ?? current.total,
    pending,
    failed: Object.keys(pending),
    categories: r.categories?.length ? r.categories : current.categories,
    page,
    y
  }
}
