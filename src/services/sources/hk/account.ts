import { load } from 'cheerio'
import { validUserId } from '../../../shared/user'
import { onFlag, offFlag } from '../../../shared/access'
import { accountBody, accountId, accountJson, websiteOwner } from '../../integrations/websiteAccount'
import {
  accountAvatar,
  cardImage,
  type AccountClient,
  type ProviderAccount
} from '../../integrations/sourceAccount'
import { cardText } from '../../integrations/accountCards'
import { metadata } from '../../catalogue/catalogue'
import { json, obj, rowsOf, remoteTrack } from '../../media/remote'

const home = 'https://haokan.baidu.com/'
function signedIn(status: unknown) {
  if (offFlag(status) || status === -1) throw Error('expired')
  if (!onFlag(status)) throw Error('invalid')
}
const ownerId = (row: Record<string, unknown>) => accountId(row.uid ?? row.user_id ?? row.id)
async function homepage(client: AccountClient) {
  const $ = load(await accountBody(client, home))
  const script = $('script#__NEXT_DATA__[type="application/json"]')
  if (script.length !== 1) throw Error('unavailable')
  const props = obj(obj(json(script.text())).props)
  const data = obj(obj(props.pageProps).pageSSRData)
  signedIn(data.login_status)
  const row = obj(data.user_info)
  const owner = websiteOwner(
    ownerId(row),
    cardText(row.name, row.username, row.user_name, row.display_name, row.uname, row.nickname)
  )
  return { owner: { ...owner, avatar: accountAvatar(row.avatar) }, data }
}

export function haokanVideos(raw: unknown) {
  if (!Array.isArray(raw) || raw.length > 100) throw Error('invalid')
  const seen = new Set<string>()
  const items = rowsOf(raw).flatMap((row) => {
    const id = accountId(row.id ?? row.vid)
    const title = cardText(row.title)
    if (!id || !title || seen.has(id)) return []
    seen.add(id)
    const author = cardText(row.source_name, row.author)
    const profile = typeof row.mthid === 'string' ? row.mthid : accountId(row.mthid)
    return metadata(
      remoteTrack('HK', id, title, author, 'MV', row.duration, true),
      row.poster_big || row.poster_pc || row.poster_small,
      { isPay: row.is_pay_column }
    ).map((song) => {
      if (song.remote && song.artist && profile && validUserId('HK', profile))
        song.remote.credits = [{ id: profile, name: song.artist }]
      song.noDownload = true
      if (onFlag(row.is_pay_column)) song.restricted = true
      return { song }
    })
  })
  if (raw.length && !items.length) throw Error('invalid')
  return { items, missing: raw.length - items.length }
}

type Next = { owner: string; page: number; refresh: string; last: string; timeline: string; end: string }
const next = new WeakMap<AccountClient, Next>()
export const account: ProviderAccount = {
  feeds: ['suggestedVideos', 'newVideos', 'following'],
  async self(client) {
    return (await homepage(client)).owner
  },
  async feed(client, user, feed, page) {
    if (feed === 'suggestedVideos') {
      if (page !== 1) throw Error('changed')
      const { owner, data } = await homepage(client)
      if (user.id !== owner.id) throw Error('changed')
      return { ...haokanVideos(data.top_video_list), more: false }
    }
    if (feed === 'following') {
      if (page !== 1) throw Error('changed')
      const reply = await accountJson(client, home + 'haokan/ui-web/subactauthor?num=5', home)
      signedIn(reply.login_status)
      const { list, anti } = obj(reply.data)
      if (reply.status !== 0 || anti || (list !== null && !Array.isArray(list))) throw Error('unavailable')
      const rows = rowsOf(list).slice(0, 5)
      const items = rows.flatMap((row) => {
        const id = typeof row.third_id === 'string' ? row.third_id : accountId(row.third_id)
        const title = cardText(row.name)
        if (!id || !validUserId('HK', id) || !title) return []
        return [{ title, ...cardImage(row.avatar), entity: { kind: 'userId' as const, id } }]
      })
      return { items, missing: rows.length - items.length, more: false }
    }
    if (feed !== 'newVideos') throw Error('unsupported')
    const cursor = page === 1 ? undefined : next.get(client)
    if (page !== 1 && (cursor?.owner !== user.id || cursor.page !== page)) throw Error('changed')
    const query = new URLSearchParams({
      _format: 'json',
      subPn: cursor ? '2' : '1',
      shuaxin_id: cursor?.refresh ?? '0',
      is_timeline: cursor?.timeline ?? '0',
      end_time: cursor?.end ?? '',
      last_vid: cursor?.last ?? '0'
    })
    const result = await accountJson(client, home + 'videoui/page/subscribefeed?' + query, home)
    const response = obj(obj(result.data).response)
    signedIn(response.login_status)
    const owner = ownerId(obj(response.user_info))
    if (owner && owner !== user.id) throw Error('changed')
    const videos = haokanVideos(response.items)
    const rows = rowsOf(response.items)
    if (Number(response.items_num) !== rows.length) throw Error('invalid')
    const refresh = accountId(response.shuaxin_id)
    const last = accountId(rows.at(-1)?.id)
    const timeline = onFlag(response.is_timeline) ? '1' : '0'
    const end = timeline === '1' ? (accountId(obj(response.next).end_time) ?? '') : ''
    const more = rows.length >= 20 && !!refresh && !!last && last !== cursor?.last
    if (more) next.set(client, { page: page + 1, owner: user.id, refresh, last, timeline, end })
    else next.delete(client)
    return { ...videos, more }
  }
}
