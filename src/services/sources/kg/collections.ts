import type { Local } from '../../../shared/model'
import { globalInfo, published } from '../../catalogue/kgCollections'
import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { withAlbum } from '../../catalogue/collectionInfo'
import { asRows, metadata, playlistPage, resultCount, tracks, type Row } from '../../catalogue/catalogue'
import { clean, obj, kugouAuthors, remoteTrack, rowsOf } from '../../media/remote'
import { mvBinding } from '../../media/mvBinding'
import { enrich, fileHash, numeric, recording } from './records'

function collectionSong(t: Row): Local[] {
  if (Number(t.shield)) return []
  const hash = fileHash(t.hash),
    mix = numeric(t.mixsongid)
  if (!hash || !mix) return []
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
  const result = tracks(raw, collectionSong)
  await enrich(result.songs, signal)
  return {
    ...playlistPage(result, page, data.count, raw.length),
    kg: { unavailable: raw.length - result.songs.length }
  }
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
  const rows = asRows(songs.song_list)
  if (rows.some((t) => numeric(obj(t.base).album_id) !== id)) throw Error('schema id')
  const result = playlistPage(
    tracks(rows, (t) => recording(t, id)),
    page,
    songs.total,
    rows.length
  )
  if (page !== 1) return result
  return withAlbum(result, 'KG', id, {
    id,
    name: a.album_name,
    by: a.author_name,
    owner: rowsOf(a.authors)[0]?.author_id,
    company: a.publish_company,
    language: a.language,
    image: a.sizable_cover || a.cover,
    text: a.intro,
    tags: rowsOf(a.album_tags).map((t) => t.desc),
    published: a.publish_date,
    tracks: songs.total
  })
}
