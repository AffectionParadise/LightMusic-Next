import { renderSVG } from 'uqr'
import { accountCard, cardDate, cardText } from '../../integrations/accountCards'
import { accountId } from '../../integrations/websiteAccount'
import {
  accountAvatar,
  cardImage,
  recentTracks,
  identity,
  type AccountClient,
  type ProviderAccount,
  type Subscription,
  type FeedResult
} from '../../integrations/sourceAccount'
import { ncWeapi, ncEapi } from '../../integrations/neteaseApi'
import { metadata } from '../../catalogue/catalogue'
import { recommendedRadios } from '../../catalogue/neteaseCounts'
import { episode } from './program'
import { obj, rowsOf, remoteTrack, credits } from '../../media/remote'
import { decode, playlistTracks } from './search'
import { NotAvailable } from '../../media/mediaPolicy'
import { restrictionHint, hasPlaybackBlock } from '../../../shared/access'
import { ncCommentPrefixes } from '../../../shared/comments'
import { entityPlays, playCount, providerPlays } from '../../../shared/playCount'
import { picture } from '../../../shared/picture'

const valid = (id: unknown) => /^[1-9]\d{0,22}$/.test(String(id))
function call(
  client: AccountClient,
  path: Parameters<typeof ncWeapi>[0],
  params: Parameters<typeof ncWeapi>[1] = {}
) {
  return ncWeapi(path, params, client.signal, client)
}
const size = 30
async function likes(client: AccountClient, user: { id: string }) {
  const { ids } = await call(client, 'song/like/get', { uid: user.id })
  if (!Array.isArray(ids) || !ids.every(valid) || ids.length > 50000) throw Error('invalid')
  return [...new Set(ids.map(String))]
}
async function resolve(client: AccountClient, ids: string[]) {
  if (ids.length > size || !ids.every(valid)) throw Error('invalid')
  if (!ids.length) return []
  const data = await call(client, 'v3/song/detail', { c: JSON.stringify(ids.map((id) => ({ id }))) })
  if (!Array.isArray(data.songs)) throw Error('invalid')
  const byId = new Map(rowsOf(data.songs).map((row) => [String(row.id), row]))
  return decode({ result: { songs: ids.filter((id) => byId.has(id)).map((id) => byId.get(id)) } })
}
function songs(raw: unknown): FeedResult {
  if (!Array.isArray(raw)) throw Error('invalid')
  const items = decode({ result: { songs: raw } }).map((song) => ({ song }))
  return { items, more: false, missing: raw.length - items.length }
}
function recommendedMvs(raw: unknown): FeedResult {
  if (!Array.isArray(raw)) throw Error('invalid')
  const items = rowsOf(raw).flatMap((row) => {
    const id = row.mvId ?? row.id
    if ((typeof id !== 'string' && !Number.isSafeInteger(id)) || !valid(id)) return []
    // Followed artists' releases use flat MV and artist fields.
    const artists = credits(row.artists)
    const artistId = accountId(row.artistId)
    const artistName = cardText(row.artistName)
    if (!artists.length && artistId && artistName && !Array.isArray(row.artists))
      artists.push({ id: artistId, name: artistName })
    const tracks = remoteTrack(
      'NC',
      id,
      row.name ?? row.title ?? row.mvName,
      row.artists ?? artistName,
      'MV',
      Number(row.duration) / 1000,
      true
    )
    return metadata(tracks, picture(row.picUrl) || picture(row.cover) || picture(row.mvCoverUrl), {
      credits: artists, videoType: 0, playCount: providerPlays(row, true)
    }).map(
      (song) => ({ song })
    )
  })
  return { items, more: false, missing: raw.length - items.length }
}
function cards(
  raw: unknown,
  data: Record<string, unknown>,
  offset: number,
  playlist = false,
  kind?: Subscription['kind'],
  detail?: 'albumId' | 'radioId' | 'userId' | 'video' | 'program'
): FeedResult {
  if (!Array.isArray(raw)) throw Error('invalid')
  const items = rowsOf(raw).flatMap<FeedResult['items'][number]>((row) => {
    const person = detail === 'userId'
    if (detail === 'program') {
      const song = episode(row)[0]
      if (song) return [{ song, playedAt: cardDate(row.playedAt, true) }]
    }
    const title = cardText(person && row.nickname, row.name, row.title, row.videoName, row.mainTitle, row.topicName)
    if (!title) return []
    const video = kind === 'videos' || detail === 'video'
    const id = video ? (row.vid ?? row.mvId ?? row.id) : row.id
    const scalar = typeof id === 'string' || Number.isSafeInteger(id)
    // History names the resource type outside data. Accept that type only
    // when the outer and inner identifiers agree, never as a subscription.
    const history = detail === 'video' && scalar && row.id === id &&
      (typeof row.resourceId === 'string' || Number.isSafeInteger(row.resourceId)) &&
      String(row.resourceId) === String(id)
    const mlog = history && row.resourceType === 'MLOG' && typeof id === 'string' && /^[\w-]{1,110}$/.test(id)
    const clip = video && row.type === 1 && typeof id === 'string' && /^[a-f0-9]{32}$/i.test(id)
    const mv = video && scalar && valid(id) && (row.type === 0 ||
      (row.type == null && ((history && row.resourceType === 'MV') ||
        (row.mvId != null && String(row.mvId) === String(id)))))
    const target = kind && scalar && (video ? clip || mv : valid(id))
      ? { kind, id: String(id), ...(clip && { clip: true }) } : undefined
    const card = accountCard(row, {
      people: person || kind === 'artists', video,
      tracks: kind === 'albums' || detail === 'albumId' ? row.size : undefined
    })
    if (kind === 'radios' || detail === 'radioId') card.plays = entityPlays('NC', 'radio', row)
    if (clip || mv || mlog) {
      // A clip's creator.userId identifies the uploader. MV credits are artist IDs.
      const creators = clip || mlog ? row.creator ?? row.creators : undefined
      const creator = obj(Array.isArray(creators) && creators.length === 1 ? creators[0] : creators)
      const author = cardText(creator.userName, creator.nickname)
      const profile = author && accountId(creator.userId)
      const song = metadata(
        remoteTrack('NC', id, title, author || card.subtitle, 'MV', Number(row.durationms ?? row.duration) / 1000, true),
        card.image,
        {
          videoType: mlog ? 2 : clip ? 1 : 0,
          ...(mlog && { mlogId: id }),
          playCount: card.plays ?? playCount(row.playTime),
          credits: clip || mlog ? undefined : credits(row.artists)
        }
      )[0]
      if (song?.remote && song.artist && profile) song.remote.credits = [{ id: profile, name: song.artist }]
      if (song) return [{
        song, playedAt: card.playedAt,
        ...(target && { target: { ...target, kind: 'videos' as const }, subscription: true })
      }]
    }
    return [
      {
        title,
        ...card,
        ...(detail === 'program' && { subtitle: cardText(obj(row.radio).name, card.subtitle) }),
        ...(person && (typeof row.userId === 'string' || Number.isSafeInteger(row.userId)) && valid(row.userId)
          ? { profile: String(row.userId) } : {}),
        ...((detail === 'albumId' || detail === 'radioId') && scalar && valid(row.id)
          ? { entity: { kind: detail, id: String(row.id) } } : {}),
        target,
        subscription: target
          ? true
          : playlist && scalar && valid(row.id) && typeof row.subscribed === 'boolean' && row.specialType !== 5
            ? row.subscribed
            : undefined,
        playlist: playlist && scalar && valid(row.id) ? String(row.id) : undefined
      }
    ]
  })
  return {
    items,
    more:
      !!raw.length &&
      (data.more === true || data.hasMore === true || Number(data.count) > offset + raw.length),
    missing: raw.length - items.length
  }
}
const savedPaths = {
  albums: 'album/sublist',
  artists: 'artist/sublist',
  videos: 'cloudvideo/allvideo/sublist',
  radios: 'djradio/get/subed'
} as const
async function saved(client: AccountClient, kind: Subscription['kind'], offset: number) {
  const data = await call(client, savedPaths[kind], { offset, limit: size, total: true })
  return cards(kind === 'radios' ? data.djRadios : data.data, data, offset, false, kind)
}
async function hasSaved(client: AccountClient, target: Subscription) {
  for (let page = 0; page < 10; page++) {
    const result = await saved(client, target.kind, page * size)
    if (
      result.items.some(
        (item) => 'target' in item && item.target?.id === target.id && !!item.target.clip === !!target.clip
      )
    )
      return true
    if (result.missing) throw Error('uncertain')
    if (!result.more) return false
  }
  throw Error('limit')
}
const historyCursors = new WeakMap<AbortSignal, Map<number, number>>()
const cursors = {
  newSongs: new WeakMap<AbortSignal, Map<number, number>>(),
  newVideos: new WeakMap<AbortSignal, Map<number, number>>(),
  receivedComments: new WeakMap<AbortSignal, Map<number, number>>()
}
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
  async challenge(client) {
    const data = await call(client, 'login/qrcode/unikey', { type: 3 })
    const key = data.unikey ?? obj(data.data).unikey
    if (typeof key !== 'string' || !/^[\w-]{8,256}$/.test(key)) throw Error('invalid')
    const svg = renderSVG('https://music.163.com/login?codekey=' + key, { border: 4, ecc: 'M' })
    return {
      image: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
      async check() {
        const result = await call(client, 'login/qrcode/client/login', { key, type: 3 })
        switch (Number(result.code)) {
          case 800:
            return 'expired'
          case 801:
            return 'pending'
          case 802:
            return 'scanned'
          case 803:
            return 'confirmed'
          default:
            throw Error('invalid')
        }
      }
    }
  },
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
    // Read this partition before locally destroying it. A local disconnect alone
    // cannot prove that the platform invalidated the previous session.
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
    // Only the old, explicit sign-in hint may be superseded. Trial, DRM and download flags remain binding.
    return {
      ...song,
      restricted: false,
      remote: { ...song.remote, needLogin: false, loginRequired: false }
    }
  },
  async feed(client, user, feed, page, list) {
    const offset = (page - 1) * size,
      paging = { limit: size, offset }
    switch (feed) {
      case 'dailyHistory': {
        const history = obj((await call(client, 'discovery/recommend/songs/history/recent')).data)
        const dates = history.dates
        if (!Array.isArray(dates)) throw Error('unavailable')
        if (!dates.length && page === 1) return { items: [], more: false }
        const date = dates[page - 1]
        if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('changed')
        const result = await call(client, 'discovery/recommend/songs/history/detail', { date })
        const data = obj(result.data)
        return { ...songs(data.songs ?? data.dailySongs), group: date, more: page < dates.length }
      }
      case 'suggestedRadios': {
        const result = await call(client, 'djradio/personalize/rcmd', { limit: size })
        const rows = await recommendedRadios(result.data ?? result.djRadios, client.signal)
        return cards(rows, {}, 0, false, undefined, 'radioId')
      }
      case 'suggestedPrograms': {
        const { result } = await call(client, 'personalized/djprogram')
        if (!Array.isArray(result)) throw Error('invalid')
        return cards(result.map((entry) => obj(entry).program), {}, 0, false, undefined, 'program')
      }
      case 'suggestedVideos':
        return recommendedMvs((await call(client, 'personalized/mv')).result)
      case 'topics': {
        const result = await call(client, 'topic/sublist', { ...paging, total: true })
        return cards(result.data ?? result.topics, result, offset)
      }
      case 'receivedComments':
      case 'newSongs':
      case 'newVideos': {
        const state = cursors[feed]
        const pages = page === 1 ? new Map<number, number>() : state.get(client.signal)
        if (!pages || (page > 1 && !pages.has(page))) throw Error('changed')
        const before = pages.get(page) ?? Date.now()
        const comments = feed === 'receivedComments'
        const result = comments
          ? await call(client, `v1/user/comments/${user.id}`, {
              beforeTime: page === 1 ? -1 : before,
              limit: size,
              total: true,
              uid: user.id
            })
          : await call(
              client,
              feed === 'newSongs' ? 'sub/artist/new/works/song/list' : 'sub/artist/new/works/mv/list',
              { limit: size, startTimestamp: before }
            )
        const data = obj(result.data ?? result)
        const raw = comments ? data.comments : (data.newWorks ?? data.list)
        if (!Array.isArray(raw)) throw Error('invalid')
        const rows = rowsOf(raw)
        const last = rows.at(-1)
        const next = Number(data.lastTime ?? data.lastTimestamp ?? last?.publishTime ?? last?.time)
        const more =
          !!rows.length &&
          (data.more === true || data.hasMore === true) &&
          Number.isSafeInteger(next) &&
          next > 0 &&
          next < before
        if (more) pages.set(page + 1, next)
        state.set(client.signal, pages)
        if (comments) {
          const items = rows.flatMap((row) =>
            typeof row.content === 'string' && row.content.trim()
              ? [
                  {
                    title: row.content,
                    subtitle: String(obj(row.user).nickname ?? ''),
                    ...cardImage(obj(row.user).avatarUrl)
                  }
                ]
              : []
          )
          return { items, missing: raw.length - items.length, more }
        }
        // New songs can arrive in release groups. The paging cursor above belongs
        // to the group, while the song decoder needs its individual tracks.
        const works = rows.flatMap((row) =>
          feed === 'newSongs' && Array.isArray(row.songLists)
            ? row.songLists
            : [row.song ?? row.mv ?? row.work ?? row]
        )
        const collection = feed === 'newSongs' ? songs(works) : recommendedMvs(works)
        return { ...collection, more }
      }
      case 'daily':
        return songs(obj((await call(client, 'v3/discovery/recommend/songs')).data).dailySongs)
      case 'fm':
        return songs((await call(client, 'v1/radio/get')).data)
      case 'recommended':
        return cards((await call(client, 'v1/discovery/recommend/resource')).recommend, {}, 0, true)
      case 'likes': {
        const ids = await likes(client, user),
          chunk = ids.slice(offset, offset + size)
        const items = (await resolve(client, chunk)).map((song) => ({ song }))
        return { items, more: offset + size < ids.length, missing: chunk.length - items.length }
      }
      case 'collection': {
        const data = await call(client, 'user/playlist/collect', {
          userId: user.id, ...paging, isWebview: 'true', includeRedHeart: 'true', includeTop: 'true'
        })
        const body = obj(data.data)
        return cards(body.playlists ?? body.playlist ?? data.playlist ?? data.playlists ?? data.data,
          { ...data, ...body }, offset, true)
      }
      case 'playlists': {
        const data = await call(client, 'user/playlist', { uid: user.id, ...paging, includeVideo: true })
        const result = cards(data.playlist, data, offset, true)
        const owned = new Map(
          rowsOf(data.playlist)
            .filter((r) => String(r.userId ?? obj(r.creator).userId) === user.id)
            .map((r) => [String(r.id), r.specialType === 0])
        )
        for (const item of result.items)
          if ('playlist' in item && item.playlist && owned.has(item.playlist)) {
            delete item.subscription
            item.editable = owned.get(item.playlist)
          }
        return result
      }
      case 'playlist': {
        if (!list || !valid(list)) throw Error('invalid')
        const data = await call(client, 'v6/playlist/detail', { id: list, n: offset + size, s: 0 })
        const result = await playlistTracks(obj(data.playlist), list, offset, client.signal)
        return {
          items: result.songs.map((song) => ({ song })),
          more: result.more,
          missing: result.ncGap && result.ncGap.positions.length + (result.more ? 0 : result.ncGap.unlisted)
        }
      }
      case 'radios':
      case 'albums':
      case 'artists':
      case 'videos':
        return saved(client, feed, offset)
      case 'recentVideos':
      case 'recentAlbums':
      case 'recentPlaylists':
      case 'recentRadios':
      case 'recentVoices': {
        const path = {
          recentVideos: 'play-record/newvideo/list',
          recentAlbums: 'play-record/album/list',
          recentPlaylists: 'play-record/playlist/list',
          recentRadios: 'play-record/djradio/list',
          recentVoices: 'play-record/voice/list'
        } as const
        const data = obj((await call(client, path[feed], { limit: 100 })).data)
        if (!Array.isArray(data.list)) throw Error('invalid')
        if (feed === 'recentVoices') {
          const programs = rowsOf(data.list).map((row) => {
            const detail = obj(row.data)
            const voice = obj(detail.pubDJProgramData ?? detail.voice ?? detail.program ?? detail)
            return {
              ...voice,
              name: cardText(voice.name, voice.title, voice.voiceName, obj(voice.mainSong).name),
              playedAt: row.playTime
            }
          })
          return cards(programs, {}, 0, false, undefined, 'program')
        }
        return cards(
          rowsOf(data.list).map((row) => ({
            ...obj(row.data), playedAt: row.playTime,
            ...(feed === 'recentVideos' && { resourceType: row.resourceType, resourceId: row.resourceId })
          })),
          {},
          0,
          feed === 'recentPlaylists',
          undefined,
          feed === 'recentAlbums' ? 'albumId' : feed === 'recentRadios' ? 'radioId' : feed === 'recentVideos' ? 'video' : undefined
        )
      }
      case 'week':
      case 'allTime': {
        const week = feed === 'week'
        const data = await call(client, 'v1/play/record', { uid: user.id, type: week ? 1 : 0 })
        const rows = week ? data.weekData : data.allData
        if (!Array.isArray(rows)) throw Error('invalid')
        const part = rowsOf(rows).slice(offset, offset + size)
        const plays = new Map<string, number>()
        for (const row of part) {
          const id = obj(row.song).id
          if (
            valid(id) &&
            typeof row.playCount === 'number' &&
            Number.isSafeInteger(row.playCount) &&
            row.playCount >= 0
          )
            plays.set(String(id), row.playCount)
        }
        return {
          ...songs(part.map((row) => row.song)),
          plays,
          more: offset + size < rows.length
        }
      }
      case 'myRadio': {
        const data = await call(client, 'djradio/get/byuser', { userId: user.id })
        return cards(data.djRadios, {}, 0, false, undefined, 'radioId')
      }
      case 'programs': {
        const data = await call(client, `dj/program/${user.id}`, paging)
        return cards(data.programs, data, offset, false, undefined, 'program')
      }
      case 'following':
      case 'followers': {
        const fans = feed === 'followers'
        const data = fans
          ? await ncEapi(
              `/api/user/getfolloweds/${user.id}`,
              { userId: user.id, time: 0, ...paging, getcounts: true },
              client.signal,
              client.fetch
            )
          : await call(client, `user/getfollows/${user.id}`, { ...paging, order: true })
        const rows = fans ? data.followeds : data.follow
        if (data.code !== 200 || !Array.isArray(rows)) throw Error('invalid')
        return cards(
          rows,
          { more: data.more, count: data.size ?? data.total },
          offset, false, undefined, 'userId'
        )
      }
      case 'counts': {
        const data = await call(client, 'subcount')
        const items = Object.entries({
          created: data.createdPlaylistCount,
          subscribed: data.subPlaylistCount,
          programs: data.programCount,
          myRadio: data.createDjRadioCount,
          albums: data.subAlbumCount,
          artists: data.artistCount,
          videos: data.mvCount,
          radios: data.djRadioCount
        }).flatMap(([title, n]) =>
          Number.isSafeInteger(n) && Number(n) >= 0 ? [{ title, subtitle: String(n) }] : []
        )
        if (!items.length) throw Error('unavailable')
        return { items, more: false }
      }
      case 'level': {
        const data = obj((await call(client, 'user/level')).data)
        if ((data.userId != null && String(data.userId) !== user.id) || !Number.isInteger(data.level))
          throw Error('unavailable')
        return { items: [{ title: 'Lv.' + data.level }], more: false }
      }
      case 'membership': {
        const data = obj(
          (await call(client, 'music-vip-membership/front/vip/info', { userId: user.id })).data
        )
        if ((data.userId != null && String(data.userId) !== user.id) || !Number.isInteger(data.redVipLevel))
          throw Error('unavailable')
        return { items: [{ title: 'VIP · Lv.' + data.redVipLevel }], more: false }
      }
      case 'myComments': {
        const pages = page === 1 ? new Map<number, number>() : historyCursors.get(client.signal)
        if (!pages || (page > 1 && !pages.has(page))) throw Error('changed')
        const time = pages.get(page) ?? 0
        const result = await call(client, 'comment/user/comment/history', {
          user_id: user.id,
          limit: size,
          time,
          compose_reminder: 'true',
          compose_hot_comment: 'true'
        })
        const data = obj(result.data)
        const raw = data.comments ?? data.list ?? result.comments
        if (!Array.isArray(raw)) throw Error('unavailable')
        const rows = rowsOf(raw).map((row) => obj(row.comment ?? row))
        const items = rows.flatMap((row) =>
          String(obj(row.user).userId ?? row.userId) === user.id && typeof row.content === 'string'
            ? [{ title: row.content }]
            : []
        )
        const next = Number(data.time ?? data.cursor ?? rows.at(-1)?.time)
        const more = !!(
          rows.length &&
          (data.hasMore === true || data.more === true) &&
          Number.isSafeInteger(next) &&
          next > 0 &&
          (!time || next < time)
        )
        if (more) pages.set(page + 1, next)
        historyCursors.set(client.signal, pages)
        return { items, missing: raw.length - items.length, more }
      }
      case 'recent': {
        const list = obj((await call(client, 'play-record/song/list', { limit: 100 })).data).list
        if (!Array.isArray(list)) throw Error('invalid')
        const rows = rowsOf(list)
        return recentTracks(
          songs(rows.map((r) => r.data)),
          rows.map((r) => ({ id: String(obj(r.data).id), time: r.playTime }))
        )
      }
      case 'cloud': {
        const data = await call(client, 'v1/cloud/get', paging)
        if (!Array.isArray(data.data)) throw Error('invalid')
        const rows = rowsOf(data.data)
        const ids = rows
          .filter((r) => valid(r.songId) && (!r.songName || !r.artist))
          .map((r) => String(r.songId))
          .slice(0, size)
        const extra = new Map<string, Record<string, unknown>>()
        if (ids.length) {
          const detail = await call(client, 'v1/cloud/get/byids', { songIds: ids.join(',') })
          for (const row of rowsOf(detail.data))
            if (ids.includes(String(row.songId))) extra.set(String(row.songId), row)
        }
        return cards(
          rows.map((row) => {
            const info = extra.get(String(row.songId))
            return {
              name: row.songName || info?.songName || row.fileName,
              artistName: row.artist || info?.artist
            }
          }),
          data,
          offset
        )
      }
      case 'purchasedAlbums': {
        const result = await call(client, 'digitalAlbum/purchased', { ...paging, total: true })
        const data = { ...result, ...obj(result.data) }
        const rows = data.paidAlbums ?? data.albums ?? data.list ?? data.data
        if (rows == null && (data.count === 0 || data.total === 0)) return { items: [], more: false }
        if (!Array.isArray(rows)) throw Error('invalid')
        return cards(
          rows.map((row) => obj(row).album ?? row),
          { ...data, count: data.count ?? data.total },
          offset, false, undefined, 'albumId'
        )
      }
      case 'purchases': {
        const data = await call(client, 'single/mybought/song/list', paging)
        const rows =
          data.list ??
          data.songs ??
          data.songList ??
          obj(data.data).list ??
          obj(data.data).songs ??
          data.data
        if (!Array.isArray(rows) && data.code === 200 && (data.count === 0 || data.total === 0))
          return { items: [], more: false }
        if (!Array.isArray(rows)) throw Error('unavailable')
        return {
          ...songs(rowsOf(rows).map((row) => row.song ?? row.songInfo ?? row)),
          more:
            data.more === true ||
            obj(data.data).hasMore === true ||
            Number(obj(data.data).count) > offset + rows.length
        }
      }
      default:
        throw Error('unsupported')
    }
  },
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
    // Ownership is checked against the actual thread, never a renderer-supplied author.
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
