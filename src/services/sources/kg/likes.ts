import type { AccountClient, Self, ProviderAccount } from '../../integrations/sourceAccount'
import { obj, rowsOf } from '../../media/remote'
import { authorized, gateway } from './api'
import { audioDetails, recording, numeric, fileHash } from './records'

const cloud = 'cloudlist.service.kugou.com'
// Remember only which catalogue page to recheck, never reuse a previous count.
const emptyPages = new WeakMap<AbortSignal, Map<string, number>>()
function countOf(value: unknown) {
  return (typeof value === 'number' || typeof value === 'string') &&
    /^(0|[1-9]\d*)$/.test(String(value)) &&
    Number.isSafeInteger(Number(value))
    ? Number(value)
    : NaN
}
function owned(row: Record<string, unknown>, user: Self) {
  return String(row.list_create_userid) === user.id && countOf(row.type) === 0 && countOf(row.is_del) === 0
}
function fileCount(row: Record<string, unknown>) {
  const count = countOf(row.count)
  return row.file_count == null || countOf(row.file_count) === count ? count : NaN
}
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
  const hints = emptyPages.get(client.signal) ?? new Map<string, number>()
  emptyPages.set(client.signal, hints)
  for (const row of rows) {
    const id = numeric(row.listid)
    if (!id) continue
    hints.delete(id)
    if (owned(row, user) && fileCount(row) === 0) hints.set(id, page)
  }
  for (const id of hints.keys()) {
    if (hints.size <= 1500) break
    hints.delete(id)
  }
  const total = countOf(data.total ?? data.count ?? data.list_count ?? data.ctotal)
  return {
    rows,
    more: rows.length > 0 && (Number.isFinite(total) ? total > page * 30 : rows.length === 30)
  }
}
export async function playlistMembers(client: AccountClient, user: Self, list: string, page: number) {
  const hint = emptyPages.get(client.signal)?.get(list)
  if (hint && page === 1) {
    const { rows } = await library(client, user, hint)
    const matches = rows.filter((row) => numeric(row.listid) === list)
    if (matches.length !== 1 || !owned(matches[0], user)) throw Error('changed')
    if (fileCount(matches[0]) === 0) return { ids: [], more: false }
  }
  return members(client, user, list, page)
}
// The member endpoint limits the whole session. Wait until the previous
// response has installed any cooldown before sending another page.
type MemberRead = {
  client: AccountClient
  owner: string
  list: string
  page: number
  result: ReturnType<typeof readMembers>
}
const pendingMembers = new WeakMap<AbortSignal, MemberRead>()
export async function members(client: AccountClient, user: Self, list: string, page: number, fresh = false) {
  if (!numeric(list)) throw Error('invalid')
  const { signal } = client
  for (;;) {
    signal.throwIfAborted()
    const current = pendingMembers.get(signal)
    if (!current) break
    // A directory operation may wrap fetch with its own cancellation signal.
    // A write always needs its own fresh membership check.
    if (!fresh && current.client === client && current.owner === user.id &&
        current.list === list && current.page === page) return current.result
    await current.result.catch(() => undefined)
  }
  const result = readMembers(client, user, list, page)
  pendingMembers.set(signal, { client, owner: user.id, list, page, result })
  try {
    return await result
  } finally {
    pendingMembers.delete(signal)
  }
}
async function readMembers(client: AccountClient, user: Self, list: string, page: number) {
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
  const rawCount = data.count ?? data.total ?? data.file_count
  const count = countOf(rawCount)
  if (rawCount != null && !Number.isFinite(count)) throw Error('invalid')
  return { rows, ids, count, more: Number.isSafeInteger(count) ? count > page * 100 : rows.length === 100 }
}

// is_def=1 is the default collection. Only the owner's system list with
// is_def=2 is a heart list. Names and is_mine are not stable identifiers.
export async function heartList(client: AccountClient, user: Self) {
  let page = 1
  let catalog = await library(client, user, page)
  const heart = (row: Record<string, unknown>) => countOf(row.is_def) === 2 && owned(row, user)
  while (!catalog.rows.some(heart) && catalog.more) {
    if (page >= 20) throw Error('limit')
    catalog = await library(client, user, ++page)
  }
  const matches = catalog.rows.filter(heart)
  const list = numeric(matches[0]?.listid)
  if (
    matches.length !== 1 ||
    !list ||
    catalog.rows.filter((row) => numeric(row.listid) === list).length !== 1
  )
    throw Error('changed')
  const count = fileCount(matches[0])
  if (!Number.isFinite(count)) throw Error('changed')
  if (count > 10000) throw Error('limit')
  return { list, count }
}
// Ordinary playlists share the member transport with hearts but not the
// target selection. Default, saved, album and unclassified rows stay read-only.
export function ordinary(row: Record<string, unknown>, user: Self) {
  return owned(row, user) && countOf(row.is_def) === 0 && !!numeric(row.listid) &&
    !numeric(row.musiclib_id) && !numeric(row.album_id) && Number.isSafeInteger(fileCount(row)) &&
    fileCount(row) <= 10000
}
async function personalList(client: AccountClient, user: Self, list: string) {
  if (!numeric(list)) throw Error('changed')
  let count: number | undefined
  for (let page = 1; ; page++) {
    const { rows, more } = await library(client, user, page)
    for (const row of rows) {
      if (numeric(row.listid) !== list) continue
      if (!ordinary(row, user) || count !== undefined) throw Error('changed')
      count = fileCount(row)
    }
    if (!more) break
    if (page >= 20) throw Error('limit')
  }
  if (count === undefined) throw Error('changed')
  return { list, count }
}
async function snapshot(client: AccountClient, user: Self, forWrite = false, target?: string) {
  const { list, count } = target === undefined
    ? await heartList(client, user)
    : await personalList(client, user, target)
  const files = new Map<string, string>()
  // A fresh, owner-verified zero is authoritative for display and preview only.
  // A mutation still needs the full member response, even for an empty list.
  if (!count && !forWrite) return { list, files }
  for (let page = 1; page <= Math.max(1, Math.ceil(count / 100)); page++) {
    const chunk = await members(client, user, list, page, forWrite)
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
async function mutate(client: AccountClient, id: string, value: boolean, user: Self, target?: string) {
  if (!numeric(id)) throw Error('invalid')
  const { list, files } = await snapshot(client, user, true, target)
  if (files.has(id) === value) return
  client.signal.throwIfAborted()
  const base = { ...credentials(client, user), listid: Number(list), list_ver: 0, type: 0 }
  if (!value) {
    const fileid = files.get(id)
    if (!fileid || [...files.values()].filter((x) => x === fileid).length !== 1) throw Error('changed')
    await gateway(client, '/v4/delete_songs', cloud, { ...base, data: [{ fileid: Number(fileid) }] })
    files.delete(id)
    return files
  }
  const song = (await resolve(client, [id]))[0]?.remote
  if (!song || song.id !== id || !fileHash(song.hash) || !numeric(song.releaseId))
    throw Error('unavailable')
  client.signal.throwIfAborted()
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
  files.set(id, '')
  return files
}
export const like: NonNullable<ProviderAccount['like']> = async (client, id, value, user) => {
  await mutate(client, id, value, user)
}
export const member: NonNullable<ProviderAccount['member']> = async (client, user, list, id, add) => {
  if (!numeric(list)) throw Error('unsupported')
  const expected = await mutate(client, id, add, user, list)
  if (!expected) return
  const after = await snapshot(client, user, true, list)
  if (after.files.size !== expected.size || [...expected.keys()].some(key => !after.files.has(key)))
    throw Error('uncertain')
}
