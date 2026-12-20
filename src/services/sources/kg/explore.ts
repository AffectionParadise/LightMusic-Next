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
import { scoreCatalogue } from './scoreCatalogue'
import { downloadTiers } from './availability'

const pagination = (page: number) => ({ page: String(page), pagesize: '30' })
export async function charts(signal: AbortSignal, recommended = false) {
  let list
  try {
    if (recommended) {
      const d = await kgCatalogue('/mobileservice/api/v5/rank/rec_rank_list', signal)
      list = asRows(d.list)
    } else {
      const d = await kgCatalogue('/ocean/v6/rank/list', signal, {
        plat: '2',
        withsong: '1',
        parentid: '0'
      })
      list = asRows(d.info)
    }
  } catch (error) {
    signal.throwIfAborted()
    if (recommended || !temporary(error)) throw error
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

export async function chartInfo(id: string, signal: AbortSignal, period = '0'): Promise<Results['kg']> {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2500)])
  const query = { rankid: id, rank_cid: period }
  const [info, issues] = await Promise.all([
    kgCatalogue('/ocean/v6/rank/info', budget, { ...query, with_album_img: '1', zone: '' }).catch(
      () => undefined
    ),
    kgCatalogue('/ocean/v6/rank/vol', budget, {
      ...query,
      rank_cid: '0',
      ranktype: '1',
      type: '0',
      plat: '2'
    }).catch(() => undefined)
  ])
  signal.throwIfAborted()
  if (!info || numeric(info.rankid) !== id || Number(info.is_publish) === 0) return
  if (period !== '0' && (numeric(info.rank_cid) !== period || Number(info.is_limit_view_vol) !== 0)) return
  const vols =
    issues &&
    numeric(info.rank_cid) &&
    (period !== '0' || numeric(issues.rank_cid) === numeric(info.rank_cid))
      ? rowsOf(issues.info)
          .flatMap((y) => rowsOf(y.vols))
          .slice(0, 400)
      : []
  const issue = vols.find((v) => numeric(v.volid) === numeric(info.rank_cid))
  return {
    intro: clean(info.intro).slice(0, 600),
    issue: clean(issue?.outer_text),
    periods: Number(info.is_limit_view_vol)
      ? []
      : vols
          .filter((v) => v !== issue && numeric(v.volid) && clean(v.outer_text))
          .map((v) => ({ id: id + '_' + numeric(v.volid), name: clean(v.outer_text).slice(0, 80) }))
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

async function videoDetails(ids: string[], signal: AbortSignal) {
  const { appid, clientver, clienttime, mid, uuid, key } = kgClient()
  const d = await kgCatalogue(
    '/v1/video',
    AbortSignal.any([signal, AbortSignal.timeout(2400)]),
    {},
    {
      appid,
      clientver,
      clienttime,
      mid,
      uuid,
      dfid: '-',
      token: '',
      key,
      show_resolution: 1,
      data: ids.map((video_id) => ({ video_id }))
    },
    'kmr.service.kugou.com'
  )
  return rowsOf(d.list)
}

async function linkedVideos(mix: string, signal: AbortSignal) {
  const raw = await kgCatalogue(
    '/kmr/v1/audio/mv',
    signal,
    {},
    {
      data: [{ album_audio_id: mix }],
      fields: ''
    },
    'openapi.kugou.com'
  )
  const list = rowsOf(Array.isArray(raw.list) && raw.list.length === 1 ? raw.list[0] : [])
  const videos = new Map<string, number>()
  for (const row of list.slice(0, 30)) {
    const id = numeric(row.video_id)
    if (
      id &&
      numeric(row.album_audio_id) === mix &&
      Number(row.__status) === 1 &&
      Number(row.is_publish) === 1
    )
      videos.set(id, Number(row.duration))
  }
  if (!videos.size) return []
  const details = await videoDetails([...videos.keys()], signal)
  return tracks(details, (row) => {
    const id = numeric(row.video_id),
      duration = Number(row.timelength)
    const hash = fileHash(row.mkv_sd_hash) || fileHash(row.mkv_qhd_hash)
    if (
      !hash ||
      !videos.has(id) ||
      numeric(row.album_audio_id) !== mix ||
      Number(row.is_publish) !== 1 ||
      Number(row.deleted) !== 0 ||
      !(duration > 0) ||
      !(Math.abs(videos.get(id)! - duration) <= 2000)
    )
      return []
    const artists = kugouAuthors(row.authors)
    return metadata(
      remoteTrack(
        'KG',
        hash,
        row.video_name,
        artists.length ? artists : row.author_name,
        'MV',
        duration / 1000,
        true
      ),
      row.hdpic || row.cover,
      { hash, credits: artists }
    )
  }).songs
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
  const ids = rows
    .filter((t) => (mix ? numeric(t.MixSongID) === mix : !t.Duration || !t.Pic))
    .map((t) => numeric(t.MvID))
    .filter(Boolean)
    .slice(0, 30)
  const details = ids.length ? await videoDetails([...new Set(ids)], signal).catch(() => []) : []
  signal.throwIfAborted()
  const result = tracks(rows, (t) => {
    const hash = fileHash(t.MvHash),
      artists = kugouAuthors(t.Singers)
    if (!hash || (mix && numeric(t.MixSongID) !== mix)) return []
    const matches = details.filter((row) => numeric(row.video_id) === numeric(t.MvID) && numeric(t.MvID))
    const detail = matches.length === 1 ? matches[0] : undefined
    const duration = Number(detail?.timelength) / 1000
    if (
      detail &&
      (Number(detail.is_publish) !== 1 ||
        Number(detail.deleted) !== 0 ||
        (mix && numeric(detail.album_audio_id) !== mix) ||
        ![detail.mkv_sd_hash, detail.mkv_qhd_hash].some(
          (h) => fileHash(h).toLowerCase() === hash.toLowerCase()
        ) ||
        (t.Duration && duration > 0 && Math.abs(duration - Number(t.Duration)) > 2))
    )
      return []
    const cover = /^\d{10,40}\.jpe?g$/i.test(clean(t.Pic))
      ? 'https://imge.kugou.com/mvhdpic/400/' + t.Pic
      : t.Pic
    return metadata(
      remoteTrack(
        'KG',
        hash,
        t.MvName,
        artists.length ? artists : t.SingerName,
        'MV',
        t.Duration || duration,
        true
      ),
      cover || detail?.hdpic || detail?.cover,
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
    kgCatalogue('/count/v1/audio/exponent', budget, { mixsongid: id, lastday: '30', srcappid: '2919' })
      .then((d) => {
        const days = new Map<string, number>()
        for (const row of rowsOf(d.lists).slice(0, 30)) {
          const seconds = Number(row.date),
            score = Number(row.exponent)
          if (
            !Number.isSafeInteger(seconds) ||
            seconds < 946684800 ||
            seconds > Date.now() / 1000 ||
            row.exponent == null ||
            !Number.isFinite(score) ||
            score < 0
          )
            continue
          const date = new Date((seconds + 8 * 3600) * 1000).toISOString().slice(0, 10)
          days.set(date, score)
        }
        kg.trend = [...days]
          .map(([date, score]) => ({ date, score }))
          .sort((a, b) => a.date.localeCompare(b.date))
      })
      .catch(() => undefined),
    kgCatalogue(
      '/ocean/v6/song/rank_data',
      budget,
      { album_audio_id: id, is_get_all: '1', srcappid: '2919' },
      { stats_keys: 'song_kg_rank_cn_style' }
    )
      .then((d) => {
        kg.charts = rowsOf(d.normal_list)
          .slice(0, 60)
          .flatMap((row) => {
            const highest = resultCount(row.highest_rank),
              times = resultCount(row.rank_times)
            const rank = numeric(row.rank_id),
              name = clean(row.rank_name).slice(0, 80)
            return numeric(row.album_audio_id) === id && rank && name && highest && times
              ? [{ id: rank, name, highest, times }]
              : []
          })
      })
      .catch(() => undefined),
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
            album &&
            downloadTiers(id, album, hash, budget)
              .then((tiers) => {
                if (tiers) kg.downloadTiers = tiers
              })
              .catch(() => undefined),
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

async function bookShelf(term: string, page: number, signal: AbortSignal): Promise<Results> {
  const rank = /^rank_([1-9]\d{0,8})$/.exec(term)?.[1]
  if (!rank && term !== 'week' && term !== 'daily' && !numeric(term)) throw Error('id')
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2500)])
  const [data, tags, cards] = await Promise.all([
    rank
      ? undefined
      : term === 'daily'
        ? kgCatalogue(
            '/longaudio/v1/home_new/daily_recommend',
            signal,
            { module_id: '1', size: '30', page: String(page) },
            {}
          )
        : term === 'week'
          ? kgCatalogue(
              '/longaudio/v1/home_new/week_new_albums_recommend',
              signal,
              {},
              { album_playlist: [] }
            )
          : kgCatalogue('/longaudio/v1/album/list', signal, {
              api_ver: '2',
              gender: '0',
              sort: '0',
              tag_id: term,
              free: '1',
              status: '0',
              page: String(page),
              page_size: '30'
            }),
    page === 1
      ? kgCatalogue(
          '/v3/list_audiobook_tags',
          budget,
          { platform: 'android' },
          undefined,
          'longaudio.kugou.com'
        ).catch(() => undefined)
      : undefined,
    page === 1
      ? kgCatalogue('/longaudio/v1/home_new/rank_card_recommend', rank ? signal : budget, {
          platform: 'ios'
        }).catch((error) => {
          if (rank) throw error
          return undefined
        })
      : undefined
  ])
  signal.throwIfAborted()
  const ranks = rowsOf(cards?.list).slice(0, 20)
  const card = ranks.find((t) => numeric(t.rank_id) === rank)
  if (rank && !card) throw Error('schema id')
  const rows = rank
    ? card?.albums
    : term === 'week'
      ? data?.list
      : term === 'daily'
        ? data?.albums
        : data?.data_list
  const groups = rowsOf(tags?.list).slice(0, 40)
  const topics = new Map<string, string>()
  for (const group of groups) {
    const parent = clean(group.tag_name).slice(0, 40)
    if (parent && numeric(group.tag_id)) topics.set(numeric(group.tag_id), parent)
    for (const child of rowsOf(group.son).slice(0, 50)) {
      const id = numeric(child.tag_id),
        name = clean(child.tag_name).slice(0, 40)
      if (id && name && topics.size < 500) topics.set(id, parent + ' / ' + name)
    }
  }
  return {
    ...tiles('KG', 'album', rows, (t) => [
      numeric(t.album_id),
      t.album_name,
      clean(t.intro || t.recommend_name || t.author_name).slice(0, 120),
      t.sizable_cover,
      { trackCount: resultCount(t.audio_total) }
    ]),
    more: !rank && term !== 'week' && Number(data?.is_end) === 0,
    kg: {
      tags: [...topics].map(([id, name]) => ({ id, name })),
      bookRanks: ranks.flatMap((t) => {
        const id = numeric(t.rank_id),
          name = clean(t.rank_name).slice(0, 50)
        return id && name ? [{ id: 'rank_' + id, name }] : []
      })
    }
  }
}

async function bookSearch(page: number, signal: AbortSignal, term: string) {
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
  throw Error('id')
}

export async function extraPage(
  kind: string,
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  if (kind === 'kgBooksId') return bookShelf(term, page, signal)
  if (kind === 'kgBookSearch' && term.trim()) return bookSearch(page, signal, term)
  if (kind === 'kgSheetsId') return scoreCatalogue(term, page, signal)
  if (kind === 'kgCollaboratorsId' && numeric(term)) {
    const data = await kgCatalogue(
      '/kmrservicep2/v2/author',
      signal,
      { srcappid: '2919' },
      { data: [{ author_id: term }], query: 'authorPage' }
    )
    const author = rowsOf(data.list).find((t) => numeric(obj(t.base).author_id) === term)
    if (!author || Number(obj(author.base).is_publish) !== 1) throw Error('schema id')
    return {
      ...tiles('KG', 'artist', rowsOf(author.author_cooperate), (row) => {
        const b = obj(row.base),
          id = numeric(b.author_id)
        return [
          id !== term && Number(b.is_publish) !== 0 ? id : '',
          b.author_name,
          obj(row.other).cooperate_audio_total_desc,
          b.avatar
        ]
      }),
      more: false
    }
  }
  if (kind === 'kgAlbumsId') {
    const [id, order] = term.split('_')
    if (!numeric(id) || !['1', '3'].includes(order) || term !== id + '_' + order) throw Error('id')
    const data = await kgCatalogue(
      '/kmr/v1/author/albums',
      signal,
      {},
      {
        author_id: id,
        pagesize: 30,
        page,
        sort: Number(order),
        category: 1,
        area_code: 'all'
      },
      'openapi.kugou.com'
    )
    const rows = asRows(data.list)
    const result = tiles(
      'KG',
      'album',
      rows.filter((t) => Number(t.is_publish) === 1),
      (t) => [numeric(t.album_id), t.album_name, t.publish_date, t.sizable_cover || t.cover]
    )
    return playlistPage(result, page, data.total, rows.length)
  }
  if (kind === 'kgRecentId') return artistSongs(term, page, signal, '2')
  if (kind === 'kgVideosId') return videos(term, page, signal)
  if (kind === 'songVideosId' && numeric(term)) {
    const rows = await audioDetails([term], signal)
    const row = rows.find((t) => numeric(obj(t.base).album_audio_id) === term)
    const title = clean(obj(row?.base).songname)
    if (!title) throw Error('schema id')
    const [direct, search] = await Promise.allSettled([
      linkedVideos(term, signal),
      mvSearch(title, 1, signal, term)
    ])
    signal.throwIfAborted()
    const songs = direct.status === 'fulfilled' ? direct.value : []
    if (search.status === 'rejected' && !songs.length) throw search.reason
    const unique = new Map<string, (typeof songs)[number]>()
    for (const t of [...songs, ...(search.status === 'fulfilled' ? search.value.songs : [])]) {
      const hash = fileHash(t.remote?.hash).toLowerCase()
      if (hash && !unique.has(hash)) unique.set(hash, t)
    }
    return { items: [], songs: [...unique.values()], more: false }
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
