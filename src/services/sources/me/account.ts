import { coverUrl } from '../../../shared/picture'
import { cardText } from '../../integrations/accountCards'
import { accountId, accountJson, websiteOwner } from '../../integrations/websiteAccount'
import type { AccountClient, AccountItem, ProviderAccount } from '../../integrations/sourceAccount'
import { sound } from '../../catalogue/stations'
import { obj, rowsOf } from '../../media/remote'
import { resultCount } from '../../catalogue/catalogue'

const base = 'https://www.missevan.com/'
async function info(client: AccountClient, path: string) {
  const data = await accountJson(client, base + path, base)
  if (Number(data.code) === 100010006) throw Error('expired')
  if (data.success !== true) throw Error('unavailable')
  return data.info
}
async function read(client: AccountClient, path: string) {
  return obj(await info(client, path))
}

export const account: ProviderAccount = {
  feeds: [
    'fm',
    'recommended',
    'suggestedRadios',
    'likes',
    'radios',
    'playlists',
    'collection',
    'following',
    'followers',
    'myRadio'
  ],
  async self(client) {
    const info = await read(client, 'account/userinfo')
    const user = obj(info.user ?? info)
    return websiteOwner(user.id ?? user.user_id, user.username)
  },
  async feed(client, user, feed, page, list) {
    const id = accountId(user.id)
    if (!id) throw Error('invalid')
    const nested = feed === 'playlist'
    const people = feed === 'following' || feed === 'followers'
    const personal = feed === 'fm' || feed === 'recommended' || feed === 'suggestedRadios'
    const drama = feed === 'radios' || feed === 'myRadio' || feed === 'suggestedRadios'
    const directory = feed === 'playlists' || feed === 'collection' || feed === 'recommended'
    const query = '&user_id=' + id + '&page_size=30'
    let data: Record<string, unknown>
    if (personal) {
      if (page !== 1) return { items: [], more: false }
      const persona = await info(client, 'you-might-like/get-persona')
      if (!accountId(persona) && persona !== 0) throw Error('invalid')
      if (feed === 'fm') {
        const picks = await read(client, 'youmightlike/get-recommends?persona_id=' + persona)
        data = { Datas: picks.data }
      } else {
        const groups = await info(client, 'youmightlike/my-favors?persona_id=' + persona + '&is_all=1')
        if (!Array.isArray(groups)) throw Error('invalid')
        data = {
          Datas: groups.flatMap((group) =>
            Number(obj(group).type) === (drama ? 2 : 1) ? rowsOf(obj(group).elements) : []
          )
        }
      }
    } else if (nested) {
      if (!accountId(list)) throw Error('changed')
      data = await read(client, 'sound/soundalllist?albumid=' + list)
      if (accountId(obj(data.album).id) !== list) throw Error('changed')
    } else if (feed === 'likes') data = await read(client, 'person/getuserlike?p=' + page + query)
    else if (drama)
      data = await read(
        client,
        'dramaapi/' +
          (feed === 'radios' ? 'getusersubscriptions' : 'getuserdramas') +
          '?s=&order=0&page=' +
          page +
          query
      )
    else if (people || directory)
      data = await read(
        client,
        'person/' +
          (people ? 'getuserattention' : 'getuseralbum') +
          '?type=' +
          Number(feed === 'followers' || feed === 'collection') +
          '&p=' +
          page +
          query
      )
    else throw Error('unsupported')
    const all = nested ? data.sounds : data.Datas
    const pagination = obj(data.pagination)
    const count = resultCount(pagination.count)
    // Empty personal shelves can report p=0 and maxpage=0 even for the first page.
    const empty =
      page === 1 &&
      pagination.p === 0 &&
      pagination.maxpage === 0 &&
      count === 0 &&
      Array.isArray(all) &&
      !all.length
    if (!nested && !empty && pagination.p != null && Number(pagination.p) !== page) throw Error('invalid')
    const rows = count === 0 && !nested && !personal && (all == null || all === false) ? [] : all
    if (!Array.isArray(rows) || (!nested && rows.length > (personal ? 500 : 100))) throw Error('invalid')
    const slice = nested ? rows.slice((page - 1) * 30, page * 30) : rows
    const items: AccountItem[] = []
    for (const raw of slice) {
      const t = obj(raw)
      if (!directory && !drama && !people) {
        const row = obj(t.sound ?? t)
        if (!accountId(row.sound_id ?? row.id)) continue
        for (const song of sound(row)) items.push({ song })
        continue
      }
      const key = accountId(t.id)
      const title = cardText(people ? t.username : t.title || t.name)
      if (!key || !title) continue
      const card = {
        title,
        subtitle: cardText(people ? t.userintro : t.username),
        image: coverUrl('ME', t.front_cover || t.cover || t.boardiconurl2 || t.avatar),
        trackCount: resultCount(t.music_count ?? t.soundnum ?? t.soundnumchecked),
        plays: resultCount(t.view_count)
      }
      if (people) items.push({ ...card, profile: key })
      else if (drama) items.push({ ...card, entity: { kind: 'radioId', id: key } })
      else {
        const album = { ...card, playlist: key, directory: { private: !!Number(t.is_private) } }
        items.push(album)
      }
    }
    const size = resultCount(pagination.pagesize) || 30
    const more = nested
      ? page * 30 < rows.length
      : typeof pagination.hasMore === 'boolean'
        ? pagination.hasMore
        : pagination.maxpage != null
          ? page < Number(pagination.maxpage)
          : count != null
            ? page * size < count
            : rows.length === size
    return { items, more: !personal && more && !!slice.length, missing: slice.length - items.length }
  }
}
