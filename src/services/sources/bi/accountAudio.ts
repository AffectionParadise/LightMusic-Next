import type { AccountClient, AccountItem, ProviderAccount } from '../../integrations/sourceAccount'
import { accountCard, cardText } from '../../integrations/accountCards'
import { audioSong } from '../../media/biliAudio'
import { obj, rowsOf } from '../../media/remote'
import { accountId, list } from './accountMedia'
import { readData, write } from './accountRequest'
import { audio as audioBase } from './common'

const audioId = (id: string) => /^[1-9]\d{0,22}$/.test(id)
type Folder = ReturnType<typeof obj>
const folderId = (row: Folder) => accountId(row.id ?? row.sid ?? row.menuId)

function idValues(value: unknown) {
  return (Array.isArray(value) ? value : []).map((item) => {
    const row = obj(item)
    return String(row.id ?? row.sid ?? item)
  }).filter(audioId)
}
async function audioMembers(client: AccountClient, folder: string) {
  const info = obj(await readData(client, audioBase + 'collections/info?sid=' + folder))
  const id = info.id ?? info.sid ?? info.menuId
  if (id != null && accountId(id) !== folder) throw Error('changed')
  const members = memberSnapshot(info)
  if (!members) throw Error('invalid')
  return members
}
async function resolveAudio(client: AccountClient, ids: string[]) {
  const tracks = await Promise.all(
    [...new Set(ids)].filter(audioId).slice(0, 30).map(async (id) => {
      const row = obj(await readData(client, audioBase + 'song/info?sid=' + id))
      return String(row.id ?? '') === id ? audioSong(row) : []
    })
  )
  return tracks.flat()
}

function memberSnapshot(row: Folder) {
  if (!Array.isArray(row.sids)) return
  const ids = idValues(row.sids)
  return ids.length === row.sids.length && !(Number(row.song ?? row.count) > ids.length) ? ids : undefined
}

async function folders(client: AccountClient, page: number, size: number) {
  const data = obj(await readData(client, audioBase + 'collections/list?pn=' + page + '&ps=' + size))
  const raw = list(data.data ?? data.list ?? data.collections, data.totalSize)
  const rows = rowsOf(raw)
  // 空收藏夹的首页可能标为第 0 页。只有总数和原始列表都为空时才接受，续页仍须匹配请求页码。
  const emptyFirst = page === 1 && data.curPage === 0 && data.totalSize === 0 && raw.length === 0
  if (!emptyFirst && data.curPage != null && Number(data.curPage) !== page) throw Error('changed')
  const total = data.totalSize == null ? undefined : Number(data.totalSize)
  if (total != null && (!Number.isSafeInteger(total) || total < 0)) throw Error('invalid')
  return { rows, count: raw.length, total, more: total != null && page * size < total }
}

export async function audioCollections(client: AccountClient, page: number) {
  const { rows, count, more } = await folders(client, page, 30)
  const items = rows.flatMap<AccountItem>(row => {
    const title = cardText(row.title, row.name)
    const playlist = folderId(row)
    if (!title || !playlist) return []
    return [{ playlist, title, directory: { private: true, audioIds: memberSnapshot(row) },
      ...accountCard(row, { tracks: row.song ?? row.count }) }]
  })
  return { items, missing: count - items.length, more: count > 0 && more }
}

export async function audioPlaylist(client: AccountClient, folder: string, page: number, snapshot?: string[]) {
  const ids = snapshot ?? await audioMembers(client, folder)
  const part = ids.slice((page - 1) * 30, page * 30)
  const tracks = await resolveAudio(client, part)
  const byId = new Map(tracks.map(track => [String(track.remote?.id), track]))
  const items = part.flatMap(id => {
    const song = byId.get(id)
    return song ? [{ song }] : []
  })
  return { items, missing: part.length - items.length, more: page * 30 < ids.length }
}

// 同步需要完整集合。部分目录只返回摘要时逐个补读，重复页不能当作同步成功。
async function audioCollectionIds(client: AccountClient) {
  const ids = new Set<string>()
  const seen = new Set<string>()
  let expected: number | undefined
  for (let page = 1; ; page++) {
    const { rows, total, more } = await folders(client, page, 50)
    if (page > 1 && total !== expected) throw Error('changed')
    expected = total
    const previous = seen.size
    for (const row of rows) {
      const folder = folderId(row)
      if (!folder) throw Error('invalid')
      if (seen.has(folder)) continue
      seen.add(folder)
      const members = memberSnapshot(row) ?? await audioMembers(client, folder)
      for (const id of members) ids.add(id)
    }
    if (!more) {
      if (expected != null && seen.size !== expected) throw Error('changed')
      return [...ids]
    }
    if (seen.size === previous) throw Error('changed')
  }
}

export const accountAudio: Pick<ProviderAccount, 'likes' | 'resolve' | 'liked' | 'like'> = {
  likes: audioCollectionIds,
  resolve: resolveAudio,
  async liked(client, _user, id) {
    if (!audioId(id)) throw Error('invalid')
    return (await readData(client, audioBase + 'collections/songs-coll?sid=' + id)) === true
  },
  async like(client, id, value) {
    if (!audioId(id)) throw Error('invalid')
    const { rows } = await folders(client, 1, 50)
    const folder = rows.find(row => Number(row.type) === 1) ?? rows[0]
    const mediaId = folder && folderId(folder)
    if (!mediaId) throw Error('unavailable')
    await write(client, 'https://api.bilibili.com/medialist/gateway/coll/resource/deal', {
      rid: id,
      type: '12',
      ...(value ? { add_media_ids: mediaId, del_media_ids: '' } : { add_media_ids: '', del_media_ids: mediaId }),
      csrf: await client.csrf(),
    })
  }
}
