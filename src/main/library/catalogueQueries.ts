import { ask } from '../decision'
import type { Local } from '../../shared/model'
import type { Library } from './library'
import { PlaylistSync } from './playlistSync'
import { favoriteIds } from '../../core/favorites'
import { catalogueIssue } from '../../services/online'
import { clearTagCache, cachedTagFeeds } from '../../services/catalogue/recommendationTags'
import { discover } from '../../services/catalogue/discover'
import { entityKey } from '../../shared/model'
import { installedSources } from '../../shared/sources'
import { MemoryRecords } from '../preferences/memoryRecords'
import { onListenerChange } from '../../services/integrations/sourceAccount'
import { clearWebsiteChannels, websiteChannel } from '../integrations/yinyuetaiWindow'
import { channelUrl } from '../../shared/yinyuetai'
import { sourceAdapter } from '../../services/sources/registry'
import type { PlaylistInfo } from '../../shared/playlist'
import { favoritePlaylistTag, localVideoFeed } from '../../shared/recommendations'
import { previewPage } from '../../services/catalogue/songFields'
import { QueryCache, SharedPages } from '../preferences/queryCache'

// 账号变更、缓存清理和退出共用请求失效逻辑。启动时曲库尚未载入，仅本地收藏请求读取它。
export function createCatalogueQueries(library: () => Library) {
  type PageResult = Awaited<ReturnType<typeof discover>>
  const summaryCache = new QueryCache<PlaylistInfo>(96, 4 * 1024 * 1024)
  let summaryTask: { key: string; control: AbortController } | undefined
  const browseCache = new QueryCache<PageResult>(30, 12 * 1024 * 1024)
  const pages = new SharedPages<PageResult>()
  const playlistSync = new PlaylistSync(
    (origin, page, signal) => discover('playlistId', origin.id, page, signal, origin.source),
    ask
  )
  let catalogueEpoch = 0
  function invalidateRequests() {
    playlistSync.cancel()
    catalogueEpoch++
    pages.clear()
    summaryTask?.control.abort()
  }
  const unsubscribeSession = onListenerChange(() => {
    invalidateRequests()
    browseCache.clear()
    summaryCache.clear()
  })
  const memoryRecords = new MemoryRecords(browseCache, summaryCache)
  async function browse(
    kind: Parameters<typeof discover>[0],
    term: string,
    page: number,
    signal: AbortSignal,
    source = 'NC',
    force = false,
    category = '',
    preview?: (songs: Local[], page: Awaited<ReturnType<typeof discover>>) => void
  ) {
    signal.throwIfAborted()
    // 仅指定来源的明确请求可用当前本地收藏。编辑后公共页面缓存中的对应结果须立即失效。
    if (kind === 'mvTop' && localVideoFeed(term)) {
      const lib = library()
      const s = lib.s
      const feed = sourceAdapter(source)?.favoriteVideos
      if (!feed) throw Error('catalog-restricted')
      function* saved() {
        for (const id of favoriteIds(s)) {
          const track = lib.data[id]
          if (track?.source === source && track.video) yield track
        }
      }
      const playlists =
        term === favoritePlaylistTag
          ? s.favorites.filter((t) => t.source === source && t.kind === 'playlist').map((t) => t.id)
          : undefined
      return feed(saved(), page, signal, playlists).catch((e) => {
        throw Error('catalog-' + catalogueIssue(source, e, signal.aborted))
      })
    }
    const key = JSON.stringify([source, kind, term, page, category])
    const epoch = catalogueEpoch
    if (force) {
      browseCache.delete(key)
      pages.cancel(key)
    }
    const hit = browseCache.get(key)
    const ttl = source === 'XM' && (kind === 'xmFm' || term.startsWith('fm_')) ? 30000 : 120000
    if (hit && Date.now() - hit.time < ttl) return hit.value
    const read = async (request = signal) => {
      if (source === 'YY' && kind === 'recommended' && channelUrl(term)) {
        const feed = sourceAdapter(source)?.websitePlaylists
        if (!feed) throw Error('source')
        const ids = await websiteChannel(term, request, force && page === 1)
        return feed(page, request, ids)
      }
      return discover(kind, term, page, request, source, force, category)
    }
    const value = await (
      preview
        ? previewPage(
            signal,
            () => read(),
            (songs, page) => {
              if (epoch === catalogueEpoch) preview(songs, page)
            }
          )
        : pages.read(key, signal, read)
    ).catch((e) => {
      throw Error('catalog-' + catalogueIssue(source, e, signal.aborted))
    })
    signal.throwIfAborted()
    if (epoch !== catalogueEpoch) throw Error('catalog-cancelled')
    if (source === 'KW' && kind === 'artistId' && page === 1) {
      // 新榜单替换上次访问的分页缓存。
      const prefix = JSON.stringify([source, kind, term]).slice(0, -1) + ','
      for (const stored of browseCache.keys()) if (stored.startsWith(prefix)) browseCache.delete(stored)
    }
    if (
      !signal.aborted &&
      // RSS 的两种顺序和全部页共用一个快照，逐页过期可能混合版本或保留不完整的统计响应。
      !(source === 'XM' && value.xm?.feedCount != null) &&
      !value.failed?.length &&
      !value.ncGap &&
      (value.items.length ||
        value.songs.length ||
        value.bili?.chart?.length ||
        value.kg?.excerpt?.length ||
        value.notes?.length ||
        value.photos?.length ||
        (kind === 'comments' && value.total !== undefined))
    ) {
      browseCache.set(key, { time: Date.now(), value })
    }
    return value
  }
  // 菜单和对话框可能请求同一页，重开对话框补足批次时也可能请求相同下一页。查询条件包含顺序和游标。
  function commentPage(source: string, term: string, page: number) {
    return browse('comments', term, page, AbortSignal.timeout(6500), source)
  }

  function recentSummary(key: string) {
    const hit = summaryCache.get(key)
    return hit && Date.now() - hit.time < 120000 ? hit.value : undefined
  }
  function cacheSummary(value: PlaylistInfo) {
    const key = entityKey(value.item)
    summaryCache.set(key, { time: Date.now(), value })
  }

  function cancelSummary(key?: string) {
    if (key === undefined || summaryTask?.key === key) summaryTask?.control.abort()
  }

  function beginSummary(key: string) {
    const control = new AbortController()
    summaryTask = { key, control }
    return control
  }

  function finishSummary(control: AbortController) {
    if (summaryTask?.control === control) summaryTask = undefined
  }

  function queryCounts() {
    return { browse: browseCache.size, details: summaryCache.size, tags: cachedTagFeeds() }
  }
  function clearQueries() {
    const counts = queryCounts()
    clearTagCache()
    invalidateRequests()
    summaryCache.clear()
    browseCache.clear()
    clearWebsiteChannels()
    for (const id of installedSources) sourceAdapter(id)?.clearCatalogue?.()
    return counts.browse + counts.details + counts.tags
  }

  return {
    browse,
    commentPage,
    playlistSync,
    browseCache,
    summaryCache,
    memoryRecords,
    invalidateRequests,
    recentSummary,
    cacheSummary,
    beginSummary,
    finishSummary,
    cancelSummary,
    queryCounts,
    clearQueries,
    dispose() {
      unsubscribeSession()
      invalidateRequests()
    }
  }
}

export type CatalogueQueries = ReturnType<typeof createCatalogueQueries>
