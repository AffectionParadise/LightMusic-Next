import { validPlaylistId } from '../../shared/playlist'
import { kgCatalogue } from './kgCatalogue'
import { collectionInfo } from './collectionInfo'
import { get, type Row } from './catalogue'
import { obj, rowsOf } from '../media/remote'

export const collectionId = (id: string) => /^collection_[\w-]{1,69}$/.test(id)
export function published(row: Row, id: string) {
  if (row.global_collection_id !== id) throw Error('schema id')
  if (
    Number(row.status) !== 1 ||
    Number(row.is_pri) !== 0 ||
    Number(row.is_drop) !== 0 ||
    Number(row.is_publish) !== 1
  )
    throw Error('restricted')
}
export async function globalInfo(id: string, signal: AbortSignal) {
  if (!collectionId(id) || !validPlaylistId('KG', id)) throw Error('id')
  const data = await kgCatalogue(
    '/v3/get_list_info',
    signal,
    {},
    {
      data: [{ global_collection_id: id }],
      userid: 0,
      token: ''
    },
    'pubsongs.kugou.com'
  )
  const item = rowsOf(data.list).find((t) => t.global_collection_id === id)
  if (!item) throw Error(Array.isArray(data.list) ? 'schema id' : 'schema')
  published(item, id)
  return item
}
export class MissingKugouCommentId extends Error {}

// The comments service requires the numeric ID. Check both directions before
// leaving a global collection, without ever using that ID for its song pages.
export async function commentPlaylistId(id: string, signal: AbortSignal) {
  const row = await globalInfo(id, signal)
  let value = row.specialid
  if (value == null || value === 0 || value === '0' || value === '') {
    // Some published lists only expose the mapping in the public v5 metadata.
    // An owner's private list number is never a comment ID.
    const info = await get(
      'https://mobiles.kugou.com/api/v5/special/info_v2?specialid=0&global_specialid=' +
        encodeURIComponent(id) + '&srcappid=2919',
      signal
    )
    const mapped = obj(info.data)
    const errors = [info.errcode, info.err_code, info.error_code]
      .filter(code => code != null && code !== 0 && code !== '0')
    if ((info.status === 0 || info.status === '0') && errors.every(code => code === 1001 || code === '1001'))
      throw new MissingKugouCommentId()
    if ((info.status !== 1 && info.status !== '1') || errors.length) throw Error('schema')
    if (mapped.global_specialid !== id) throw Error('schema id')
    value = mapped.specialid
    if (value == null || value === 0 || value === '0' || value === '') throw new MissingKugouCommentId()
  }
  if (typeof value !== 'string' && typeof value !== 'number') throw Error('schema id')
  const special = String(value)
  if (!/^[1-9]\d{0,15}$/.test(special) || !Number.isSafeInteger(Number(special))) throw Error('schema id')
  const r = await get('https://mobiles.kugou.com/api/v3/special/info?specialid=' + special, signal)
  if (Number(r.status) !== 1) throw Error('restricted')
  const data = obj(r.data)
  if ((data.specialid !== special && data.specialid !== Number(special)) || data.global_specialid !== id)
    throw Error('schema id')
  return special
}
export function playlistInfo(id: string, signal: AbortSignal) {
  if (!collectionId(id)) return
  return globalInfo(id, signal)
    .then((row) =>
      collectionInfo('KG', id, {
        id: row.global_collection_id,
        name: row.name,
        by: row.list_create_username,
        image: row.pic,
        tags: rowsOf(row.musiclib_tags).map((t) => t.tag_name),
        text: row.intro,
        tracks: row.count
      })
    )
    .catch(async (error) => {
      signal.throwIfAborted()
      // Short global IDs from older directories may only have v5 metadata.
      if (!(error instanceof Error) || error.message !== 'schema') throw error
      const r = await get(
        'https://mobiles.kugou.com/api/v5/special/info_v2?specialid=0&global_specialid=' +
          id +
          '&srcappid=2919',
        signal
      )
      const t = obj(r.data)
      if (Number(r.status) !== 1 || t.global_specialid !== id) throw Error('schema id')
      return collectionInfo('KG', id, {
        id,
        name: t.specialname,
        by: t.nickname,
        image: t.imgurl,
        tracks: t.songcount,
        plays: t.total_play_count ?? t.playcount,
        tags: t.tags,
        text: t.intro
      })
    })
}
