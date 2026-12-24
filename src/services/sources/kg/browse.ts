import { supplement } from '../../catalogue/songFields'
import { entityPlays } from '../../../shared/playCount'
import { enrich, kgRows, numeric, recording, tiers, temporary } from './records'
import { albumPage, globalPage, liteAlbum } from './collections'
import { collectionId } from '../../catalogue/kgCollections'
import { specialChart } from './specialCharts'
import { extraPage, mvSearch, artistSongs, chartInfo, charts } from './explore'
import { withAlbum, type AlbumFields } from '../../catalogue/collectionInfo'
import { kugouAuthors } from '../../media/remote'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { mvBinding } from '../../media/mvBinding'
import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { recommendationParam } from '../../../shared/recommendations'
import { clean, obj, field, remoteTrack, rowsOf } from '../../media/remote'
import {
  resultCount as countOf,
  playlistPage,
  asRows,
  get,
  tiles,
  tracks,
  lyricTracks,
  metadata,
  type Context,
  type Results
} from '../../catalogue/catalogue'
const albumNames = new Map<string, { name: string; until: number }>()
async function playlistAlbums(found: Results, signal: AbortSignal) {
  const missing = new Map<string, Results['songs']>()
  for (const song of found.songs) {
    const id = numeric(song.remote?.releaseId)
    if (song.album || !id) continue
    const group = missing.get(id) || []
    group.push(song)
    missing.set(id, group)
  }
  // Keep small lookups cheap. Larger pages use a single batch, matching by album ID.
  if (missing.size > 4) {
    await supplement([[...missing.keys()].slice(0, 30)], signal, async (ids, budget) => {
      const absent = ids.filter((id) => (albumNames.get(id)?.until || 0) <= Date.now())
      if (absent.length) {
        const rows = await kgRows(
          'album',
          absent.map((album_id) => ({ album_id, album_name: '', author_name: '' })),
          budget
        )
        budget.throwIfAborted()
        for (const row of rows) {
          const id = numeric(row.album_id),
            name = clean(row.album_name)
          if (!absent.includes(id) || !name || Number(row.is_publish) === 0) continue
          if (albumNames.size >= 1024) albumNames.delete(albumNames.keys().next().value!)
          albumNames.set(id, { name, until: Date.now() + 3600000 })
        }
      }
      for (const id of ids) {
        const hit = albumNames.get(id)
        if (hit && hit.until > Date.now())
          for (const song of missing.get(id)!) song.album = song.remote!.albumName = hit.name
      }
    })
    return
  }
  await supplement([...missing], signal, async ([id, songs], budget) => {
    const cached = albumNames.get(id)
    let name = cached && cached.until > Date.now() ? cached.name : ''
    if (!name) {
      const album = await albumFields(id, budget)
      name = clean(album?.name)
      if (!name || budget.aborted) return
      if (albumNames.size >= 1024) albumNames.delete(albumNames.keys().next().value!)
      albumNames.set(id, { name, until: Date.now() + 3600000 })
    }
    for (const song of songs) {
      song.album = name
      if (song.remote) song.remote.albumName = name
    }
  })
}

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'playlistId' && collectionId(term)) return globalPage(term, page, signal)
  if (kind === 'albumId') {
    try {
      return await albumPage(term, page, signal)
    } catch (error) {
      signal.throwIfAborted()
      if (!temporary(error) || (error instanceof Error && error.message === 'schema id')) throw error
      try {
        return await liteAlbum(term, page, signal)
      } catch (fallback) {
        signal.throwIfAborted()
        if (!temporary(fallback) || (fallback instanceof Error && fallback.message === 'schema id'))
          throw fallback
      }
    }
  }
  if (kind === 'mv') {
    try {
      return await mvSearch(term, page, signal)
    } catch (error) {
      signal.throwIfAborted()
      if (!temporary(error)) throw error
    }
  }
  if (kind === 'rank') return charts(signal)
  if ((kind === 'rankId' && numeric(term)) || (kind === 'kgChartsId' && !numeric(term))) {
    const result = specialChart(term, page, signal)
    if (result) return result
  }
  if (kind === 'kgChartsId' && term === 'recommended')
    return { ...(await charts(signal, true)), more: false }
  let period: string | undefined
  if (kind === 'kgPeriodId') {
    const match = /^(\d+)_(\d+)$/.exec(term)
    if (!match || !numeric(match[1]) || !numeric(match[2])) throw Error('id')
    term = match[1]
    period = match[2]
    kind = 'rankId'
  }
  if (kind === 'related' || kind === 'songVideosId' || kind.startsWith('kg'))
    return extraPage(kind, term, page, signal)
  const param = recommendationParam('KG', kind, term)
  const [sex, area] = param.split(' ')
  const api = 'https://mobiles.kugou.com/api/'
  if (kind === 'mvTop') {
    // Channel 91 contains MVs. sort=1 orders by publication, unlike the
    // editorial feed. Its duration is milliseconds, unlike v3/search/mv.
    const r = await get(
      api + 'v5/video/list?sort=1&id=' + (param || '91') + '&pagesize=30&page=' + page,
      signal
    )
    if (r.status !== 1) throw Error('schema')
    const data = obj(r.data)
    const seen = new Set<string>()
    const now = Date.now()
    const result = tracks(data.info, (t) => {
      const hash = clean(t.mvhash).toLowerCase()
      const published = clean(t.publish).replace(' ', 'T')
      if (!/^[a-f0-9]{32}$/.test(hash) || seen.has(hash)) return []
      if (published && Date.parse(published + '+08:00') > now) return []
      const singers = rowsOf(t.authors)
        .map((a) => ({ name: clean(a.singername), id: clean(a.singerid) }))
        .filter((a) => a.name)
      const artist = singers.length ? singers : t.singername
      const rows = remoteTrack('KG', hash, t.videoname, artist, 'MV', Number(t.duration) / 1000, true)
      if (rows.length) seen.add(hash)
      return metadata(rows, t.img || t.imgurl, { hash, credits: singers })
    })
    const total = Number(data.total)
    if (Number.isSafeInteger(total) && total > 0) result.more = page * 30 < total
    return result
  }
  let resultCount: unknown
  const pull = async (path: string) => {
    const host = kind === 'mv' ? 'https://msearch.kugou.com/api/' : api
    const r = await get(host + path + (path.includes('?') ? '&' : '?') + 'pagesize=30&page=' + page, signal)
    if (r.status !== 1) throw Error('schema')
    resultCount = obj(r.data).total
    return Array.isArray(r.data) ? r.data : obj(r.data).info
  }
  if (kind === 'artist' || kind === 'playlist' || kind === 'album' || kind === 'lyricSearch') {
    const name = { artist: 'author', playlist: 'special', album: 'album', lyricSearch: 'lyric' }[kind]
    const data = await kgCatalogue(
      '/v1/search/' + name,
      signal,
      { platform: 'AndroidFilter', keyword: term, page: String(page), pagesize: '30', category: '1' },
      undefined,
      'complexsearch.kugou.com'
    )
    const result =
      kind === 'lyricSearch'
        ? lyricTracks(
            data.lists,
            term,
            (t) => [t.Lyric, t.FullLyric],
            (t) =>
              metadata(
                remoteTrack(
                  'KG',
                  t.MixSongID || t.ID || t.FileHash,
                  t.SongName,
                  t.SingerName,
                  t.AlbumName,
                  t.TimeLength || t.Duration
                ),
                t.Image,
                {
                  mvId: mvBinding('KG', t),
                  hash: t.FileHash,
                  kgMixId: numeric(t.MixSongID || t.ID),
                  ...tiers(t),
                  qualityType: catalogueQuality('KG', { ...t, ...tiers(t) }),
                  releaseId: t.AlbumID,
                  credits: rowsOf(t.Singers).map((s) => ({ id: s.ID || s.id, name: s.Name || s.name }))
                }
              )
          )
        : tiles('KG', kind, data.lists, (t) =>
            kind === 'artist'
              ? [t.AuthorId, t.AuthorName, t.Auxiliary, t.Avatar, { trackCount: countOf(t.AudioCount) }]
              : kind === 'album'
                ? [t.albumid, t.albumname, t.singer, t.img, { trackCount: countOf(t.songcount) }]
                : [
                    /^[1-9]\d*$/.test(clean(t.specialid)) ? t.specialid : t.gid,
                    t.specialname,
                    t.nickname,
                    t.img,
                    {
                      trackCount: countOf(t.song_count),
                      ...(/^collection_[\w-]{1,69}$/.test(clean(t.gid)) ? { kgGlobalId: clean(t.gid) } : {})
                    }
                  ]
          )
    if (kind === 'lyricSearch') await enrich(result.songs, signal)
    return {
      ...result,
      more: data.total != null ? page * 30 < Number(data.total) : asRows(data.lists).length >= 30
    }
  }
  if (kind === 'playlistId' && !/^\d+$/.test(term)) {
    const info = await get(
      api +
        'v5/special/info_v2?specialid=0&global_specialid=' +
        encodeURIComponent(term) +
        '&srcappid=2919',
      signal
    )
    const mapped = obj(info.data)
    if (Number(info.status) === 0 && [20006, 20010].includes(Number(info.error_code)))
      throw Error('restricted')
    if (
      (mapped.global_specialid != null || Number(mapped.specialid) > 0) &&
      clean(mapped.global_specialid) !== term
    )
      throw Error('schema id')
    const numeric = clean(mapped.specialid)
    if (/^[1-9]\d*$/.test(numeric) && Number(info.status ?? 1) === 1) term = numeric
  }
  const search = '?version=9108&sver=2&keyword=' + encodeURIComponent(term)
  if (kind === 'hot' || kind === 'recommended') {
    const list =
      kind === 'hot'
        ? field(
            await get('https://m.kugou.com/plist/index&page=' + page + '&json=true', signal),
            'plist',
            'list',
            'info'
          )
        : field(await get('https://m.kugou.com/?json=true', signal), 'special', 'list', 'info')
    return tiles('KG', 'playlist', list, (t) => [
      t.specialid,
      t.specialname,
      t.username || t.nickname || t.singername,
      t.imgurl
    ])
  }
  if (kind === 'singers')
    return tiles(
      'KG',
      'artist',
      await pull('v5/singer/list?sort=1&sextype=' + sex + '&type=' + area),
      (t) => [t.singerid, t.singername, t.intro, t.imgurl]
    )
  if (kind === 'newAlbum')
    return tiles('KG', 'album', await pull('v3/album/list'), (t) => [
      t.albumid,
      t.albumname,
      t.singername,
      t.imgurl
    ])
  // Java favorites store global collection IDs, while web results mostly
  // supply numeric special IDs. Sending one as the other returns a wrong list.
  if (kind === 'playlistId' && !/^\d+$/.test(term)) {
    if (!/^[a-z0-9_-]{1,80}$/i.test(term)) throw Error('id')
    const r = await get(
      'https://pubsongscdn.tx.kugou.com/v2/get_other_list_file?specialid=0&need_sort=1&module=CloudMusic&type=1&area_code=1&global_collection_id=' +
        term +
        '&page=' +
        page +
        '&pagesize=30',
      signal
    )
    if (Number(r.status) !== 1) throw Error(Number(r.error_code) === 20010 ? 'restricted' : 'schema')
    const data = obj(r.data)
    if (data.global_collection_id != null && String(data.global_collection_id) !== term)
      throw Error('schema id')
    const entries = asRows(data.info)
    const found = tracks(entries, (t) => {
      const album = obj(t.albuminfo)
      const authors = kugouAuthors(t.authors || t.singerinfo)
      const artists = authors.length ? authors : t.singername
      const hash = clean(t.hash)
      return metadata(
        remoteTrack('KG', t.mixsongid || hash, t.name, artists, album.name, Number(t.timelen) / 1000),
        t.cover || album.imgurl || obj(t.trans_param).union_cover,
        {
          hash,
          kgMixId: numeric(t.mixsongid),
          mvId: mvBinding('KG', t),
          credits: authors,
          releaseId: album.id
        }
      )
    })
    await playlistAlbums(found, signal)
    return playlistPage(found, page, data.count, entries.length)
  }
  const routes = {
    rankId: 'v3/rank/song?rankid=' + term + (period ? '&rank_cid=' + period : ''),
    rising: 'v3/rank/song?rankid=6666',
    new: 'v3/rank/newsong?type=' + param,
    playlistId: 'v3/special/song?specialid=' + term,
    artistId: 'v3/singer/song?singerid=' + term,
    albumId: 'v3/album/song?albumid=' + term,
    mv: 'v3/search/mv' + search
  }
  let list: unknown
  const history = period && (await chartInfo(term, signal, period))
  if (period && !history) throw Error('restricted')
  if (period) {
    try {
      const data = await kgCatalogue(
        '/openapi/kmr/v2/rank/audio',
        signal,
        {},
        {
          show_portrait_mv: 1,
          show_type_total: 1,
          filter_original_remarks: 1,
          area_code: 1,
          pagesize: 30,
          rank_cid: period,
          type: 1,
          page,
          rank_id: term
        }
      )
      const rows = asRows(data.songlist)
      if (rows.some((t) => numeric(t.rank_cid) !== period)) throw Error('schema id')
      const result = playlistPage(
        tracks(rows, (row) => recording(row), { page, position: (t) => t.sort }),
        page,
        data.total,
        rows.length
      )
      if (page === 1 && history) result.kg = history
      return result
    } catch (error) {
      signal.throwIfAborted()
      if (!temporary(error) || (error instanceof Error && error.message === 'schema id')) throw error
    }
  }
  try {
    list = await pull(routes[kind as keyof typeof routes])
    if (period && asRows(list).some((t) => numeric(t.rank_cid) !== period)) throw Error('schema id')
  } catch (error) {
    signal.throwIfAborted()
    if (kind === 'artistId' && temporary(error)) return artistSongs(term, page, signal, '1')
    throw error
  }
  const mv = kind === 'mv'
  const found = tracks(list, (t) => {
    const parts = clean(t.filename).split(' - '),
      hash = clean(mv ? t.mvhash || t.hash : t.hash)
    const authors = kugouAuthors(t.authors || t.singerinfo)
    const prefix = parts.length > 1 ? parts.shift() : ''
    const artist = authors.length ? authors : t.singername || t.singer_name || prefix
    const title = t.videoname || t.songname || t.song_name || parts.join(' - ')
    const artistId =
      t.singerid ||
      (kind === 'artistId' && typeof artist === 'string' && !/[、&]|\s\/\s/.test(artist) ? term : undefined)
    const id = mv ? hash : t.album_audio_id || t.audio_id || hash
    return metadata(
      remoteTrack('KG', id, title, artist, mv ? 'MV' : t.album_name || t.albumname, t.duration, mv),
      t.imgurl || obj(t.trans_param).union_cover,
      {
        hash,
        releaseId: mv ? undefined : t.album_id || t.albumid,
        credits: authors.length ? authors : artistId ? [{ id: artistId, name: artist }] : undefined,
        mvId: mv ? undefined : mvBinding('KG', t),
        qualityType: mv ? undefined : catalogueQuality('KG', t),
        ...tiers(t),
        kgMixId: mv ? undefined : numeric(t.album_audio_id)
      }
    )
  }, kind === 'rankId' || kind === 'rising' ? { page, position: (t) => t.sort } : undefined)
  if (kind === 'albumId' && page === 1) {
    const fields = await albumFields(term, signal).catch(() => undefined)
    signal.throwIfAborted()
    return withAlbum(
      playlistPage(found, page, resultCount, asRows(list).length),
      'KG',
      term,
      fields || { name: undefined }
    )
  }
  const chart =
    page === 1 && !period && (kind === 'rankId' || kind === 'rising')
      ? chartInfo(kind === 'rising' ? '6666' : term, signal).catch(() => undefined)
      : undefined
  if (kind === 'playlistId') {
    await playlistAlbums(found, signal)
    // Album names have already been queried by album ID. Only revisit rows
    // with other useful evidence, e.g. an incomplete collaboration or no duration.
    await enrich(
      found.songs.filter(
        (t) =>
          !t.duration || !t.remote?.hash || t.remote.qualityType != null || /、|\s\/\s|&/.test(t.artist)
      ),
      signal
    )
  } else if (
    kind === 'rankId' ||
    kind === 'new' ||
    kind === 'rising' ||
    (kind === 'artistId' && found.songs.some((t) => !rowsOf(t.remote?.credits).some((c) => numeric(c.id))))
  ) {
    await enrich(found.songs, signal)
  }
  if (chart) found.kg = await chart
  if (history && page === 1) found.kg = history
  signal.throwIfAborted()
  if (kind === 'mv' && resultCount != null) return { ...found, more: page * 30 < Number(resultCount) }
  return kind === 'playlistId' ||
    kind === 'albumId' ||
    kind === 'artistId' ||
    kind === 'rankId' ||
    kind === 'new' ||
    kind === 'rising'
    ? playlistPage(found, page, resultCount, asRows(list).length)
    : found
}

export async function albumFields(term: string, signal: AbortSignal): Promise<AlbumFields | undefined> {
  const r = await get('https://mobiles.kugou.com/api/v3/album/info?version=9108&albumid=' + term, signal)
  const t = obj(r.data)
  if (Number(r.status) !== 1 || String(t.albumid) !== term) return
  return {
    id: t.albumid,
    name: t.albumname,
    by: t.singername,
    owner: t.singerid,
    tracks: t.songcount,
    plays: entityPlays('KG', 'album', t),
    published: t.publishtime,
    image: t.imgurl,
    text: t.intro,
    tags: t.category
  }
}
