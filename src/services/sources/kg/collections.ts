import type { Local } from '../../../shared/model'
import { globalInfo, published } from '../../catalogue/kgCollections'
import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { withAlbum } from '../../catalogue/collectionInfo'
import { asRows, metadata, playlistPage, resultCount, tracks, type Row } from '../../catalogue/catalogue'
import { clean, obj, kugouAuthors, remoteTrack, rowsOf } from '../../media/remote'
import { mvBinding } from '../../media/mvBinding'
import { enrich, fileHash, numeric, recording } from './records'

function albumByline(album: Row) {
  const singers = kugouAuthors(album.authors)
  return singers.length ? singers : album.author_name
}

function collectionSong(t: Row): Local[] {
  if ((t.shield != null && Number(t.shield) !== 0) || Number(t.is_publish) === 0) return []
  const hash = fileHash(t.hash),
    mix = numeric(t.mixsongid)
  if (!mix || (!hash && t.hash)) return []
  const authors = kugouAuthors(t.singerinfo || t.authors)
  const title = clean(t.name)
  const [prefix, ...parts] = title.split(' - ')
  const by = authors.map((a) => a.name)
  const name =
    parts.length && ['、', ' / ', '&'].some((s) => by.join(s) === prefix) ? parts.join(' - ') : title
  const album = obj(t.albuminfo)
  const goods = rowsOf(t.relate_goods)
  const tier = (level: number) => fileHash(goods.find((g) => Number(g.level) === level)?.hash)
  const hashes = { hqHash: tier(4), sqHash: tier(5), hrHash: tier(6) }
  return metadata(
    remoteTrack(
      'KG',
      mix,
      name,
      authors.length ? authors : t.singername,
      album.name,
      Number(t.timelen) / 1000
    ),
    t.cover || album.imgurl || obj(t.trans_param).union_cover,
    {
      kgMixId: mix,
      hash,
      credits: authors,
      releaseId: numeric(album.id) || numeric(t.album_id) || undefined,
      mvId: mvBinding('KG', t),
      ...hashes,
      qualityType: catalogueQuality('KG', hashes)
    }
  )
}
export async function globalPage(id: string, page: number, signal: AbortSignal) {
  const info = await globalInfo(id, signal)
  const offset = (page - 1) * 30
  const data = await kgCatalogue('/pubsongs/v2/get_other_list_file_nofilt', signal, {
    area_code: '1',
    begin_idx: String(offset),
    plat: '1',
    type: '1',
    mode: '1',
    personal_switch: '1',
    extend_fields: 'abtags,hot_cmt,popularization',
    pagesize: '30',
    global_collection_id: id
  })
  const header = obj(data.list_info)
  if (page === 1 || header.global_collection_id != null) published(header, id)
  if (
    resultCount(data.begin_idx) !== offset ||
    (data.global_collection_id != null && data.global_collection_id !== id) ||
    (header.list_ver != null && String(header.list_ver) !== String(info.list_ver)) ||
    resultCount(data.count) !== resultCount(info.count)
  )
    throw Error('schema id')
  const raw = asRows(data.songs)
  if (resultCount(info.count) == null || offset + raw.length > Number(info.count))
    throw Error('schema order')
  if (raw.length > 30 || raw.some((row, i) => row.sort != null && Number(row.sort) !== offset + i))
    throw Error('schema order')
  // A missing hash can only be repaired using the same published mix,
  // album and duration. A shielded row never enters the lookup batch.
  const positions = new Map<Local, number>()
  let position = offset
  const result = tracks(raw, (row) => {
    const songs = collectionSong(row)
    position++
    for (const t of songs) positions.set(t, position)
    return songs
  })
  await enrich(result.songs, signal)
  result.songs = result.songs.filter((song) => fileHash(song.remote?.hash))
  const visible = new Set(result.songs.map((song) => positions.get(song)))
  const unavailablePositions = raw.map((_, i) => offset + i + 1).filter((n) => !visible.has(n))
  return {
    ...playlistPage(result, page, data.count, raw.length),
    kg: { unavailable: unavailablePositions.length, unavailablePositions }
  }
}

async function bookInfo(id: string, signal: AbortSignal) {
  const data = await kgCatalogue(
    '/openapi/v2/broadcast',
    AbortSignal.any([signal, AbortSignal.timeout(2300)]),
    {},
    {
      data: [{ album_id: id }],
      show_album_tag: 1,
      fields:
        'album_name,album_id,category,authors,sizable_cover,intro,author_name,album_tag,mix_intro,full_intro,is_publish'
    }
  )
  const [row] = rowsOf(data.list)
  if (row && numeric(row.album_id) === id && Number(row.category) === 2 && Number(row.is_publish) === 1)
    return row
}

export async function liteAlbum(id: string, page: number, signal: AbortSignal) {
  const data = await kgCatalogue(
    '/v1/album_audio/lite',
    signal,
    {},
    {
      album_id: id,
      is_buy: '',
      page,
      pagesize: 30
    },
    'openapi.kugou.com'
  )
  const rows = asRows(data.songs)
  if (rows.some((row) => numeric(obj(row.base).album_id) !== id)) throw Error('schema id')
  const result = playlistPage(
    tracks(rows, (row) => recording(row, id)),
    page,
    data.total,
    rows.length
  )
  if (page !== 1) return result
  const info = await kgCatalogue(
    '/kmr/v2/albums',
    signal,
    {},
    {
      data: [{ album_id: id }],
      is_buy: 0,
      fields:
        'album_id,album_name,publish_date,sizable_cover,intro,language,is_publish,heat,type,quality,authors,exclusive,author_name,trans_param'
    },
    'openapi.kugou.com'
  )
  const a = rowsOf(info.list).find((row) => numeric(row.album_id) === id)
  if (!a) throw Error('schema id')
  if (Number(a.is_publish) !== 1) throw Error('restricted')
  return withAlbum(result, 'KG', id, {
    id,
    name: a.album_name,
    by: albumByline(a),
    image: a.sizable_cover || a.cover,
    language: a.language,
    text: a.intro,
    published: a.publish_date,
    tracks: data.total
  })
}

async function chapters(id: string, page: number, signal: AbortSignal, album: Row, songs: Row) {
  const d = await kgCatalogue(
    '/longaudio/v2/album_audios',
    AbortSignal.any([signal, AbortSignal.timeout(2500)]),
    {},
    {
      album_id: id,
      area_code: 1,
      tagid: 0,
      page,
      pagesize: 30
    },
    'openapi.kugou.com'
  )
  const rows = asRows(d.list)
  const original = asRows(songs.song_list)
  if (Number(d.total) !== Number(songs.total) || rows.length !== original.length) return original
  return original.map((row, i) => {
    const t = rows[i],
      base = obj(row.base),
      audio = obj(row.audio_info)
    const hash = fileHash(t.hash) || fileHash(t.hash_128)
    if (
      numeric(t.album_id) !== id ||
      !numeric(t.album_audio_id) ||
      numeric(t.album_audio_id) !== numeric(base.album_audio_id) ||
      Number(t.is_publish) !== 1 ||
      !hash ||
      (audio.hash && fileHash(audio.hash).toLowerCase() !== hash.toLowerCase())
    )
      return row
    return {
      ...row,
      audio_info: { ...t, ...audio, hash },
      album_info: { album_name: album.album_name, cover: album.sizable_cover, ...obj(row.album_info) },
      extend: { ...obj(row.extend), sort: numeric(t.sort) || obj(row.extend).sort }
    }
  })
}

export async function albumPage(id: string, page: number, signal: AbortSignal) {
  if (!numeric(id)) throw Error('id')
  const d = await kgCatalogue('/openapi/v1/union/album/audios', signal, {
    album_id: id,
    page: String(page),
    pagesize: '30',
    is_buy: '0',
    area_code: '1',
    show_album_info: '1',
    show_album_tags: '1',
    show_short_intro_v2: '1',
    show_dycover: '1',
    show_classical_author: '1',
    show_album_audios_timelength: '1',
    show_awards: '1'
  })
  const a = obj(d.album_info),
    songs = obj(d.song_data)
  if (!a.album_id) throw Error('schema')
  if (numeric(a.album_id) !== id) throw Error('schema id')
  if (Number(a.is_publish) === 0) throw Error('restricted')
  let rows = asRows(songs.song_list)
  if (rows.some((t) => numeric(obj(t.base).album_id) !== id)) throw Error('schema id')
  const book =
    Number(a.category) === 2 && page === 1 ? bookInfo(id, signal).catch(() => undefined) : undefined
  if (Number(a.category) === 2) {
    rows = await chapters(id, page, signal, a, songs).catch(() => rows)
    signal.throwIfAborted()
  }
  const result = playlistPage(
    tracks(rows, (t) => recording(t, id)),
    page,
    songs.total,
    rows.length
  )
  if (page !== 1) return result
  const info = await book
  signal.throwIfAborted()
  const tags = rowsOf(a.album_tags)
    .map((t) => clean(t.desc))
    .filter(Boolean)
  for (const tag of rowsOf(info?.album_tag))
    if (Number(tag.hidden) === 0 && clean(tag.tag_name)) tags.push(clean(tag.tag_name))
  return withAlbum(result, 'KG', id, {
    id,
    name: a.album_name,
    by: albumByline(a),
    owner: rowsOf(a.authors)[0]?.author_id,
    company: a.publish_company,
    language: a.language,
    image: a.sizable_cover || a.cover,
    text: clean(info?.full_intro) || a.intro || info?.intro,
    tags: [...new Set(tags)],
    published: a.publish_date,
    tracks: songs.total
  })
}
