import { kgCatalogue, kgClient } from '../../catalogue/kgCatalogue'
import {
  asRows,
  get,
  metadata,
  picture,
  playlistPage,
  resultCount,
  tiles,
  tracks,
  type Results
} from '../../catalogue/catalogue'
import { clean, obj, remoteTrack, rowsOf, kugouAuthors } from '../../media/remote'
import { audioDetails, fileHash, numeric, recording, temporary } from './records'
import { collectionId } from '../../catalogue/kgCollections'

const pagination = (page: number) => ({ page: String(page), pagesize: '30' })
export async function charts(signal: AbortSignal) {
  let list
  try {
    const d = await kgCatalogue('/ocean/v6/rank/list', signal, { plat: '2', withsong: '1', parentid: '0' })
    list = asRows(d.info)
  } catch (error) {
    signal.throwIfAborted()
    if (!temporary(error)) throw error
    const raw = await get('https://mobiles.kugou.com/api/v3/rank/list?withsong=1', signal)
    if (Number(raw.status) !== 1) throw Error('schema')
    list = asRows(obj(raw.data).info)
  }
  // Jump pages, album sales and ringtones have no song catalogue.
  const external = new Set([195303, 33911, 67149, 141931, 82754, 44687])
  return tiles(
    'KG',
    'rank',
    list.filter((t) => !external.has(Number(t.rankid))),
    (t) => [numeric(t.rankid), t.rankname, t.update_frequency, t.imgurl || t.banner7url || t.img_cover]
  )
}

export async function chartInfo(id: string, signal: AbortSignal): Promise<Results['kg']> {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2500)])
  const query = { rankid: id, rank_cid: '0' }
  const [info, issues] = await Promise.all([
    kgCatalogue('/ocean/v6/rank/info', budget, { ...query, with_album_img: '1', zone: '' }).catch(
      () => undefined
    ),
    kgCatalogue('/ocean/v6/rank/vol', budget, { ...query, ranktype: '1', type: '0', plat: '2' }).catch(
      () => undefined
    )
  ])
  signal.throwIfAborted()
  if (!info || numeric(info.rankid) !== id || Number(info.is_publish) === 0) return
  const vols =
    issues && numeric(info.rank_cid) && numeric(issues.rank_cid) === numeric(info.rank_cid)
      ? rowsOf(issues.info)
          .flatMap((y) => rowsOf(y.vols))
          .slice(0, 400)
      : []
  const issue = vols.find((v) => numeric(v.volid) === numeric(info.rank_cid))
  return {
    intro: clean(info.intro).slice(0, 600),
    issue: clean(issue?.outer_text),
    periods: vols
      .filter((v) => v !== issue)
      .map((v) => clean(v.outer_text).slice(0, 80))
      .filter(Boolean)
  }
}

export async function artistSongs(id: string, page: number, signal: AbortSignal, sort: '1' | '2') {
  if (!numeric(id)) throw Error('id')
  const d = await kgCatalogue('/openapi/kmr/v2/audio_group/author', signal, {
    author_id: id,
    area_code: 'all',
    sort,
    ...pagination(page),
    replace_api_version: '1',
    mvdata_need: '1',
    show_audio_honor: '1',
    show_audio_tag: '1',
    replace_need: '1'
  })
  const input = obj(d.input_param)
  if (input.author_id != null && numeric(input.author_id) !== id) throw Error('schema id')
  const rows = asRows(d.songs)
  return playlistPage(
    tracks(rows, (t) => recording(t)),
    page,
    d.total,
    rows.length
  )
}
async function videos(term: string, page: number, signal: AbortSignal) {
  const match = /^(\d+)_(18|20|23|42419)$/.exec(term)
  if (!match || !numeric(match[1])) throw Error('id')
  const d = await kgCatalogue('/kmr/v1/author/videos', signal, {
    author_id: match[1],
    is_fanmade: '',
    tag_idx: match[2],
    ...pagination(page)
  })
  const rows = asRows(d.list)
  return playlistPage(
    tracks(rows, (t) => {
      const hash = fileHash(t.mkv_qhd_hash) || fileHash(t.mkv_sd_hash)
      return hash
        ? metadata(
            remoteTrack('KG', hash, t.video_name, t.author_name, 'MV', Number(t.timelength) / 1000, true),
            t.hdpic || t.cover,
            { hash }
          )
        : []
    }),
    page,
    d.total,
    rows.length
  )
}

export async function mvSearch(term: string, page: number, signal: AbortSignal, mix?: string) {
  const d = await kgCatalogue(
    '/v1/search/mv',
    signal,
    {
      albumhide: '0',
      iscorrection: '1',
      keyword: term,
      nocollect: '0',
      ...pagination(page),
      platform: 'AndroidFilter'
    },
    undefined,
    'complexsearch.kugou.com'
  )
  const rows = asRows(d.lists)
  const result = tracks(rows, (t) => {
    const hash = fileHash(t.MvHash),
      artists = kugouAuthors(t.Singers)
    if (!hash || (mix && numeric(t.MixSongID) !== mix)) return []
    const cover = /^\d{10,40}\.jpe?g$/i.test(clean(t.Pic))
      ? 'https://imge.kugou.com/mvhdpic/400/' + t.Pic
      : t.Pic
    return metadata(
      remoteTrack('KG', hash, t.MvName, artists.length ? artists : t.SingerName, 'MV', t.Duration, true),
      cover,
      { hash, credits: artists }
    )
  })
  if (mix) return { ...result, more: false }
  return playlistPage(result, page, d.total, rows.length)
}

async function similar(id: string, signal: AbortSignal) {
  if (numeric(id)) {
    const raw = await get('https://mobiles.kugou.com/api/v3/special/info?specialid=' + id, signal)
    const item = obj(raw.data)
    if (Number(raw.status) !== 1) throw Error('restricted')
    if (numeric(item.specialid) !== id) throw Error('schema id')
    id = clean(item.global_specialid)
  }
  if (!collectionId(id)) throw Error('id')
  const { appid, clientver, clienttime, key } = kgClient()
  const d = await kgCatalogue(
    '/pubsongs/v1/kmr_get_similar_lists',
    signal,
    {},
    {
      appid,
      clientver,
      clienttime,
      key,
      userid: 0,
      ugc: 1,
      show_list: 1,
      need_songs: 1,
      data: [{ global_collection_id: id }]
    }
  )
  const group = asRows(d.list)[0]
  const items = tiles('KG', 'playlist', group?.collection_list || [], (t) => [
    Number(t.is_publish) !== 0 &&
    collectionId(clean(t.global_collection_id)) &&
    t.global_collection_id !== id
      ? t.global_collection_id
      : '',
    t.collection_name,
    t.user_name,
    t.cover || t.flexible_cover,
    { trackCount: resultCount(t.song_count) }
  ])
  return { ...items, more: false }
}

async function songInfo(result: Results, id: string, signal: AbortSignal) {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2800)])
  const kg: NonNullable<Results['kg']> = {}
  await Promise.all([
    kgCatalogue('/count/v1/rank_audio/exponent', budget, { mixsongid: id, scid: '0' })
      .then((d) => {
        if (
          numeric(d.mixsongid) !== id ||
          !/^\d{4}-\d\d-\d\d$/.test(clean(d.date)) ||
          !(Number(d.exponent) >= 0 && Number.isFinite(Number(d.exponent)))
        )
          return
        kg.index = {
          date: clean(d.date),
          score: Number(d.exponent),
          rank: resultCount(d.rank),
          listeners: resultCount(d.listener_num),
          increase: resultCount(d.listener_num_incr)
        }
      })
      .catch(() => undefined),
    audioDetails([id], budget)
      .then(async (rows) => {
        const row = rows.find((t) => numeric(obj(t.base).album_audio_id) === id)
        if (!row) return
        const hash = fileHash(obj(row.audio_info).hash),
          album = numeric(obj(row.base).album_id)
        const authors = rowsOf(row.authors)
          .map((a) => numeric(obj(a.base || a).author_id))
          .filter(Boolean)
        const common = { appid: '1005', clientver: '20489', isCdn: '1' }
        await Promise.all([
          hash &&
            kgCatalogue('/v2/author_image/audio', budget, {
              ...common,
              count: '5',
              data: JSON.stringify([{ audio_id: 0, hash, album_audio_id: id, filename: '' }]),
              publish_time: '1',
              show_authors: '1'
            })
              .then((d) => {
                const photos = rowsOf(Array.isArray(d.list) ? d.list[0] : []).flatMap((t) => {
                  if (!authors.includes(numeric(t.author_id)) || Number(t.is_publish) === 0) return []
                  const portraits = Object.values(obj(t.imgs)).flatMap((group) =>
                    rowsOf(group).map((p) => picture(p.sizable_portrait))
                  )
                  const images = new Set([picture(t.sizable_avatar || t.avatar), ...portraits])
                  return [...images].flatMap((src) => (src ? [{ src, title: clean(t.author_name) }] : []))
                })
                if (photos.length) result.photos = photos.slice(0, 8)
              })
              .catch(() => undefined),
          album &&
            kgCatalogue('/v2/album/audio', budget, {
              ...common,
              data: JSON.stringify([{ album_audio_id: Number(id), album_id: Number(album) }]),
              query: 'audioPlay'
            })
              .then((d) => {
                const cover = rowsOf(d.list).find((t) => numeric(obj(t.base).album_id) === album)
                // A signed video URL is neither persistent artwork nor a playback grant.
                if (fileHash(obj(cover?.dycover).h264_hash)) kg.dynamicCover = true
              })
              .catch(() => undefined)
        ])
      })
      .catch(() => undefined)
  ])
  signal.throwIfAborted()
  result.kg = kg
}

async function books(page: number, signal: AbortSignal, term?: string) {
  if (term) {
    const d = await kgCatalogue('/complexsearch/v4/search/song', signal, {
      area_code: '1',
      albumhide: '1',
      com_user_type: '0',
      privilegefilter: '0',
      dopicfull: '1',
      filter: '12',
      platform: 'AndroidFilter',
      recver: '2',
      iscorrection: '1',
      search_ability: '223',
      sec_aggre: '1',
      sec_aggre_bitmap: '0',
      mode_ability: '1',
      nocollect: '1',
      user_type: '0',
      keyword: term,
      ...pagination(page)
    })
    const list = asRows(d.lists)
    return {
      ...tiles('KG', 'album', list, (t) => [numeric(t.AlbumID), t.AlbumName, t.SingerName, t.Image]),
      more: d.total != null ? page * 30 < Number(d.total) : list.length === 30
    }
  }
  const d = await kgCatalogue('/longaudio/v1/album/list', signal, {
    api_ver: '2',
    gender: '0',
    sort: '0',
    tag_id: '906',
    free: '1',
    status: '0',
    page: String(page),
    page_size: '30'
  })
  return {
    ...tiles('KG', 'album', d.data_list, (t) => [
      numeric(t.album_id),
      t.album_name,
      clean(t.intro).slice(0, 120),
      t.sizable_cover,
      { trackCount: resultCount(t.audio_total) }
    ]),
    more: Number(d.is_end) === 0
  }
}

export async function extraPage(
  kind: string,
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (kind === 'kgBooksId' && term === '906') return books(page, signal)
  if (kind === 'kgBookSearch' && term.trim()) return books(page, signal, term)
  if (kind === 'kgRecentId') return artistSongs(term, page, signal, '2')
  if (kind === 'kgVideosId') return videos(term, page, signal)
  if (kind === 'songVideosId' && numeric(term)) {
    const rows = await audioDetails([term], signal)
    const row = rows.find((t) => numeric(obj(t.base).album_audio_id) === term)
    const title = clean(obj(row?.base).songname)
    if (!title) throw Error('schema id')
    return mvSearch(title, 1, signal, term)
  }
  if (kind !== 'related') throw Error('id')
  if (term.startsWith('artist.')) {
    const { related } = await import('../../catalogue/related')
    return { ...(await related('KG', term, signal)), more: false }
  }
  if (term.startsWith('playlist.')) return similar(term.slice(9), signal)
  const id = term.startsWith('song.') ? numeric(term.slice(5)) : ''
  if (!id) throw Error('id')
  const d = await kgCatalogue('/v3/album_audio/related', signal, {
    album_audio_id: id,
    appid: '1005',
    area_code: '1',
    clientver: '12329',
    ...pagination(page),
    show_input: '1',
    show_type: '0',
    sort: '1',
    type: '0',
    version: '1'
  })
  const list = asRows(d.list)
  const result = playlistPage(
    tracks(list, (t) => (numeric(obj(t.base).album_audio_id) === id ? [] : recording(t))),
    page,
    d.total,
    list.length
  )
  if (page === 1) await songInfo(result, id, signal)
  return result
}
