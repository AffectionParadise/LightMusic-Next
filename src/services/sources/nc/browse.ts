import { entityPlays, providerPlays, playCount } from '../../../shared/playCount'
import { ncWeapi } from '../../integrations/neteaseApi'
import { listener } from '../../integrations/sourceAccount'
import { episode } from './program'
import { ncCounts } from '../../catalogue/neteaseCounts'
import { premium } from '../../catalogue/taggedMusic'
import { budget, ncRead, optional, canRetry } from '../../integrations/neteaseRead'
import { ncSearch } from '../../search/searchApi'
import { withAlbum } from '../../catalogue/collectionInfo'
import { body, credits, json, responseBytes } from '../../media/remote'
import { combineTagged } from '../../catalogue/tagResults'
import { presetTags, recommendationParam } from '../../../shared/recommendations'
import { ncFeed } from './feeds'
import { type SubPage } from '../../../shared/profiles'
import { z } from 'zod'
import { remoteTrack, field, rowsOf, obj, clean } from '../../providers'
import { decode, enrich, playlistTracks } from './search'
import type { Entity } from '../../../shared/model'
import { type BrowseKind as Kind, cataloguePageSize } from '../../../shared/catalogue'
import { resultCount, playlistPage, metadata, type Results as Result } from '../../catalogue/catalogue'
import { lyricHit } from '../../lyrics/lyricSearch'
import type { Context } from '../../catalogue/catalogue'
import { artwork, joinedHints } from '../../search/sourceSearch'
const id = z.union([z.string().regex(/^\d+$/), z.number()]).transform(String)
const rows = z.array(z.record(z.string(), z.unknown()))
const dict = z.record(z.string(), z.unknown())
const artFields = ['coverImgUrl', 'picUrl', 'img1v1Url', 'avatarUrl', 'cover', 'imgurl']
type NetEaseKind = Exclude<
  Kind,
  | SubPage
  | `kg${string}`
  | `qq${string}`
  | `qi${string}`
  | 'songVideosId'
  | 'partsId'
  | 'allPlaylists'
  | 'latestPlaylists'
  | 'hotSongs'
  | 'lzId'
  | 'rankId'
  | 'comments'
  | 'related'
>
function tile(raw: Record<string, unknown>, kind: Entity['kind']): Entity {
  const creator = dict.safeParse(raw.creator || raw.artist || raw.dj).data
  const preview = kind === 'rank' && Array.isArray(raw.preview)
    ? raw.preview.map(clean).filter(Boolean).slice(0, 3)
    : undefined
  return {
    source: 'NC',
    kind,
    id: id.parse(raw.id ?? raw.userId),
    name: String(raw.name || raw.nickname || ''),
    by:
      kind === 'user'
        ? clean(raw.signature)
        : String(creator?.name || creator?.nickname || raw.updateFrequency || ''),
    ...(kind === 'playlist'
      ? { creatorId: clean(creator?.userId) || undefined, trackCount: resultCount(raw.trackCount) }
      : {}),
    ...(kind === 'rank' ? { trackCount: resultCount(raw.trackCount) } : {}),
    ...(kind === 'user'
      ? { userStats: { fans: resultCount(raw.followeds), following: resultCount(raw.follows) } }
      : {}),
    ...(preview?.length ? { preview } : {}),
    plays: entityPlays('NC', kind, raw),
    image: artFields.map((k) => artwork(raw[k])).find(Boolean)
  }
}
function resource(result: unknown, kind: Entity['kind']): Result {
  return {
    items: rows
      .parse(result)
      .slice(0, 90)
      .flatMap((r) => {
        try {
          return [tile(r, kind)]
        } catch {
          return []
        }
      }),
    songs: []
  }
}
function songs(result: unknown) {
  const list = rows.parse(result)
  return { items: [], songs: decode({ result: { songs: list } }) }
}
export async function browse({ kind, term, page, signal, aggregate }: Context) {
  const feed = presetTags('NC', kind)[term]?.CATALOGUE_FEED
  if (feed) return ncFeed(feed, page, signal)
  // Keep the cross-provider list on its single, lightweight request.
  if (aggregate && kind === 'rank') return resource((await ncRead('toplist', signal)).list, 'rank')
  if (kind === 'artistTopId') {
    const data = await ncRead('artist/top/song?id=' + id.parse(term), signal)
    const list = rows.parse(data.songs)
    const offset = (page - 1) * 30
    return { ...songs(list.slice(offset, offset + 30)), total: list.length, more: offset + 30 < list.length }
  }
  if (kind === 'userWeekId' || kind === 'userAllId') {
    const all = kind === 'userAllId'
    const viewer = listener('NC')
    const client = viewer?.user.id === term ? viewer.client : undefined
    const data = await ncWeapi('v1/play/record', { uid: term, type: all ? 0 : 1 }, signal, client)
    if (client && viewer !== listener('NC')) throw Error('changed')
    const list = rows.parse(all ? data.allData : data.weekData)
    const offset = (page - 1) * 30
    const part = list
      .slice(offset, offset + 30)
      .map((r) => obj(r.song))
      .filter((t) => id.safeParse(t.id).success && t.name)
    return { ...songs(part), total: list.length, more: offset + 30 < list.length }
  }
  return netEase(kind === 'rankId' ? 'playlistId' : (kind as NetEaseKind), term, page, signal)
}
// A directory transfer owns its snapshot. Never mix two playlist orders or
// poll the complete album once per 30 displayed tracks. Do not use this
// reader for interactive pages, which have their own 30-item cache.
export function ncDownloadPages(kind: Kind, term: string) {
  const section = kind === 'rankId' ? 'playlistId' : kind
  if (section !== 'playlistId' && section !== 'albumId' && section !== 'radioId') return
  const snapshot: { data?: Record<string, unknown> } = {}
  return (page: number, signal: AbortSignal) => netEase(section, term, page, signal, snapshot)
}

async function netEase(
  kind: NetEaseKind,
  term: string,
  page: number,
  signal: AbortSignal,
  snapshot?: { data?: Record<string, unknown> }
): Promise<Result> {
  const base = 'https://music.163.com/api/'
  async function get(route: string) {
    if (snapshot?.data) return snapshot.data
    const data = dict.parse(json(await body(base + route, signal)))
    if (data.code !== 200) throw Error('服务暂时不可用')
    if (snapshot) snapshot.data = data
    return data
  }
  const limit = snapshot && kind === 'radioId' ? 200 : 30
  const offset = (page - 1) * limit
  const slice = 'limit=' + limit + '&offset=' + offset
  const termQ = encodeURIComponent(term)
  const notes = (rows: unknown, fn: (r: Record<string, unknown>) => string) => ({
    songs: [],
    items: [],
    notes: rowsOf(rows).map(fn).filter(Boolean).slice(0, 500)
  })
  const videos = (rows: unknown) => ({
    items: [],
    songs: rowsOf(rows).flatMap((t) =>
      metadata(
        remoteTrack(
          'NC',
          t.id,
          t.name,
          t.artistName || obj(rowsOf(t.artists)[0]).name,
          'MV',
          Number(t.duration) / 1000,
          true
        ),
        t.cover || t.imgurl || t.picUrl,
        {
          playCount: providerPlays(t, true) ?? playCount(t.playTime),
          credits: credits(t.artists),
          videoType: t.type,
          mlogId: t.mlogId
        }
      )
    )
  })
  if (kind === 'lyricSearch') {
    const data = await ncSearch(term, 1006, page, signal)
    const entries = rows.parse(data.songs || [])
    const result = songs(entries)
    await enrich(result.songs, signal, true)
    signal.throwIfAborted()
    // decode discards malformed records. Join by service ID, never by position.
    const byId = new Map(entries.map((row) => [String(row.id), row.lyrics]))
    const lyricHits: NonNullable<Result['lyricHits']> = {}
    for (const song of result.songs) {
      const hit = lyricHit(term, byId.get(String(song.remote?.id ?? '')))
      if (hit) lyricHits[song.id] = hit
    }
    const total = resultCount(data.songCount)
    const more =
      total == null ? entries.length >= 30 : entries.length > 0 && offset + (resultCount(data.consumed) ?? entries.length) < total
    return { ...result, lyricHits, more }
  }
  if (kind === 'mvTop') {
    const area = recommendationParam('NC', kind, term)
    if (area) {
      const data = await get('mv/toplist?area=' + encodeURIComponent(area) + '&' + slice)
      const result = videos(data.data)
      return { ...result, more: typeof data.more === 'boolean' ? data.more : result.songs.length === 30 }
    }
    return videos((await get('mv/first?' + slice)).data)
  }
  if (kind === 'mv') {
    const mv = async () => videos((await ncSearch(term, 1004, page, signal)).mvs || [])
    const clips = async () => {
      const list = rowsOf((await ncSearch(term, 1014, page, signal)).videos)
      return videos(
        list.map((t) => ({
          ...t,
          id: t.vid,
          name: t.title,
          artistName: obj(rowsOf(t.creator)[0]).userName,
          duration: t.durationms,
          cover: t.coverUrl
        }))
      )
    }
    return combineTagged([mv(), clips()], signal)
  }
  if (kind === 'radio') return resource((await ncSearch(term, 1009, page, signal)).djRadios || [], 'radio')
  if (kind === 'hotRadio' || kind === 'newRadio')
    return resource(
      (await get('djradio/toplist?type=' + (kind === 'hotRadio' ? 1 : 0) + '&' + slice)).toplist,
      'radio'
    )
  if (kind === 'programSearch' || kind === 'program' || kind === 'radioId') {
    let programs, more, total
    if (kind === 'programSearch') {
      // Voice search caps a page at 20, unlike song and radio catalogues.
      const limit = cataloguePageSize('NC', kind)
      const response = await fetch(base + 'search/voice/get', {
        method: 'POST',
        signal,
        redirect: 'error',
        body: new URLSearchParams({
          keyword: term,
          scene: 'normal',
          offset: String((page - 1) * limit),
          limit: String(limit)
        })
      })
      const payload = dict.parse(json((await responseBytes(response)).toString('utf8')))
      if (payload.code !== 200) throw Error('schema ' + payload.code)
      const data = dict.parse(payload.data)
      programs = rows.parse(data.resources ?? []).map((item) => obj(item.baseInfo))
      total = Number(data.totalCount) || undefined
      more = total ? page * limit < total : programs.length === limit
    } else {
      if (kind === 'radioId') id.parse(term)
      const data =
        kind === 'program'
          ? await get('program/recommend/v1?' + slice)
          : await ncWeapi('dj/program/byradio', { radioId: term, offset, limit, asc: false }, signal)
      programs = rows.parse(data.programs)
      if (kind === 'radioId') {
        if (programs.some((p) => obj(p.radio).id != null && String(obj(p.radio).id) !== term)) {
          // Curated stations can contain episodes from their original stations.
          // Confirm the requested station independently and require its exact
          // descending sequence. Never rewrite an episode's own radio credit.
          const count = Number(data.count)
          if (
            !Number.isSafeInteger(count) ||
            count < offset + programs.length ||
            !programs.every((p, i) => p.id != null && Number(p.serialNum) === count - offset - i)
          )
            throw Error('schema id')
          const station = obj((await ncWeapi('djradio/v2/get', { id: term }, signal)).data)
          if (
            String(station.id) !== term ||
            Number(station.programCount) !== count ||
            (count === 1 && String(station.lastProgramId) !== String(programs[0].id))
          )
            throw Error('schema id')
        }
        total = data.count == null ? undefined : Number(data.count)
        if (!Number.isSafeInteger(total) || (total ?? 0) < 0) total = undefined
        more =
          typeof data.more === 'boolean'
            ? data.more
            : total != null
              ? offset + programs.length < total
              : programs.length === limit
      }
    }
    return {
      items: [],
      more,
      total,
      songs: programs.flatMap(t => episode(t, kind === 'radioId' ? term : undefined))
    }
  }
  if (kind === 'recommended') {
    const viewer = listener('NC')
    if (viewer) {
      const data = await ncWeapi(
        'v1/discovery/recommend/resource',
        {},
        AbortSignal.any([signal, viewer.client.signal]),
        viewer.client
      )
      if (viewer !== listener('NC')) throw Error('changed')
      return resource(data.recommend, 'playlist')
    }
    return resource((await get('personalized/playlist?limit=30')).result, 'playlist')
  }
  if (kind === 'rising') return netEase('playlistId', '19723756', page, signal)
  if (kind === 'tags') return notes((await get('playlist/catalogue')).sub, (r) => String(r.name || ''))
  if (kind === 'byTag') {
    const categories = rowsOf((await get('playlist/catalogue')).sub)
    if (!categories.some((t) => t.name === term)) return { items: [], songs: [] }
    return resource((await get('playlist/list?order=hot&cat=' + termQ + '&' + slice)).playlists, 'playlist')
  }
  if (kind === 'trends') {
    let entries
    try {
      entries = field(await ncRead('search/chart/detail?id=HOT_SEARCH_SONG%23%40%23', budget(signal)), 'data', 'itemList')
      if (!Array.isArray(entries)) throw Error('schema')
    } catch (error) {
      if (!canRetry(error, signal)) throw error
      entries = (await ncRead('hotsearchlist/get', signal)).data
    }
    const words = rowsOf(entries).map(r => clean(r.searchWord)).filter(Boolean)
    return { items: [], songs: [], notes: [...new Set(words)] }
  }
  if (kind === 'suggest') {
    const simple = async () =>
      rowsOf(field(await ncWeapi('search/suggest/keyword', { s: term }, signal), 'result', 'allMatch')).map(
        (t) => clean(t.keyword)
      )
    const web = async () => {
      const r = obj((await ncWeapi('search/suggest/web', { s: term }, signal)).result)
      return [r.songs, r.artists, r.albums].flatMap(rowsOf).map((t) => clean(t.name))
    }
    return { items: [], songs: [], notes: await joinedHints([simple(), web()]) }
  }
  if (kind === 'rank') {
    let charts
    try {
      charts = (await ncRead('toplist/detail', budget(signal))).list
      if (!Array.isArray(charts)) throw Error('schema')
    } catch (error) {
      if (!canRetry(error, signal)) throw error
      return resource(
        rowsOf((await get('toplist')).list).map((chart) => ({
          ...chart,
          preview: rowsOf(chart.tracks).slice(0, 3).map((track) => clean(track.first)).filter(Boolean)
        })),
        'rank'
      )
    }
    const groups = await optional(signal, task => ncRead('toplist/detail/v2', task))
    const category = new Map<string, string>()
    for (const group of rowsOf(groups?.data))
      for (const chart of rowsOf(group.list)) category.set(String(chart.id), clean(group.name))
    return resource(rowsOf(charts).map(chart => ({
      ...chart,
      updateFrequency: [category.get(String(chart.id)), clean(chart.updateFrequency)].filter(Boolean).join(' · '),
      preview: rowsOf(chart.tracks).slice(0, 3).map((track) => clean(track.first)).filter(Boolean)
    })), 'rank')
  }
  if (kind === 'hot') return premium('全部', page, signal)
  const param = recommendationParam('NC', kind, term)
  if (kind === 'newAlbum') {
    const r = await get('album/new?area=' + param + '&' + slice)
    const result = resource(r.albums, 'album')
    return {
      ...result,
      more: typeof r.total === 'number' ? r.total > offset + 30 : result.items.length === 30
    }
  }
  if (kind === 'singers') {
    const [type, area, initial] = param.split(' ')
    const r = await get(
      'v1/artist/list?' + slice + '&type=' + type + '&area=' + area + '&initial=' + initial
    )
    const result = resource(r.artists, 'artist')
    return { ...result, more: typeof r.more === 'boolean' ? r.more : result.items.length === 30 }
  }
  if (kind === 'new') {
    const list = rows.parse((await get('discovery/new/songs?areaId=' + param)).data)
    return {
      ...songs(list.slice(offset, offset + 30)),
      total: list.length,
      more: offset + 30 < list.length
    }
  }
  if (['playlistId', 'albumId', 'artistId', 'userId'].includes(kind)) id.parse(term)
  if (kind === 'playlistId') {
    const playlist = dict.parse((await get('v6/playlist/detail?id=' + term + '&n=1000&s=0')).playlist)
    return playlistTracks(playlist, term, offset, signal)
  }
  if (kind === 'userId') {
    const data = await ncWeapi(
      'user/playlist',
      { uid: term, offset, limit: 30, includeVideo: true },
      signal
    )
    const result = resource(data.playlist, 'playlist')
    return { ...result, more: typeof data.more === 'boolean' ? data.more : result.items.length === 30 }
  }
  if (kind === 'albumId') {
    const data = await get('v1/album/' + term)
    const album = obj(data.album),
      artist = obj(album.artist)
    const tracks = rows.parse(data.songs)
    const result = songs(tracks.slice(offset, offset + 30))
    const response = withAlbum({ ...result, total: tracks.length, more: offset + 30 < tracks.length }, 'NC', term, {
      id: album.id,
      name: album.name,
      by: album.artists || artist.name,
      owner: artist.id,
      published: album.publishTime,
      company: album.company,
      image: album.picUrl,
      text: album.description || album.briefDesc,
      tags: album.tags || [album.type, album.subType],
      tracks: album.size || tracks.length
    })
    if (!snapshot && page === 1 && response.album && String(album.id) === term) await ncCounts(response.album, signal)
    return response
  }
  if (kind === 'artistId') {
    const data = await get('v1/artist/songs?id=' + term + '&limit=30&offset=' + offset + '&order=hot')
    const found = songs(data.songs)
    const result = playlistPage(found, page, data.total, found.songs.length)
    return typeof data.more === 'boolean' ? { ...result, more: data.more } : result
  }
  // New provider-specific pages must not be treated as NetEase search categories.
  if (kind !== 'playlist' && kind !== 'album' && kind !== 'artist' && kind !== 'user') throw Error('source')
  const [type, key] = (
    {
      playlist: [1000, 'playlists'],
      album: [10, 'albums'],
      artist: [100, 'artists'],
      user: [1002, 'userprofiles']
    } as const
  )[kind]
  const data = await ncSearch(term, Number(type), page, signal)
  const result = resource(data[key] || [], kind)
  const total = Number(
    data[
      { playlist: 'playlistCount', album: 'albumCount', artist: 'artistCount', user: 'userprofileCount' }[
        kind
      ]
    ]
  )
  return { ...result, more: Number.isFinite(total) ? offset + 30 < total : result.items.length === 30 }
}
