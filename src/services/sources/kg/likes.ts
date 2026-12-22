import type { AccountClient, Self, ProviderAccount } from '../../integrations/sourceAccount'
import { obj, rowsOf } from '../../media/remote'
import { authorized, gateway } from './api'
import { audioDetails, recording, numeric, fileHash } from './records'

const cloud = 'cloudlist.service.kugou.com'
export function credentials(client: AccountClient, user: Self) {
  const { userid, token } = authorized(client)
  if (String(userid) !== user.id) throw Error('changed')
  return { userid, token }
}
export async function library(client: AccountClient, user: Self, page: number) {
  const data = await gateway(
    client,
    '/v7/get_all_list',
    cloud,
    { ...credentials(client, user), total_ver: 979, type: 2, page, pagesize: 30 },
    { plat: '1' }
  )
  if (String(data.userid) !== user.id) throw Error('changed')
  if (!Array.isArray(data.info)) throw Error('invalid')
  const rows = rowsOf(data.info)
  if (rows.length !== data.info.length) throw Error('invalid')
  return { rows, more: Number(data.total ?? data.count ?? data.list_count ?? data.ctotal) > page * 30 }
}
export async function members(client: AccountClient, user: Self, list: string, page: number) {
  if (!numeric(list)) throw Error('invalid')
  const data = await gateway(client, '/v4/get_list_all_file_v3', cloud, {
    listid: Number(list),
    ...credentials(client, user),
    type: 0,
    page,
    pagesize: 100,
    area_code: 1,
    allplatform: 1,
    show_cover: 1
  })
  if (
    (data.userid != null && String(data.userid) !== user.id) ||
    (data.listid != null && String(data.listid) !== list)
  )
    throw Error('changed')
  const raw = data.info ?? data.list ?? data.files
  if (!Array.isArray(raw)) throw Error('invalid')
  const rows = rowsOf(raw)
  if (rows.length !== raw.length) throw Error('invalid')
  const ids = rows.map((r) => numeric(r.mixsongid ?? r.album_audio_id ?? r.mix_song_id))
  const count = Number(data.count ?? data.total ?? data.file_count)
  return { rows, ids, count, more: Number.isSafeInteger(count) ? count > page * 100 : rows.length === 100 }
}

// is_def=1 is the default collection. Only the owner's system list with
// is_def=2 is a heart list. Names and is_mine are not stable identifiers.
export async function heartList(client: AccountClient, user: Self) {
  const { rows } = await library(client, user, 1)
  const matches = rows.filter(
    (r) =>
      Number(r.is_def) === 2 &&
      Number(r.is_del) === 0 &&
      Number(r.type) === 0 &&
      String(r.list_create_userid) === user.id
  )
  const list = numeric(matches[0]?.listid),
    count = Number(matches[0]?.count)
  if (
    matches.length !== 1 ||
    !list ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    matches[0]?.count == null
  )
    throw Error('changed')
  if (count > 10000) throw Error('limit')
  return { list, count }
}
async function snapshot(client: AccountClient, user: Self) {
  const { list, count } = await heartList(client, user)
  const files = new Map<string, string>()
  for (let page = 1; page <= Math.max(1, Math.ceil(count / 100)); page++) {
    const chunk = await members(client, user, list, page)
    if (Number.isSafeInteger(chunk.count) && chunk.count !== count) throw Error('changed')
    if (chunk.rows.length !== Math.min(100, count - files.size)) throw Error('changed')
    for (const [i, id] of chunk.ids.entries()) {
      if (!id || files.has(id)) throw Error('changed')
      files.set(id, numeric(chunk.rows[i].fileid))
    }
  }
  if (files.size !== count) throw Error('changed')
  return { list, files }
}
export async function likes(client: AccountClient, user: Self) {
  return [...(await snapshot(client, user)).files.keys()]
}
export async function resolve(client: AccountClient, ids: string[]) {
  const valid = ids.filter((id) => numeric(id))
  const tracks = []
  for (let i = 0; i < valid.length; i += 30) {
    const batch = valid.slice(i, i + 30)
    const rows = await audioDetails(batch, client.signal)
    for (const r of rows)
      if (batch.includes(numeric(obj(r.base).album_audio_id))) tracks.push(...recording(r))
  }
  const map = new Map(tracks.map((t) => [t.remote?.id, t]))
  return valid.flatMap((id) => map.get(id) ?? [])
}
export const like: NonNullable<ProviderAccount['like']> = async (client, id, value, user) => {
  if (!numeric(id)) throw Error('invalid')
  const song = value ? (await resolve(client, [id]))[0]?.remote : undefined
  const { list, files } = await snapshot(client, user)
  if (files.has(id) === value) return
  const base = { ...credentials(client, user), listid: Number(list), list_ver: 0, type: 0 }
  if (!value) {
    const fileid = files.get(id)
    if (!fileid || [...files.values()].filter((x) => x === fileid).length !== 1) throw Error('changed')
    await gateway(client, '/v4/delete_songs', cloud, { ...base, data: [{ fileid: Number(fileid) }] })
    return
  }
  if (!song || song.id !== id || !fileHash(song.hash) || !numeric(song.releaseId))
    throw Error('unavailable')
  const data = [
    {
      number: 1,
      name: song.artist + ' - ' + song.name,
      hash: song.hash,
      size: 0,
      sort: 0,
      timelen: 0,
      bitrate: 0,
      album_id: Number(song.releaseId),
      mixsongid: Number(id)
    }
  ]
  await gateway(
    client,
    '/cloudlist.service/v6/add_song',
    undefined,
    { ...base, slow_upload: 1, scene: 'false;null', data },
    { last_time: String(Math.floor(Date.now() / 1000)), last_area: 'gztx' }
  )
}
