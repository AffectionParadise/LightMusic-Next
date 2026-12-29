import { read, readData, write } from './accountRequest'
import { constants, publicEncrypt } from 'node:crypto'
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
import { obj, responseBytes, rowsOf } from '../../media/remote'
import { api, numberId, video } from './common'
import { biliSigned } from '../../search/searchApi'
import type { AccountRequest } from '../../../shared/sourceAccounts'
import { accountId, list, media } from './accountMedia'

const passport = 'https://passport.bilibili.com'
const qr = passport + '/x/passport-login/web/qrcode/'
function refreshTokenOf(value: unknown) {
  const root = obj(value)
  const token = root.refresh_token ?? obj(root.data).refresh_token
  return typeof token === 'string' && /^[\x21-\x7e]{1,4096}$/.test(token) ? token : undefined
}

const refreshPublicKey = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDLgd2OAkcGVtoE3ThUREbio0Eg
Uc/prcajMKXvkCKFCWhJYJcLkcM2DKKcSeFpD/j6Boy538YXnR6VhcuUJOhH2x71
nzPjfdTcqMz7djHum0qSZA0AyCBDABUqCrfNgCiJ00Ra7GmRj+YCK1NJEuewlb40
JNrRuoEUXpabUzGB8QIDAQAB
-----END PUBLIC KEY-----`

async function renew(client: AccountClient) {
  const token = await client.getRefreshToken?.()
  if (!token) throw Error('renewMissingToken')
  const csrf = await client.csrf()
  const info = await readPassport(
    client,
    'x/passport-login/web/cookie/info?csrf=' + encodeURIComponent(csrf),
    'renewInfoRejected'
  )
  if (info.refresh !== true) throw Error('renewUnchanged')
  const timestamp = Number(info.timestamp)
  if (!Number.isSafeInteger(timestamp) || timestamp < 1e12 || timestamp > Date.now() + 60000)
    throw Error('renewTimestampInvalid')
  const correspond = publicEncrypt(
    {
      key: refreshPublicKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256'
    },
    Buffer.from('refresh_' + timestamp)
  ).toString('hex')
  const htmlResponse = await client.fetch('https://www.bilibili.com/correspond/1/' + correspond, {
    signal: client.signal,
    headers: { Referer: 'https://www.bilibili.com/' }
  })
  const html = (await responseBytes(htmlResponse)).toString('utf8')
  const match = /<div[^>]+id=["']1-name["'][^>]*>([^<]{1,256})<\/div>/i.exec(html)
  const refreshCsrf = match?.[1]?.trim()
  if (!refreshCsrf || !/^[\x21-\x7e]{16,256}$/.test(refreshCsrf))
    throw Error('renewChallengeRejected')
  const result = await write(
    client,
    'https://passport.bilibili.com/x/passport-login/web/cookie/refresh',
    { csrf, refresh_csrf: refreshCsrf, source: 'main_web', refresh_token: token },
    'renewRefreshRejected'
  )
  const next = refreshTokenOf(result)
  if (!next) throw Error('renewTokenMissingAfterRefresh')
  const nextCsrf = await client.csrf()
  await write(
    client,
    'https://passport.bilibili.com/x/passport-login/web/confirm/refresh',
    { csrf: nextCsrf, refresh_token: token },
    'renewConfirmRejected'
  )
  await client.setRefreshToken?.(next)
}

function readPassport(client: AccountClient, path: string, failure = 'renewDenied') {
  return read(client, passport + '/' + path, failure)
}

function dynamicArchive(row: ReturnType<typeof obj>) {
  const modules = obj(row.modules)
  const dynamic = obj(modules.module_dynamic)
  const major = obj(dynamic.major)
  const archive = obj(major.archive)
  const author = obj(modules.module_author)
  if (!archive.bvid) return
  return {
    bvid: archive.bvid,
    title: archive.title,
    desc: archive.desc,
    duration: archive.duration || archive.duration_text,
    cover: archive.cover,
    author: author.name,
    mid: author.mid,
    play: obj(archive.stat).play,
    pubdate: author.pub_ts
  }
}

function dynamicMedia(rows: unknown[], more: boolean) {
  const items = rowsOf(rows).flatMap<AccountItem>((row) => {
    const archive = dynamicArchive(row)
    if (archive) return video(archive).map((song) => ({ song }))
    const modules = obj(row.modules)
    const dynamic = obj(modules.module_dynamic)
    const desc = obj(dynamic.desc)
    const author = obj(modules.module_author)
    const title = cardText(desc.text, desc.orig_text, dynamic.type_name, row.type_name)
    const mid = accountId(author.mid)
    const name = cardText(author.name) || 'UP'
    return title && mid
      ? [{ title, subtitle: name, profile: mid, profileName: name, published: cardDate(author.pub_ts) }]
      : []
  })
  return { items, missing: rows.length - items.length, more: more && rows.length > 0 }
}

const dynamicPages = new WeakMap<AbortSignal, { owner: string; page: number; offset: string }>()

function infoRows(rows: unknown[], people = true) {
  return rowsOf(rows).flatMap<AccountItem>((row) => {
    const mid = accountId(row.mid ?? row.uid ?? row.user_id)
    const title = cardText(row.uname, row.name, row.nickname, row.nick)
    if (!mid || !title) return []
    return [{ title, profile: mid, ...accountCard({ ...row, signature: row.signature ?? row.sign }, { people }) }]
  })
}

const audioBase = 'https://www.bilibili.com/audio/music-service-c/web/'
function idValues(value: unknown) {
  return (Array.isArray(value) ? value : []).map((item) => {
    const row = obj(item)
    return String(row.id ?? row.sid ?? item)
  }).filter((id) => /^[1-9]\d{0,22}$/.test(id))
}
async function audioMembers(client: AccountClient, folder: string) {
  const info = obj(await readData(client, audioBase + 'collections/info?sid=' + folder))
  const id = info.id ?? info.sid ?? info.menuId
  if (id != null && accountId(id) !== folder) throw Error('changed')
  if (!Array.isArray(info.sids)) throw Error('invalid')
  return idValues(info.sids)
}
async function resolveAudio(client: AccountClient, ids: string[]) {
  const tracks = await Promise.all(
    [...new Set(ids)].filter((id) => /^[1-9]\d{0,22}$/.test(id)).slice(0, 30).map(async (id) => {
      const row = obj(await readData(client, audioBase + 'song/info?sid=' + id))
      return String(row.id ?? '') === id ? audioSong(row) : []
    })
  )
  return tracks.flat()
}
async function audioCollectionIds(client: AccountClient) {
  const payload = obj(await readData(client, audioBase + 'collections/list?pn=1&ps=50'))
  const rows = rowsOf(payload.data ?? payload.list ?? payload.collections)
  const ids = new Set<string>()
  for (const row of rows) {
    for (const id of idValues(row.sids))
      ids.add(id)
  }
  if (!ids.size) {
    for (const row of rows) {
      const folder = accountId(row.id ?? row.sid ?? row.menuId)
      if (!folder) continue
      for (const id of await audioMembers(client, folder))
        ids.add(id)
    }
  }
  return [...ids]
}

const historyPages = new WeakMap<
  AbortSignal,
  { owner: string; page: number; query: string; before: number }
>()
export const account: ProviderAccount = {
  feeds: [
    'suggestedVideos',
    'followingDynamic',
    'recentFollowing',
    'liveFollowing',
    'playlists',
    'collectedPlaylists',
    'audioCollections',
    'watchLater',
    'recentVideos',
    'following',
    'followers',
    'accountStats'
  ],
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
        // 登录 Cookie 由分区直接接收，忽略回调网址和刷新令牌。
        switch (result.code) {
          case 86101:
            return 'pending'
          case 86090:
            return 'scanned'
          case 86038:
            return 'expired'
          case 0:
            await client.setRefreshToken?.(refreshTokenOf(result))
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
  async renew(client) {
    await renew(client)
  },
  async logout(client) {
    await write(client, passport + '/login/exit/v2', {
      biliCSRF: await client.csrf(),
      gourl: 'https://www.bilibili.com/'
    })
  },
  async comment(client, _user, action: Extract<AccountRequest, { op: 'comment' }>) {
    if (!action.kind || !['song', 'video'].includes(action.kind)) throw Error('unsupported')
    const type = action.kind === 'video' ? '1' : '14'
    let oid = action.song
    if (action.kind === 'video' && /^BV[a-zA-Z0-9]{1,40}$/.test(oid)) {
      const detail = await read(client, api + 'web-interface/view?bvid=' + oid)
      oid = numberId(detail.aid)
      if (!oid) throw Error('unavailable')
    }
    if (!numberId(oid)) throw Error('changed')
    const csrf = await client.csrf()
    if (!csrf) throw Error('unavailable')
    if ((action.action === 'like' || action.action === 'unlike') && action.comment) {
      await write(client, api + 'v2/reply/action', {
        type,
        oid,
        rpid: action.comment,
        action: action.action === 'like' ? '1' : '0',
        csrf
      })
      return
    }
    if (action.action === 'post' || action.action === 'reply') {
      if (!action.content) throw Error('changed')
      await write(client, api + 'v2/reply/add', {
        type,
        oid,
        ...(action.action === 'reply' && action.comment
          ? { root: action.comment, parent: action.comment }
          : {}),
        message: action.content,
        plat: '1',
        csrf
      })
      return
    }
    if (action.action === 'delete' && action.comment) {
      await write(client, api + 'v2/reply/del', { type, oid, rpid: action.comment, csrf })
      return
    }
    throw Error('unsupported')
  },
  async feed(client, user, feed, page, folder, parent) {
    if (feed === 'suggestedVideos') {
      const response = obj(
        await biliSigned(
          'web-interface/wbi/index/top/feed/rcmd',
          { ps: '12', fresh_type: '3', fresh_idx: String(page), fresh_idx_1h: String(page) },
          client.signal,
          { fetch: client.fetch, referer: 'https://www.bilibili.com/' }
        )
      )
      if (Number(response.code) !== 0) throw Error('unavailable')
      const rows = list(obj(response.data).item)
      return media(rows, rows.length >= 12)
    }
    if (feed === 'followingDynamic') {
      if (page === 1) dynamicPages.delete(client.signal)
      const state = dynamicPages.get(client.signal)
      if (page > 1 && (!state || state.owner !== user.id || state.page !== page)) throw Error('changed')
      const offset = state?.offset || ''
      const data = await read(
        client,
        api + 'polymer/web-dynamic/v1/feed/all?type=all&platform=web&offset=' + encodeURIComponent(offset)
      )
      const rows = list(data.items)
      const next = cardText(data.offset, data.next_offset)
      const more = (data.has_more === true || Number(data.has_more) === 1) && !!next && next !== offset
      if (more) dynamicPages.set(client.signal, { owner: user.id, page: page + 1, offset: next! })
      else dynamicPages.delete(client.signal)
      return dynamicMedia(rows, more)
    }
    if (feed === 'recentFollowing') {
      const data = await read(client, api + 'polymer/web-dynamic/v1/portal')
      const rows = list(data.up_list ?? data.items ?? data.list)
      const items = infoRows(rows)
      return { items, missing: rows.length - items.length, more: false }
    }
    if (feed === 'liveFollowing') {
      const data = await read(client, 'https://api.vc.bilibili.com/dynamic_svr/v1/dynamic_svr/w_live_users')
      const rows = list(data.items ?? data.list ?? obj(data.data).items ?? obj(data.data).list ?? [])
      const items = infoRows(rows)
      return { items, missing: rows.length - items.length, more: false }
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
          ? [{ playlist, title, ...((Number(row.attr) & 1) && { directory: { private: true } }), ...accountCard({
              ...row, playCount: obj(row.cnt_info).play ?? row.playCount,
              collectCount: obj(row.cnt_info).collect ?? row.collectCount, createTime: row.ctime
            }, { tracks: row.media_count }) }]
          : []
      })
      return { items, missing: rows.length - items.length, more: page * 30 < all.length }
    }
    if (feed === 'collectedPlaylists') {
      const data = await read(
        client,
        api + 'v3/fav/folder/collected/list?up_mid=' + user.id + '&pn=' + page + '&ps=30'
      )
      const all = list(data.list, data.count)
      const items = rowsOf(all).flatMap<AccountItem>((row) => {
        const title = cardText(row.title, row.name)
        const playlist = accountId(row.id ?? row.media_id)
        if (!title || !playlist) return []
        const owner = accountId(obj(row.upper).mid ?? row.mid)
        return [{ playlist, title, directory: { owner, private: !!(Number(row.attr) & 1) },
          ...accountCard({ ...row, playCount: obj(row.cnt_info).play }) }]
      })
      return { items, missing: all.length - items.length, more: page * 30 < all.length }
    }
    if (feed === 'audioCollections') {
      const data = obj(await readData(client, audioBase + 'collections/list?pn=' + page + '&ps=30'))
      const all = list(data.data ?? data.list ?? data.collections, data.totalSize)
      const items = rowsOf(all).flatMap<AccountItem>((row) => {
        const title = cardText(row.title, row.name)
        const playlist = accountId(row.id ?? row.sid ?? row.menuId)
        if (!title || !playlist) return []
        const ids = Array.isArray(row.sids) ? idValues(row.sids) : undefined
        const audioIds = ids && !(Number(row.song ?? row.count) > ids.length) ? ids : undefined
        return [{ playlist, title, directory: { private: true, audioIds },
          ...accountCard(row, { tracks: row.song ?? row.count }) }]
      })
      return { items, missing: all.length - items.length, more: page * 30 < Number(data.totalSize) }
    }
    if (feed === 'playlist') {
      if (!accountId(folder)) throw Error('changed')
      if (parent?.feed === 'audioCollections') {
        const ids = parent.directory?.audioIds ?? await audioMembers(client, folder!)
        const part = ids.slice((page - 1) * 30, page * 30)
        const tracks = await resolveAudio(client, part)
        const byId = new Map(tracks.map(track => [String(track.remote?.id), track]))
        const items = part.flatMap(id => {
          const song = byId.get(id)
          return song ? [{ song }] : []
        })
        return { items, missing: part.length - items.length, more: page * 30 < ids.length }
      }
      const data = await read(
        client,
        api + 'v3/fav/resource/list?platform=web&ps=20&media_id=' + folder + '&pn=' + page
      )
      const info = obj(data.info)
      const owner = accountId(obj(info.upper).mid ?? info.mid)
      if (accountId(info.id) !== folder || !owner) throw Error('changed')
      if (parent?.feed === 'collectedPlaylists') {
        if (parent.directory?.owner && owner !== parent.directory.owner) throw Error('changed')
        if (owner !== user.id && (parent.directory?.private || (Number(info.attr) & 1)))
          throw Error('folderRestricted')
      } else if (owner !== user.id)
        throw Error('changed')
      const rows = list(data.medias, info.media_count)
      const result = media(rows, data.has_more === true, true)
      // 服务可能完全省略部分位置，如 24 项目录仅返回 19 加 4 项。仅当本页总数与游标一致时计入本页缺口。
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
    if (feed === 'accountStats') {
      const [stats, vip] = await Promise.all([
        read(client, api + 'web-interface/nav/stat'),
        read(client, api + 'vip/web/user/info').catch(() => ({}))
      ])
      const items: AccountItem[] = [
        {
          title: '账号统计',
          subtitle: [
            stats.following != null ? '关注 ' + stats.following : '',
            stats.follower != null ? '粉丝 ' + stats.follower : '',
            stats.dynamic_count != null ? '动态 ' + stats.dynamic_count : '',
            obj(vip).vip_status ? '大会员' : ''
          ].filter(Boolean).join(' · ')
        }
      ]
      return { items, more: false }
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
  },
  async likes(client) {
    return audioCollectionIds(client)
  },
  resolve: resolveAudio,
  async liked(client, _user, id) {
    if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('invalid')
    return (await readData(client, audioBase + 'collections/songs-coll?sid=' + id)) === true
  },
  async like(client, id, value) {
    if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('invalid')
    const payload = obj(await readData(client, audioBase + 'collections/list?pn=1&ps=50'))
    const folder = rowsOf(payload.data ?? payload.list ?? payload.collections).find((row) => Number(row.type) === 1) ??
      rowsOf(payload.data ?? payload.list ?? payload.collections)[0]
    const mediaId = accountId(folder?.id ?? folder?.sid ?? folder?.menuId)
    if (!mediaId) throw Error('unavailable')
    await write(client, 'https://api.bilibili.com/medialist/gateway/coll/resource/deal', {
      rid: id,
      type: '12',
      ...(value ? { add_media_ids: mediaId, del_media_ids: '' } : { add_media_ids: '', del_media_ids: mediaId }),
      csrf: await client.csrf(),
    })
  }
}
