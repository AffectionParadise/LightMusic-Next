import { accountCard, cardText } from '../../integrations/accountCards'
import {
  accountAvatar,
  AccountCheckDenied,
  identity,
  type AccountClient,
  type ProviderAccount
} from '../../integrations/sourceAccount'
import { miguCover } from '../../catalogue/miguInfo'
import { json, obj, responseBytes, rowsOf } from '../../media/remote'
import { miguTrack } from './songs'

const base = 'https://app.c.nf.migu.cn/'
const profile = 'user/h5/user-info/v1.0'
const home = 'pc/user/home-page/v2.0'
const daily = 'pc/v1.0/template/todayRecommendList/release?actionId=1&index=1&templateVersion=5'
const members = 'MIGUM3.0/resource/playlist/song/v2.0?'
const size = 30

function identifier(value: unknown) {
  return (typeof value === 'string' || Number.isSafeInteger(value)) && /^[1-9]\d{0,23}$/.test(String(value))
    ? String(value)
    : ''
}
async function read(client: AccountClient, path: string) {
  const response = await client.fetch(base + path, {
    signal: client.signal,
    headers: {
      Referer: 'https://music.migu.cn/',
      activityid: 'MUSIC-WWW',
      appid: 'h5',
      channel: '014X031',
      subchannel: '014X031',
      platform: 'H5',
      version: '6.8.8'
    }
  })
  const data = obj(json((await responseBytes(response)).toString('utf8')))
  client.signal.throwIfAborted()
  if (String(data.code) === '290001' && path === profile) throw new AccountCheckDenied('expired')
  if (!['000000', '200'].includes(String(data.code))) throw Error('unavailable')
  return obj(data.data ?? data.userInfo ?? data.user)
}

function songs(raw: unknown, more = false) {
  if (!Array.isArray(raw)) throw Error('invalid')
  const items = rowsOf(raw).flatMap((row) => miguTrack(row).map((song) => ({ song })))
  return { items, more: more && !!raw.length, missing: raw.length - items.length }
}

function favorite(raw: unknown) {
  if (!Array.isArray(raw)) throw Error('invalid')
  const matches = rowsOf(raw).filter(
    ({ title, actionUrl }) =>
      title === '喜欢的音乐' ||
      title === '我喜欢的音乐' ||
      (typeof actionUrl === 'string' && /favorite/i.test(actionUrl))
  )
  if (matches.length !== 1) throw Error('unavailable')
  const { subTitle, actionUrl } = matches[0]
  if (typeof subTitle === 'string' && /^\s*0\s*首\s*$/.test(subTitle)) return
  const id =
    typeof actionUrl === 'string' &&
    actionUrl.length <= 2048 &&
    actionUrl.match(/[?&](?:musicListId|playlistId)=([1-9]\d{0,23})(?:[&#]|$)/)?.[1]
  if (!id) throw Error('unavailable')
  return id
}

// The official website owns sign-in. No passwords, SMS forms or media grants here.
export const account: ProviderAccount = {
  feeds: ['daily', 'likes', 'playlists', 'collection'],
  async self(client) {
    const data = await read(client, profile)
    const me = obj(data.userInfo ?? data.user ?? data)
    const name = cardText(me.nickName, me.nickname, me.userNickName, me.name)
    const avatar = accountAvatar(miguCover(me.smallIcon, me.bigIcon, me.avatarUrl, me.headPic))
    const user = identity(identifier(me.userId ?? me.uid ?? me.id), name, avatar)
    if (!user) throw Error('invalid')
    return user
  },
  async feed(client, user, feed, page, list) {
    const offset = (page - 1) * size
    if (feed === 'daily') return songs(obj((await read(client, daily)).recommendData).data)
    if (feed === 'playlists' || feed === 'collection' || feed === 'likes') {
      const data = await read(client, home)
      if (data.userId != null && identifier(data.userId) !== user.id) throw Error('changed')
      if (feed === 'likes') {
        list = favorite(data.userPrivateItems)
        if (!list) return { items: [], missing: 0, more: false }
      } else {
        const raw =
          feed === 'playlists'
            ? obj(data.myCreatedMusicLists).createdMusicLists
            : obj(data.myCollectedMusicLists).collectMusicLists
        if (!Array.isArray(raw)) throw Error('invalid')
        const rows = raw.slice(offset, offset + size)
        const items = rowsOf(rows).flatMap((row) => {
          const playlist = identifier(row.musicListId ?? row.id)
          const title = cardText(row.title, row.name)
          if (!playlist || !title) return []
          const cover = miguCover(row.originalImgUrl, row.imgItems, row.musicListPicUrl, obj(row.imgItem).img)
          return [
            {
              playlist,
              title,
              ...accountCard({ ...row, cover: cover ?? row.cover }, { tracks: row.musicNum ?? row.songNum })
            }
          ]
        })
        return { items, more: offset + size < raw.length, missing: rows.length - items.length }
      }
    }
    if (feed !== 'playlist' && feed !== 'likes') throw Error('unsupported')
    if (!identifier(list)) throw Error('changed')
    const data = await read(
      client,
      members + 'pageNo=' + page + '&pageSize=' + size + '&playlistId=' + list
    )
    if (data.musicListId != null && identifier(data.musicListId) !== list) throw Error('changed')
    const rows = data.songList
    const total = Number(data.totalCount ?? data.total)
    return songs(
      rows,
      Number.isSafeInteger(total) ? offset + size < total : Array.isArray(rows) && rows.length === size
    )
  }
}
