import { accountCard, cardText } from '../../integrations/accountCards'
import type { AccountItem, ProviderAccount } from '../../integrations/sourceAccount'
import { obj, rowsOf } from '../../media/remote'
import { biliSigned } from '../../integrations/biliQuery'
import { followingDynamic, recentVideos } from './accountActivity'
import { audioCollections, audioPlaylist } from './accountAudio'
import { accountId, list, media } from './accountMedia'
import { read } from './accountRequest'
import { api } from './common'

function infoRows(rows: unknown[], people = true) {
  return rowsOf(rows).flatMap<AccountItem>((row) => {
    const mid = accountId(row.mid ?? row.uid ?? row.user_id)
    const title = cardText(row.uname, row.name, row.nickname, row.nick)
    if (!mid || !title) return []
    return [{ title, profile: mid, ...accountCard({ ...row, signature: row.signature ?? row.sign }, { people }) }]
  })
}

export const accountFeed: ProviderAccount['feed'] = async (client, user, feed, page, folder, parent) => {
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
  if (feed === 'followingDynamic') return followingDynamic(client, user.id, page)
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
    // 该接口已经按页返回，只有自建收藏夹接口才返回全量列表。
    const more = typeof data.has_more === 'boolean' ? data.has_more : page * 30 < Number(data.count)
    return { items, missing: all.length - items.length, more: !!all.length && more }
  }
  if (feed === 'audioCollections') return audioCollections(client, page)
  if (feed === 'playlist') {
    if (!folder || !accountId(folder)) throw Error('changed')
    if (parent?.feed === 'audioCollections') return audioPlaylist(client, folder, page, parent.directory?.audioIds)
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
  if (feed === 'recentVideos') return recentVideos(client, user.id, page)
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
}
