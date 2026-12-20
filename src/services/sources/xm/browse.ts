import { fmPage, stationPage } from './fm'
import { context, playerWindow, related } from './episodes'
import { features } from './features'
import { optional } from './web'
import { albumSelection, searchPage } from './search'
import { podcastMode, podcastPage } from './podcast'
import { radioGroups, rankedRadio } from '../../catalogue/radioGroups'
import {
  playlistPage,
  asRows,
  get,
  tiles,
  tracks,
  metadata,
  type Context,
  type Results
} from '../../catalogue/catalogue'
import { recommendationParam } from '../../../shared/recommendations'
import { remoteTrack, obj, clean } from '../../media/remote'

export async function browse(ctx: Context): Promise<Results> {
  if (ctx.kind === 'xmFm') return fmPage(ctx)
  if (ctx.kind === 'xmRelated') return related(ctx.term, ctx.signal)
  if (ctx.kind === 'xmFeed') {
    const m = /^([1-9]\d{0,19})_([01])$/.exec(ctx.term)
    if (!m) throw Error('id')
    const mode = podcastMode(m[1])
    if (!mode) throw Error('expired')
    return podcastPage(m[1], ctx.page, m[2] === '1', ctx.signal, mode, true)
  }
  if (ctx.kind === 'xmWindow') {
    const match = /^([1-9]\d{0,19})_([01])_([1-9]\d{0,19})$/.exec(ctx.term)
    if (!match) throw Error('id')
    return playerWindow(match[1], match[2] === '1', ctx.signal, match[3])
  }
  if (ctx.kind === 'xmContext') return context(ctx.term, ctx.signal)
  if (ctx.kind.startsWith('xm') || ctx.kind === 'userRecommendedId') return features(ctx)
  if (ctx.kind.startsWith('radio') && ctx.term.startsWith('fm_') && ctx.kind.endsWith('Id')) return stationPage(ctx)
  if (ctx.kind !== 'hotRadio') return xmPage(ctx)
  const dynamic = await radioGroups(ctx.signal)
  if (dynamic.has(ctx.term)) {
    const row = dynamic.get(ctx.term)!
    const result = await rankedRadio(row, ctx.page, ctx.signal)
    return { ...result, categories: [...dynamic.keys()] }
  }
  return { ...(await xmPage(ctx)), categories: [...dynamic.keys()] }
}
async function xmPage({ kind, term, page, signal }: Context): Promise<Results> {
  const req = async (path: string) => {
    const r = await get('https://www.ximalaya.com/revision/' + path, signal)
    if (r.ret === 407 && path.startsWith('album/v1/getTracksList?')) throw Error('restricted album list')
    if (r.ret !== 200 || obj(r.data).riskLevel) throw Error('restricted')
    return obj(r.data)
  }
  const group = recommendationParam('XM', kind, term)
  if (kind === 'hotRadio' && group) {
    const data = await req(
      'metadata/v2/channel/albums?groupId=' + group + '&pageNum=' + page + '&pageSize=30&sort=1&metadata='
    )
    const result = tiles('XM', 'radio', data.albums, (t) => {
      const cover = clean(t.albumCoverPath)
      return [
        t.albumId,
        t.albumTitle,
        t.albumUserNickName,
        cover && !/^https?:/i.test(cover) ? 'https://imagev2.xmcdn.com/' + cover.replace(/^\/+/, '') : cover
      ]
    })
    return {
      ...result,
      more: typeof data.hasMore === 'boolean' ? data.hasMore : result.items.length === 30
    }
  }
  if (kind === 'hotRadio')
    return tiles(
      'XM',
      'radio',
      (
        await req(
          'category/queryCategoryPageAlbums?category=yinyue&subcategory=&meta=&sort=0&page=' +
            page +
            '&perPage=30&useCache=false'
        )
      ).albums,
      (t) => [t.albumId, t.title, t.nickname, t.coverPath]
    )
  const album = kind === 'radioId' || kind === 'radioDescId'
  if (album || kind === 'userId' || kind === 'userDescId') {
    const reverse = kind === 'radioDescId'
    const mode = album && podcastMode(term, page === 1)
    if (mode) return podcastPage(term, page, reverse, signal, mode)
    let data
    try {
      data = await req(
        album
          ? 'album/v1/getTracksList?sort=' +
              (kind === 'radioDescId' ? 1 : 0) +
              '&albumId=' +
              term +
              '&pageNum=' +
              page +
              '&pageSize=30'
          : 'user/track?uid=' +
              term +
              '&orderType=' +
              (kind === 'userId' ? 1 : 2) +
              '&page=' +
              page +
              '&pageSize=30&keyWord='
      )
    } catch (error) {
      signal.throwIfAborted()
      if (
        !album ||
        !(error instanceof Error && /^(restricted album list|HTTP 404|HTTP 410)$/.test(error.message))
      )
        throw error
      try {
        const fallback = error.message === 'restricted album list' ? 'restricted' : 'missing'
        return await podcastPage(term, page, reverse, signal, fallback)
      } catch {
        signal.throwIfAborted()
        if (page === 1) {
          const partial = await optional(signal, s => playerWindow(term, kind === 'radioDescId', s))
          if (partial) return partial
          if (kind === 'radioId') return albumSelection(term, signal)
        }
        throw error
      }
    }
    if (album && data.pageNum != null && Number(data.pageNum) !== page) throw Error('schema page')
    if (!album && data.page != null && Number(data.page) !== page) throw Error('schema page')
    const list = asRows(data.tracks || data.trackList || data.list)
    if (album && list.some((t) => t.albumId != null && String(t.albumId) !== term)) throw Error('schema id')
    if (!album && list.some((t) => t.anchorUid != null && String(t.anchorUid) !== term))
      throw Error('schema id')
    const result = tracks(list, (t) => {
      const host = clean(t.nickname || t.anchorName)
      return metadata(
        remoteTrack(
          'XM',
          t.trackId || t.id,
          t.title || t.trackName,
          host,
          t.albumTitle,
          t.duration ?? t.length
        ),
        t.coverLarge || t.coverPath || t.cover || t.coverMiddle || t.coverSmall || t.albumCoverPath,
        {
          credits: host ? [{ id: t.anchorUid || t.anchorId || t.uid, name: host }] : undefined,
          releaseId: t.albumId ?? (album ? term : undefined)
        }
      )
    })
    if (!album) {
      const size = Number(data.pageSize) || 30
      const max = Number(data.maxCount)
      const r = playlistPage(result, page, data.totalCount, list.length)
      const limit = Math.min(r.total ?? Infinity, max > 0 ? max : Infinity)
      return { ...r, xm: { hostOrder: true }, more: !!list.length && (Number.isFinite(limit) ? size * page < limit : r.more) }
    }
    return playlistPage(result, page, data.trackTotalCount ?? data.totalCount, list.length)
  }
  const core = kind === 'radio' ? 'album' : 'user'
  const { docs, total } = await searchPage(core, term, page, signal)
  const result = tiles('XM', kind === 'radio' ? 'radio' : 'user', docs, (t) => [
    core === 'user' ? t.uid || t.id : t.id || t.albumId,
    core === 'user' ? t.nickname : t.title,
    core === 'user' ? t.intro : t.nickname || t.intro,
    t.coverLarge || t.coverPath || t.avatarPath || t.cover_path || t.coverMiddle || t.logoPic || t.smallPic || t.avatar,
    { trackCount: Number(t.tracks ?? t.tracksCount) || undefined, albumCount: Number(t.albumCount) || undefined }
  ])
  return playlistPage(result, page, total, docs.length)
}
