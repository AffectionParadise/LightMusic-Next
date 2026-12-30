import { accountAvatar, identity, type ProviderAccount } from '../../integrations/sourceAccount'
import { ncEapi } from '../../integrations/neteaseApi'
import { obj, rowsOf } from '../../media/remote'
import { NotAvailable } from '../../media/mediaPolicy'
import { restrictionHint, hasPlaybackBlock } from '../../../shared/access'
import { ncCommentPrefixes } from '../../../shared/comments'
import { valid } from './accountCards'
import { call, likes, resolve, hasSaved } from './accountLookup'
import { accountFeed } from './accountFeed'

export const account: ProviderAccount = {
  feeds: [
    'daily',
    'dailyHistory',
    'newSongs',
    'newVideos',
    'suggestedRadios',
    'suggestedPrograms',
    'suggestedVideos',
    'topics',
    'receivedComments',
    'fm',
    'likes',
    'playlists',
    'collection',
    'purchasedAlbums',
    'recommended',
    'albums',
    'artists',
    'videos',
    'radios',
    'recent',
    'recentVideos',
    'recentAlbums',
    'recentPlaylists',
    'recentRadios',
    'recentVoices',
    'week',
    'allTime',
    'myRadio',
    'programs',
    'following',
    'followers',
    'counts',
    'level',
    'membership',
    'myComments',
    'cloud',
    'purchases'
  ],
  async self(client) {
    const data = await call(client, 'w/nuser/account/get')
    const profile = obj(data.profile)
    if (String(obj(data.account).id) !== String(profile.userId)) return
    return identity(profile.userId, profile.nickname, accountAvatar(profile.avatarUrl, profile.avatar))
  },
  async renew(client) {
    const result = await ncEapi('/api/login/token/refresh', {}, client.signal, client.fetch)
    if (result.code !== 200 || result.success === false || result.data === false) throw Error('renewDenied')
  },
  async logout(client) {
    const result = await call(client, 'logout')
    if (result.code !== 200 || result.success === false || result.data === false) throw Error('uncertain')
    // 销毁本地分区前先读取，单纯本地断开无法证明平台已使旧会话失效。
    try {
      const after = await call(client, 'w/nuser/account/get')
      if (
        after.code === 200 &&
        ('account' in after || 'profile' in after) &&
        after.account == null &&
        after.profile == null
      )
        return
    } catch (error) {
      if (error instanceof Error && error.message === 'expired') return
    }
    throw Error('uncertain')
  },
  likes,
  resolve,
  async revalidate(client, song, purpose) {
    if (song.video || !song.remote || song.remote.programId) return song
    const id = String(song.remote.id)
    if (!valid(id)) throw new NotAvailable()
    const login = restrictionHint(song) === 'login'
    if (!login && purpose === 'play') return song
    const data = await call(client, 'v3/song/detail', { c: JSON.stringify([{ id }]) })
    const privilege = rowsOf(data.privileges).find((row) => String(row.id) === id)
    if (
      !privilege ||
      Number(privilege.st) !== 0 ||
      hasPlaybackBlock(privilege) ||
      !(Number(privilege.pl) > 0)
    )
      throw new NotAvailable()
    if (purpose === 'download' && !(Number(privilege.dl) > 0)) throw new NotAvailable('audio-download')
    if (!login) return song
    // 仅允许更新旧的明确登录提示，试听、DRM 和下载限制仍然有效。
    return {
      ...song,
      restricted: false,
      remote: { ...song.remote, needLogin: false, loginRequired: false }
    }
  },
  feed: accountFeed,
  async member(client, user, list, song, value) {
    if (!valid(list) || !valid(song)) throw Error('unsupported')
    const contains = async () => {
      const row = obj((await call(client, 'v6/playlist/detail', { id: list, n: 1, s: 0 })).playlist)
      if (
        String(row.id) !== list ||
        String(row.userId ?? obj(row.creator).userId) !== user.id ||
        row.specialType !== 0
      )
        throw Error('unsupported')
      const ids = rowsOf(row.trackIds).map((r) => String(r.id))
      if (
        !Array.isArray(row.trackIds) ||
        row.trackCount !== ids.length ||
        new Set(ids).size !== ids.length ||
        !ids.every(valid)
      )
        throw Error('changed')
      return ids.includes(song)
    }
    if ((await contains()) === value) return
    const response = await call(client, 'playlist/manipulate/tracks', {
      op: value ? 'add' : 'del',
      pid: list,
      trackIds: JSON.stringify([song]),
      imme: 'true'
    })
    if (response.code !== 200 || (await contains()) !== value) throw Error('uncertain')
  },
  async subscribe(client, user, id, value) {
    if (typeof id !== 'string') {
      if (id.clip ? id.kind !== 'videos' || !/^[a-f0-9]{32}$/i.test(id.id) : !valid(id.id))
        throw Error('unsupported')
      if ((await hasSaved(client, id)) === value) return
      const base = { albums: 'album', artists: 'artist', videos: 'mv', radios: 'djradio' } as const
      const key = id.id
      const response = await call(
        client,
        id.clip
          ? value
            ? 'cloudvideo/video/sub'
            : 'cloudvideo/video/unsub'
          : `${base[id.kind]}/${value ? 'sub' : 'unsub'}`,
        id.clip
          ? { id: key }
          : id.kind === 'artists'
            ? { artistId: key, artistIds: '[' + key + ']' }
            : id.kind === 'videos'
              ? { mvId: key, mvIds: JSON.stringify([key]) }
              : { id: key }
      )
      if (response.code !== 200 || (await hasSaved(client, id)) !== value) throw Error('uncertain')
      return
    }
    if (!valid(id)) throw Error('unsupported')
    const read = async () => {
      const item = obj((await call(client, 'v6/playlist/detail', { id, n: 1, s: 0 })).playlist)
      const owner = item.userId ?? obj(item.creator).userId
      if (
        String(item.id) !== id ||
        !valid(owner) ||
        String(owner) === user.id ||
        typeof item.subscribed !== 'boolean'
      )
        throw Error('unsupported')
      return item.subscribed
    }
    if ((await read()) === value) return
    const r = await call(client, value ? 'playlist/subscribe' : 'playlist/unsubscribe', { id })
    if (r.code !== 200 || (await read()) !== value) throw Error('uncertain')
  },
  async liked(client, user, id) {
    if (!valid(id)) throw Error('invalid')
    const result = await call(client, 'song/like/check', { trackIds: JSON.stringify([id]) })
    const ids = result.ids ?? result.songIds ?? obj(result.data).ids ?? result.data
    if (result.code === 200 && Array.isArray(ids) && ids.every((x) => String(x) === id))
      return ids.length > 0
    return (await likes(client, user)).includes(id)
  },
  async like(client, id, value, user) {
    if (!valid(id) || !valid(user.id)) throw Error('invalid')
    const result = await call(client, 'song/like', { userid: user.id, trackId: id, like: value })
    if (result.code !== 200 || result.success === false || result.data === false) throw Error('uncertain')
  },
  async dislike(client, feed, id) {
    if (!valid(id)) throw Error('invalid')
    const result =
      feed === 'daily'
        ? await call(client, 'v2/discovery/recommend/dislike', { resId: id, resType: 4, sceneType: 1 })
        : await call(client, 'radio/trash/add', { songId: id, alg: 'RT', time: 25 })
    if (result.code !== 200 || result.success === false || result.data === false) throw Error('uncertain')
  },
  async comment(client, user, request) {
    const { action, song, content, comment } = request
    if (!valid(song) || (action !== 'post' && !valid(comment))) throw Error('invalid')
    const threadId = ncCommentPrefixes[request.kind ?? 'song'] + song
    // 依据实际评论串验证归属，禁止信任渲染进程提供的作者。
    if (action === 'delete') {
      const data = await call(client, 'resource/comment/floor/get', {
        parentCommentId: String(comment),
        threadId,
        limit: 1,
        time: -1
      })
      const owner = obj(obj(data.data).ownerComment)
      if (
        String(owner.commentId) !== comment ||
        (owner.threadId != null && owner.threadId !== threadId) ||
        String(obj(owner.user).userId) !== user.id
      )
        throw Error('unsupported')
    }
    const paths = {
      post: 'resource/comments/add',
      reply: 'v1/resource/comments/reply',
      delete: 'resource/comments/delete',
      like: 'v1/comment/like',
      unlike: 'v1/comment/unlike'
    } as const
    const result = await call(client, paths[action], {
      threadId,
      ...(comment ? { commentId: comment } : {}),
      ...(content ? { content, resourceType: 0 } : {})
    })
    if (result.code !== 200 || result.success === false || result.data === false) throw Error('uncertain')
  }
}
