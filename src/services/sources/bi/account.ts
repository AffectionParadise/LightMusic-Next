import { renderSVG } from 'uqr'
import { accountCard, cardDate, cardText } from '../../integrations/accountCards'
import {
  accountAvatar,
  identity,
  type AccountClient,
  type AccountItem,
  type ProviderAccount
} from '../../integrations/sourceAccount'
import { audioSong } from '../../media/biliAudio'
import { json, obj, responseBytes, rowsOf } from '../../media/remote'
import { api, numberId, video } from './common'

function accountId(value: unknown) {
  return typeof value === 'string' || Number.isSafeInteger(value) ? numberId(value) : ''
}

const passport = 'https://passport.bilibili.com'
const qr = passport + '/x/passport-login/web/qrcode/'
async function read(client: AccountClient, url: string) {
  const res = await client.fetch(url, {
    signal: client.signal,
    headers: { Referer: 'https://www.bilibili.com/' }
  })
  const body = obj(json((await responseBytes(res)).toString('utf8')))
  client.signal.throwIfAborted()
  if (body.code === -101) throw Error('expired')
  if (body.code !== 0) throw Error('unavailable')
  return obj(body.data)
}

function list(value: unknown, total?: unknown) {
  if (value == null && total === 0) return []
  if (!Array.isArray(value)) throw Error('invalid')
  return value
}

function media(rows: unknown[], more: boolean, folder = false) {
  const items = rowsOf(rows).flatMap<AccountItem>((row) => {
    if (Number(row.state) < 0 || !cardText(row.title)) return []
    if (folder) {
      if (Number(row.attr) & 1) return []
      const upper = obj(row.upper)
      if (row.type === 12)
        return audioSong({ ...row, uid: upper.mid, uname: upper.name }).map((song) => ({ song }))
      if (row.type !== 2) return []
    }
    if (row.goto && row.goto !== 'av') return []
    const history = obj(row.history)
    if (row.history && history.business !== 'archive') return []
    const playedAt = row.history ? cardDate(row.view_at, true) : undefined
    return video({
      ...row,
      bvid: row.bvid ?? history.bvid,
      author: row.author_name ?? row.author,
      mid: row.author_mid ?? row.mid,
      playCount: obj(row.cnt_info).play ?? obj(row.stat).view ?? row.playCount ?? row.play
    }).map((song) => ({ song, playedAt }))
  })
  return { items, missing: rows.length - items.length, more: more && rows.length > 0 }
}

const historyPages = new WeakMap<
  AbortSignal,
  { owner: string; page: number; query: string; before: number }
>()
export const account: ProviderAccount = {
  feeds: ['suggestedVideos', 'playlists', 'watchLater', 'recentVideos', 'following', 'followers'],
  async challenge(client) {
    const data = await read(client, qr + 'generate')
    const key = data.qrcode_key
    const url = typeof data.url === 'string' && data.url.length <= 1024 && URL.parse(data.url)
    if (
      typeof key !== 'string' ||
      !/^[\w-]{8,128}$/.test(key) ||
      !url ||
      url.username ||
      url.password ||
      url.hash ||
      ![
        passport + '/h5-app/passport/login/scan',
        'https://account.bilibili.com/h5/account-h5/auth/scan-web'
      ].includes(url.origin + url.pathname) ||
      [...url.searchParams].some(
        ([k, v]) =>
          !['navhide', 'callback', 'qrcode_key', 'from'].includes(k) ||
          ((k !== 'from' || v !== '') && !/^[\w-]{1,128}$/.test(v))
      ) ||
      url.searchParams.getAll('qrcode_key').length !== 1 ||
      url.searchParams.get('qrcode_key') !== key
    )
      throw Error('qrFailed')
    const svg = renderSVG(url.href, { border: 4, ecc: 'M' })
    return {
      image: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
      async check() {
        const result = await read(client, qr + 'poll?qrcode_key=' + key)
        // The partition receives the login cookies directly. Ignore callback URLs and refresh tokens.
        switch (result.code) {
          case 86101:
            return 'pending'
          case 86090:
            return 'scanned'
          case 86038:
            return 'expired'
          case 0:
            return 'confirmed'
          default:
            throw Error('qrFailed')
        }
      }
    }
  },
  async self(client) {
    const me = await read(client, api + 'web-interface/nav')
    if (me.isLogin === false) throw Error('expired')
    const user = identity(accountId(me.mid), me.uname, accountAvatar(me.face))
    if (me.isLogin !== true || !user) throw Error('invalid')
    return user
  },
  async feed(client, user, feed, page, folder) {
    if (feed === 'suggestedVideos') {
      const data = await read(
        client,
        api + 'web-interface/index/top/feed/rcmd?ps=12&fresh_type=3&fresh_idx=' + page
      )
      const rows = list(data.item)
      return media(rows, rows.length >= 12)
    }
    if (feed === 'playlists') {
      const data = await read(client, api + 'v3/fav/folder/created/list-all?up_mid=' + user.id)
      const all = list(data.list, data.count)
      const rows = all.slice((page - 1) * 30, page * 30)
      const items = rowsOf(rows).flatMap((row) => {
        if (accountId(row.mid) !== user.id) throw Error('changed')
        const title = cardText(row.title)
        const playlist = accountId(row.id)
        return title && playlist
          ? [{ playlist, title, ...accountCard({
              ...row, playCount: obj(row.cnt_info).play ?? row.playCount,
              collectCount: obj(row.cnt_info).collect ?? row.collectCount, createTime: row.ctime
            }, { tracks: row.media_count }) }]
          : []
      })
      return { items, missing: rows.length - items.length, more: page * 30 < all.length }
    }
    if (feed === 'playlist') {
      if (!accountId(folder)) throw Error('changed')
      const data = await read(
        client,
        api + 'v3/fav/resource/list?platform=web&ps=20&media_id=' + folder + '&pn=' + page
      )
      const info = obj(data.info)
      if (accountId(info.id) !== folder || accountId(obj(info.upper).mid ?? info.mid) !== user.id)
        throw Error('changed')
      const rows = list(data.medias, info.media_count)
      const result = media(rows, data.has_more === true, true)
      // The service can omit slots entirely (e.g. 19 + 4 for a 24-item folder).
      // Count only this page's gap when its own total and cursor agree.
      const remaining = Number(info.media_count) - (page - 1) * 20
      if (Number.isSafeInteger(remaining) && remaining > 0 && data.has_more === (remaining > 20)) {
        result.missing += Math.max(0, Math.min(20, remaining) - rows.length)
        result.more = data.has_more
      }
      return result
    }
    if (feed === 'watchLater') {
      const data = await read(client, api + 'v2/history/toview')
      const all = list(data.list, data.count)
      return media(all.slice((page - 1) * 30, page * 30), page * 30 < all.length)
    }
    if (feed === 'recentVideos') {
      if (page === 1) historyPages.delete(client.signal)
      const state = historyPages.get(client.signal)
      if (page > 1 && (state?.page !== page || state.owner !== user.id)) throw Error('changed')
      const data = await read(
        client,
        api + 'web-interface/history/cursor?type=archive&ps=30' + (state?.query ?? '')
      )
      const rows = list(data.list)
      const cursor = obj(data.cursor)
      const max = accountId(cursor.max)
      const before = Number(cursor.view_at)
      const more =
        !!rows.length &&
        !!max &&
        cursor.business === 'archive' &&
        Number.isSafeInteger(before) &&
        before > 0 &&
        before < (state?.before ?? Infinity)
      if (more)
        historyPages.set(client.signal, {
          owner: user.id,
          page: page + 1,
          before,
          query: '&business=archive&max=' + max + '&view_at=' + before
        })
      else historyPages.delete(client.signal)
      return media(rows, more)
    }
    if (feed === 'following' || feed === 'followers') {
      const route = feed === 'following' ? 'followings' : 'followers'
      const data = await read(
        client,
        api + 'relation/' + route + '?vmid=' + user.id + '&pn=' + page + '&ps=30'
      )
      const rows = list(data.list, data.total)
      const items = rowsOf(rows).flatMap((row) => {
        const title = cardText(row.uname)
        return title && accountId(row.mid)
          ? [
              {
                title,
                profile: String(row.mid),
                ...accountCard({ avatar: row.face, signature: row.sign }, { people: true })
              }
            ]
          : []
      })
      return {
        items,
        missing: rows.length - items.length,
        more: !!rows.length && page * 30 < Number(data.total)
      }
    }
    throw Error('unsupported')
  }
}
