import { withAccountReads } from '../../services/integrations/accountReads'
import { rememberSearch, searchHistoryTicket } from '../../core/browseMemory'
import { privateMode } from '../../shared/playHistory'
import type { MainWindowFor } from './mainWindow'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { active } from '../../shared/model'
import type { Local } from '../../shared/model'
import { sections } from '../../core/behavior'
import { type Library, publicInfo } from '../library/library'
import { tagOptions } from '../../services/catalogue/recommendationTags'
import { kinds } from '../../services/catalogue/discover'
import { accountComments } from '../integrations/accountComments'
import { canComment, commentSource, commentTerm } from '../../shared/comments'
import { entityKey, type Entity } from '../../shared/model'
import { chartPreviewRows, chartRanks, leaderRank, type ChartPreview } from '../../shared/chartLeaders'
import { installedSources, sourceManifest } from '../../shared/sources'
import { listener } from '../../services/integrations/sourceAccount'
import { validPlaylistId, type PlaylistInfo } from '../../shared/playlist'
import { validUserId } from '../../shared/user'
import { userInfo } from '../../services/catalogue/userInfo'
import { programInput, programLink, validRadioId } from '../../shared/radio'
import { radioInfo } from '../../services/catalogue/radioInfo'
import { artistInfo } from '../../services/catalogue/artistInfo'
import { isMusicHall } from '../../shared/recommendations'
import { validArtistId } from '../../shared/artist'
import { playlistInfo } from '../../services/catalogue/playlistInfo'
import type { CatalogueQueries } from '../library/catalogueQueries'
import type { CatalogueView } from '../library/catalogueView'

export function connectCatalogue(
  windowFor: MainWindowFor,
  lib: Library,
  queries: CatalogueQueries,
  view: CatalogueView,
  actions: {
    putSongs: (tracks: Local[]) => void
    refresh: () => void
    isMini: (event: IpcMainInvokeEvent) => boolean
  }
) {
  const s = lib.s
  const { putSongs, refresh, isMini } = actions
  const { browse, commentPage, recentSummary, cacheSummary, beginSummary, finishSummary, cancelSummary } =
    queries
  const { entities, galleryPages, prepareAvatars, commentAuthors, cover, catalogueCard, catalogueSummary } =
    view
  let chartPreview: { key: string; task: AbortController } | undefined
  let catalogueQuery: AbortController | undefined,
    creditQuery: AbortController | undefined,
    videoQuery: AbortController | undefined

  ipcMain.handle('recommendation-tags', (e, kind, source, force) => {
    if (!windowFor(e)) throw Error('窗口不可用')
    return tagOptions(
      z.enum(kinds).parse(kind),
      z.enum(['ALL', ...installedSources]).parse(source),
      force === true
    )
  })
  // 合集信息与曲目列表独立请求、重试，各自管理生命周期。
  for (const detailKind of ['playlist', 'artist', 'radio', 'user', 'rank'] as const) {
    ipcMain.on('cancel-' + detailKind + '-info', (e, source, id) => {
      if (!windowFor(e) || typeof source !== 'string' || typeof id !== 'string') return
      cancelSummary(entityKey({ kind: detailKind, source, id }))
    })
    ipcMain.handle(detailKind + '-info', async (e, source, id, force = false) => {
      const owner = windowFor(e)
      if (
        !owner ||
        typeof source !== 'string' ||
        typeof id !== 'string' ||
        typeof force !== 'boolean' ||
        !(detailKind === 'rank'
          ? /^[\w-]{1,120}$/.test(id) && sourceManifest(source)?.browse.includes('rank')
          : detailKind === 'user'
            ? validUserId(source, id)
            : detailKind === 'artist'
              ? validArtistId(source, id) && source !== 'DB'
              : detailKind === 'radio'
                ? source !== 'DB' && validRadioId(source, id)
                : validPlaylistId(source, id))
      )
        throw Error('invalid ' + detailKind)
      const key = entityKey({ kind: detailKind, source, id })
      cancelSummary()
      const previous =
        entities.get(key) || s.favorites.find((item) => entityKey(item) === key) || commentAuthors.get(key)
      const hit = !force && recentSummary(key)
      if (hit) return catalogueSummary(hit, previous)
      const control = beginSummary(key)
      const signal = AbortSignal.any([control.signal, AbortSignal.timeout(9000)])
      try {
        if (detailKind === 'rank') {
          // 多数来源仅在目录发布榜单元数据。
          const item =
            // 按编号打开详情时，首屏占位卡只有编号，仍需从目录取得真正的榜单名和说明。
            (!force && previous?.name && previous.name !== id && previous) ||
            (await browse('rank', '', 1, signal, source, force)).items.find(
              (entry) => entry.kind === 'rank' && entityKey(entry) === key
            )
          signal.throwIfAborted()
          if (windowFor(e) !== owner) return
          if (!item) return previous ? { item: previous, tags: [], partial: true } : undefined
          return catalogueSummary({ item, tags: [], tracks: item.trackCount }, previous)
        }
        const value = await withAccountReads(source, () =>
          detailKind === 'user'
            ? userInfo(source, id, signal, previous)
            : detailKind === 'artist'
              ? artistInfo(source, id, signal)
              : detailKind === 'radio'
                ? radioInfo(source, id, signal)
                : playlistInfo(source, id, signal, true)
        )
        signal.throwIfAborted()
        if (windowFor(e) !== owner) return
        cacheSummary(value)
        return catalogueSummary(value, previous)
      } catch {
        if (control.signal.aborted || windowFor(e) !== owner || !previous) return
        cover(previous)
        return { item: previous, tags: [], partial: true }
      } finally {
        finishSummary(control)
      }
    })
  }
  // 取消预览与后方目录滚动相互独立。
  ipcMain.on('cancel-chart-leaders', (e, key) => {
    if (windowFor(e) && chartPreview && chartPreview.key === key) chartPreview.task.abort()
  })
  ipcMain.handle('chart-leaders', async (e, rawKey, retry): Promise<ChartPreview> => {
    const owner = windowFor(e)
    if (!owner || typeof retry !== 'boolean') throw Error('window')
    const key = z.string().min(1).max(240).parse(rawKey)
    const item = entities.get(key) ?? s.favorites.find((t) => entityKey(t) === key)
    if (!item || item.kind !== 'rank' || item.id.length > 200) throw Error('chart')
    const source = z.enum(installedSources).parse(item.source || 'NC')
    if (!sourceManifest(source)?.browse.includes('rankId')) throw Error('source')
    chartPreview?.task.abort()
    const task = new AbortController()
    chartPreview = { key, task }
    const signal = AbortSignal.any([task.signal, AbortSignal.timeout(15000)])
    try {
      const data = await browse('rankId', item.id, 1, signal, source, retry)
      signal.throwIfAborted()
      if (windowFor(e) !== owner) throw Error('window')
      if (data.bili?.chart?.length)
        return chartPreviewRows(
          data.bili.chart
            .filter((t) => leaderRank(t.rank))
            .slice(0, 3)
            .map((video) => ({ rank: video.rank, title: video.title, by: video.singer, video })),
          data.bili.chart.length
        )
      if (data.kg?.excerpt?.length)
        return chartPreviewRows(
          data.kg.excerpt
            .filter((t) => leaderRank(t.rank))
            .slice(0, 3)
            .map((t) => ({ rank: t.rank, title: t.name, by: t.by })),
          data.kg.excerpt.length
        )
      if (data.failed?.length && !data.songs.length && !data.items.length) throw Error('unavailable')
      if (!data.songs.length && data.items.some((t) => t.kind === 'album')) {
        const albums = data.items.filter((t) => t.kind === 'album').slice(0, 3)
        return chartPreviewRows(
          albums.map((t, i) => ({ rank: i + 1, title: t.name, by: t.by })),
          albums.length
        )
      }
      const gaps = data.ncGap?.positions ?? data.kg?.unavailablePositions
      const ranks =
        data.chartOrder ??
        chartRanks(
          data.songs.map((t) => data.chart?.[t.id]?.rank),
          gaps
        )
      const top = data.songs
        .map((song, i) => ({ song, rank: ranks[i] }))
        .filter(({ rank, song }) => leaderRank(rank) && !song.video && song.source === source)
        .sort((a, b) => a.rank - b.rank)
        .slice(0, 3)
      if (top.length) {
        putSongs(top.map(({ song }) => song))
        refresh()
      }
      const rows = top.map(({ rank, song }) => ({
        rank,
        title: song.title,
        by: song.artist,
        track: publicInfo(song)
      }))
      return chartPreviewRows(rows, data.chartSlots ?? ranks.length, gaps)
    } finally {
      if (chartPreview?.task === task) chartPreview = undefined
    }
  })
  ipcMain.handle('discover', async (e, kind, term, page, rawSource = 'NC', retry = false, options = {}) => {
    const source = z.enum(['ALL', ...installedSources]).parse(rawSource)
    const countOnly = kind === 'comments' && page === 1 && options?.commentCountOnly === true
    const owner = windowFor(e)
    const session = s.session
    if (!owner) {
      // 迷你播放器仅读取当前播放资源的总数。
      const track = active(s)
      if (
        !countOnly ||
        !s.mini ||
        !isMini(e) ||
        !track ||
        !canComment(track) ||
        source !== commentSource(track) ||
        term !== commentTerm(track, false)
      )
        throw Error('窗口不可用')
    }
    if (['suggest', 'trends', 'comments'].includes(kind)) {
      if (kind === 'suggest' && s.prefs.pauseSuggestionsInPrivate && privateMode(s))
        return { items: [], songs: [], notes: [] }
      const query = z.string().max(200).parse(term)
      const index = z.number().int().min(1).max(500).parse(page)
      // 账号投票不得进入公共页面缓存或进行中的访客请求。
      const personalized = kind === 'comments'
      const account = personalized ? listener(source) : undefined
      const data = account
        ? await accountComments(source, query, index, account.client, retry === true)
        : kind === 'comments'
          ? retry === true
            ? await browse('comments', query, index, AbortSignal.timeout(6500), source, true)
            : await commentPage(source, query, index)
          : await browse(z.enum(kinds).parse(kind), query, index, AbortSignal.timeout(6500), source)
      if (owner ? windowFor(e) !== owner : !s.mini || !isMini(e) || session !== s.session)
        throw Error('changed')
      if (personalized && account !== listener(source)) throw Error('changed')
      if (countOnly) return { items: [], songs: [], total: data.total }
      return data.threads
        ? { ...data, threads: prepareAvatars(data.threads, data.commentSource || source) }
        : data
    }
    if (kind === 'programSearch' && typeof term === 'string') {
      const direct = programInput(term, source)
      if (direct) term = programLink(direct)
    }
    const tool = kind === 'mv' && options?.tool === true
    const fromPlayer = options?.fromPlayer === true
    const category =
      kind === 'programSearch' && (source === 'ME' || source === 'ALL')
        ? z
            .string()
            .max(100)
            .parse(options?.category ?? '')
        : ''
    const task = new AbortController()
    if (
      source === 'XM' &&
      kind === 'radioId' &&
      typeof term === 'string' &&
      term.startsWith('fm_') &&
      retry === true
    ) {
      // 节目刷新不得取消前台目录请求。
      const r = await browse(
        'radioId',
        z.string().max(50).parse(term),
        1,
        AbortSignal.timeout(8000),
        'XM',
        true
      )
      if (windowFor(e) !== owner) throw Error('窗口不可用')
      // 电台登记前首次请求可能已失败。
      const missing = r.songs.filter((song) => !lib.data[song.id])
      if (missing.length) putSongs(missing)
      return {
        items: [],
        songs: r.songs.map((song) => publicInfo(lib.data[song.id] || song)),
        xm: r.xm,
        more: false
      }
    }
    if (tool) {
      videoQuery?.abort()
      videoQuery = task
    } else if (fromPlayer) {
      creditQuery?.abort()
      creditQuery = task
    } else {
      catalogueQuery?.abort()
      catalogueQuery = task
    }
    const previewId =
      source === 'KW' && page === 1 && ['rankId', 'hotSongs', 'new', 'rising'].includes(kind)
        ? z.number().int().positive().safe().optional().parse(options?.previewId)
        : undefined
    const ticket = searchHistoryTicket(s)
    const data = await browse(
      z.enum(kinds).parse(kind),
      z.string().max(200).parse(term),
      z.number().int().min(1).max(500).parse(page),
      source === 'ALL' && isMusicHall(kind)
        ? task.signal
        : AbortSignal.any([
            task.signal,
            AbortSignal.timeout(sections.includes(kind) && source !== 'ALL' ? 12000 : 15000)
          ]),
      source,
      retry === true,
      category,
      previewId
        ? (songs, page) => {
            if (task.signal.aborted || e.sender.isDestroyed() || windowFor(e) !== owner) return
            putSongs(songs)
            e.sender.send('chart-ready', {
              id: previewId,
              songs: songs.map((song, i) => {
                const rank = page.chartOrder?.[i]
                return rank ? { ...publicInfo(song), chart: { rank, period: '' } } : publicInfo(song)
              })
            })
          }
        : undefined
    )
    if (task.signal.aborted || windowFor(e) !== owner) throw Error('查询已取消')
    if (!tool && !fromPlayer && retry !== true && sections.includes(kind) && term.trim() && page === 1) {
      rememberSearch(s, kind, source, term, ticket)
    }
    // 粘贴标识或点击歌曲署名可直接打开目录，此前可能没有卡片。
    const direct = /^(album|playlist|rank|artist|radio|user)Id$/.exec(kind)
    const artistMid = source === 'QQ' && kind === 'artistId' ? data.artistMid : undefined
    if (direct && page === 1 && data.songs.length) {
      const item: Entity = {
        source,
        kind: direct[1] as Entity['kind'],
        id: artistMid ?? term,
        name: data.album?.item.name || artistMid || term,
        by: ''
      }
      if (!entities.has(entityKey(item))) cover(item)
    }
    const items = data.items.map(catalogueCard)
    let album: PlaylistInfo | undefined
    if (data.album) {
      cacheSummary(data.album)
      album = catalogueSummary(data.album, entities.get(entityKey(data.album.item)))
    }
    putSongs(data.songs)
    const preview = data.bili?.preview
    const bili = data.bili
      ? {
          ...data.bili,
          ...(preview && {
            preview: {
              ...preview,
              images: galleryPages(preview.images.map((src) => ({ src, title: '' })))!.map((t) => t.src)
            }
          }),
          ...(data.bili.episodes && {
            episodes: data.bili.episodes.map((episode) => ({
              ...episode,
              ...(episode.cover && {
                cover: galleryPages([{ title: episode.title, src: episode.cover }])?.[0]?.src
              })
            }))
          })
        }
      : undefined
    refresh()
    return {
      items,
      album,
      ...(artistMid && { artistMid }),
      songs: data.songs.map((song, i) => {
        const position = data.chart?.[song.id]
        const rank = data.chartOrder?.[i]
        if (rank) return { ...publicInfo(song), chart: { period: '', ...position, rank } }
        if (position) return { ...publicInfo(song), chart: position }
        const hit = data.lyricHits?.[song.id]
        return hit ? { ...publicInfo(song), lyricHit: hit } : publicInfo(song)
      }),
      bili,
      kg: data.kg,
      xm: data.xm?.subjects
        ? {
            ...data.xm,
            subjects: data.xm.subjects.map((t) => ({
              ...t,
              cover: t.cover ? galleryPages([{ title: t.title, src: t.cover }])?.[0]?.src : undefined
            }))
          }
        : data.xm,
      ncGap: data.ncGap,
      photos: galleryPages(data.photos),
      categories: data.categories,
      notes: data.notes,
      failed: data.failed,
      more: data.more,
      total: data.total
    }
  })

  return () => {
    chartPreview?.task.abort()
    catalogueQuery?.abort()
    creditQuery?.abort()
    videoQuery?.abort()
  }
}
