import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { asRows, get, tiles, type Results, playlistPage, tracks, metadata } from '../../catalogue/catalogue'
import { temporary, numeric, recording, fileHash, videoDetails, audioDetails } from './records'
import { obj, rowsOf, clean, remoteTrack, kugouAuthors } from '../../media/remote'
import { pagination, bookShelf, bookSearch } from './bookShelf'
import { scoreCatalogue } from './scoreCatalogue'
import { similar, songInfo } from './songDetails'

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
  return tiles(
    'KG',
    'rank',
    list.filter((t) => Number(t.is_publish) !== 0),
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
