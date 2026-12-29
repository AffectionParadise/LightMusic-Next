import { createHmac, randomUUID } from 'node:crypto'
import type {
  AccountClient,
  ProviderAccount,
  FeedResult,
  Self
} from '../../services/integrations/sourceAccount'
import { withAccountReads } from '../../services/integrations/accountReads'
import {
  accountItemLimit,
  type AccountRequest,
  type AccountResult,
  type AccountSource
} from '../../shared/sourceAccounts'
import { entityKey, type Entity, type Local, type Track } from '../../shared/model'
import { avatarPicture, picture } from '../../shared/picture'
import { canComment } from '../../shared/comments'
import { canRequestDownload } from '../../shared/download'
import { canQueueDirectorySong } from '../playback/directoryPlay'
import { accountTargets, publicPlaylistId } from './accountTargets'
import type { continueQueue } from './accountQueue'

import { isAccountRecording, nativeId, type AccountRows } from './accountRows'

export type AccountFeedState = AccountRows & {
  salt: string
  queue?: ReturnType<typeof continueQueue>
}

export type AccountFeedOptions = {
  artwork?: (song: Local) => string | undefined
  describe?: (song: Local) => Track
  enrich?: (source: AccountSource, songs: Local[], signal: AbortSignal) => Promise<void> | undefined
  entity?: (item: Entity) => void
  isFavorite?: (key: string) => boolean
}

export function publicRecording(song: Local, source: AccountSource) {
  return (
    !song.path &&
    song.source === source &&
    !!nativeId(song) &&
    song.id.startsWith(source + '-') &&
    /^[A-Z]{2}-(?:MV-)?[a-f0-9]{64}$/.test(song.id)
  )
}
function menuFields(track: Track) {
  // 禁止将任意元数据、网址或未核实的署名映射到账号页。
  const identifier = (value?: string) => (value && /^[\w.!~*-]{1,256}$/.test(value) ? value : undefined)
  return {
    id: track.id,
    format: track.format,
    noDownload: track.noDownload,
    suggestion: track.suggestion,
    resourceId: identifier(track.resourceId),
    commentId: identifier(track.commentId),
    mvId: identifier(track.mvId),
    programId: identifier(track.programId)
  }
}
export function favoriteVideoKey(song: Local) {
  if (
    song.video &&
    nativeId(song) &&
    song.id.startsWith(song.source + '-MV-') &&
    /^[A-Z]{2}-MV-[a-f0-9]{64}$/.test(song.id)
  )
    return song.id
}

// 会话行可打开私有列表，但不得将其转为公共目录资源。
function privateDirectory(item: { title: string; directory?: { private?: boolean } }) {
  return item.directory?.private === true
}

function validatePage(data: FeedResult, source: AccountSource) {
  if (data.items.length > 500) throw Error('limit')
  if (data.items.some((item) => 'song' in item && item.song.source !== source)) throw Error('changed')
}

export async function readAccountFeed(
  q: Extract<AccountRequest, { op: 'feed' }>,
  {
    api,
    client,
    user,
    entry,
    options,
    validate,
    replacement
  }: {
    api: ProviderAccount
    client: AccountClient
    user: Self
    entry: AccountFeedState
    options: AccountFeedOptions
    validate: () => void
    replacement?: Local
  }
): Promise<Omit<AccountResult, 'accounts'>> {
  const { source } = q
  const selected = q.list && entry.items.get(q.list)
  // 来源也须按自身白名单核对请求的选择器。
  const allowed =
    (source === 'QQ' && ['dailyHistory', 'fm'].includes(q.feed)) ||
    (source === 'KG' && ['recommended', 'dailyHistory'].includes(q.feed))
  if (q.variant && (!allowed || q.page !== 1)) throw Error('unsupported')
  const list = selected && 'playlist' in selected ? selected.playlist : q.variant
  if (q.list && !selected) throw Error('changed')
  if (q.feed === 'playlist' ? !list : !!q.list || !api.feeds.includes(q.feed)) throw Error('unsupported')
  const parent =
    selected && 'playlist' in selected && selected.origin
      ? { feed: selected.origin.feed, directory: selected.directory }
      : undefined
  const data: FeedResult = replacement
    ? { items: [{ song: replacement }], more: false }
    : await withAccountReads(
        source,
        () =>
          parent
            ? api.feed(client, user, q.feed, q.page, list, parent)
            : api.feed(client, user, q.feed, q.page, list),
        client
      )
  validate()
  validatePage(data, source)
  if (api.completeCards) {
    await api.completeCards(client, user, q.feed, data.items)
    validate()
    validatePage(data, source)
  }
  // 账号页绕过目录搜索。仅补全公开录音标识，排除上传文件、节目、私有列表和视频标识。
  if (options.enrich && q.feed !== 'cloud') {
    const songs = data.items.flatMap((item) => {
      if (!('song' in item)) return []
      const t = item.song
      return isAccountRecording(t, source) ? [t] : []
    })
    if (songs.length) {
      const budget = AbortSignal.any([client.signal, AbortSignal.timeout(2500)])
      try {
        await options.enrich(source, songs, budget)
      } catch {
        // 可选详情查找失败不得丢弃有效的个人页面。
      }
      validate()
      // 可选补全会原地修改条目，再次校验后才能淘汰旧行或发布公共实体。
      validatePage(data, source)
    }
  }

  // 长列表中保持已打开的父项有效，操作键被淘汰后拒绝执行。
  if (q.list && selected) {
    entry.items.delete(q.list)
    entry.items.set(q.list, selected)
  }
  for (const key of entry.items.keys()) {
    if (entry.items.size + data.items.length <= accountItemLimit) break
    entry.items.delete(key)
  }
  const origin = { feed: q.feed, list: q.list, page: q.page, more: data.more }
  const items = data.items.map((item) => {
    const links = accountTargets(source, item)
    const image = 'image' in item ? (picture(item.image) ?? avatarPicture(item.image)) : undefined
    const publicId = !('song' in item) && publicPlaylistId(source, item, q.feed)
    const resource =
      !('song' in item) && !privateDirectory(item)
        ? publicId
          ? ({
              kind: 'playlist',
              id: publicId,
              name: item.title,
              by: item.subtitle || '',
              source
            } satisfies Entity)
          : links.entity
            ? ({
                kind: links.entity.kind.replace(/Id$/, '') as Entity['kind'],
                id: links.entity.term,
                name: links.entity.name,
                by: item.profileName ? '' : item.subtitle || '',
                source
              } satisfies Entity)
            : undefined
        : undefined
    // 用户明确打开个人资料前，均按账号行定位。
    const directory = resource?.kind === 'user' ? undefined : resource
    if (resource && !('song' in item)) {
      // 公开图片保留在主进程目录，下方会话句柄在账号断开时失效。
      options.entity?.({
        ...resource,
        image,
        plays: item.plays,
        trackCount: item.trackCount ?? item.episodes
      })
    }
    const track = 'song' in item ? options.describe?.(item.song) : undefined
    const key = randomUUID()
    const videoId =
      'song' in item && track?.video && source === 'BI'
        ? track.resourceId || nativeId(item.song)
        : undefined
    if ('song' in item && api.dislike && (q.feed === 'daily' || q.feed === 'fm')) item.feedback = q.feed
    if ('song' in item && api.dislike && source === 'QQ' && q.feed === 'radar') item.feedback = 'fm'
    if ('song' in item && q.feed === 'fm' && api.fmFeedback?.accepts(item.song)) item.feedback = 'fm'
    entry.items.set(key, { ...item, ...(image ? { image } : {}), origin })
    const fingerprint =
      'song' in item
        ? ['song', nativeId(item.song), item.song.remote?.programId, !!item.song.video]
        : item.playlist
          ? ['playlist', source === 'BI' && q.feed === 'audioCollections' ? 'audio' : 'list', item.playlist]
          : item.target
            ? [item.target.kind, item.target.id]
            : item.entity
              ? [item.entity.kind, item.entity.id]
              : item.profile
                ? q.feed === 'followingDynamic'
                  ? ['post', item.profile, item.published, item.title]
                  : ['profile', item.profile]
                : ['info', item.title, item.subtitle]
    return {
      key,
      ...(links.entity && { entity: links.entity.kind }),
      ...(links.album && { albumLink: true }),
      ...(links.artist && { artistLink: links.artist.name }),
      ...(links.artists && {
        artists: links.artists.map(({ name, destination }) => ({ name, linked: !!destination }))
      }),
      ...(image && { cover: 'light://art/avatar-account-' + key }),
      ...(!('song' in item) && {
        followers: item.followers,
        following: item.following,
        playlists: item.playlists,
        albums: item.albums,
        saves: item.saves,
        episodes: item.episodes,
        published: item.published,
        trackCount: item.trackCount,
        plays: item.plays,
        description: item.description?.slice(0, 300)
      }),
      ...(track && {
        ...('song' in item &&
          publicRecording(item.song, source) &&
          track.id === item.song.id && { media: menuFields(track) }),
        comments: canComment(track),
        download: canRequestDownload(track),
        ...(track.video && { plays: track.videoPlays ?? track.plays }),
        video: track.video,
        ...('song' in item && track.video && { videoKey: favoriteVideoKey(item.song) }),
        ...(videoId && { videoId })
      }),
      ...(item.playedAt && { playedAt: item.playedAt }),
      ...(data.group && { group: data.group.slice(0, 80) }),
      ...('song' in item &&
        data.plays?.has(nativeId(item.song)) && { plays: data.plays.get(nativeId(item.song)) }),
      identity: createHmac('sha256', entry.salt).update(JSON.stringify(fingerprint)).digest('base64url'),
      ...(directory && {
        resourceKey: entityKey(directory),
        resource: { kind: directory.kind, id: directory.id }
      }),
      ...(resource?.kind === 'user' &&
        options.isFavorite?.(entityKey(resource)) && { profileFavorite: true }),
      track:
        'song' in item
          ? !!nativeId(item.song) && !item.song.video && !item.song.remote?.programId
          : undefined,
      kind: 'song' in item ? ('song' as const) : item.playlist ? ('playlist' as const) : ('info' as const),
      subscription: api.subscribe && 'subscription' in item ? item.subscription : undefined,
      editable: api.member && 'editable' in item ? item.editable : undefined,
      feedback: 'song' in item ? item.feedback : undefined,
      ...('song' in item && {
        ...(q.feed === 'playlist' && !canQueueDirectorySong(item.song, source) && { unavailable: true }),
        cover: options.artwork?.(item.song),
        album: item.song.album?.slice(0, 160),
        duration: item.song.duration
      }),
      title: ('song' in item ? item.song.title : item.title).slice(0, 240),
      subtitle: ('song' in item ? item.song.artist : item.subtitle)?.slice(0, 180)
    }
  })
  const queue = entry.queue
  const proceed =
    q.continuation &&
    queue?.ticket === q.continuation &&
    queue.append(origin, data.items, source, data.missing)
  if (!proceed && !replacement) entry.queue = undefined
  return {
    page: {
      items,
      more: data.more,
      missing: data.missing,
      ...(data.variants?.length && { variants: data.variants, selectedVariant: data.selectedVariant })
    },
    continuation: proceed ? queue?.ticket : undefined
  }
}
