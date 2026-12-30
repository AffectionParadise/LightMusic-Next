import { cardText } from '../../integrations/accountCards'
import { recentTracks, type ProviderAccount } from '../../integrations/sourceAccount'
import { ncEapi } from '../../integrations/neteaseApi'
import { recommendedRadios } from '../../catalogue/neteaseCounts'
import { obj, rowsOf } from '../../media/remote'
import { playlistTracks } from './search'
import { valid, size, cards, songs, recommendedMvs } from './accountCards'
import { call, likes, resolve, saved } from './accountLookup'
import { accountTimeline } from './accountTimeline'

export const accountFeed: ProviderAccount['feed'] = async (client, user, feed, page, list) => {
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
    case 'myComments':
    case 'receivedComments':
    case 'newSongs':
    case 'newVideos':
      return accountTimeline(client, user.id, feed, page)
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
}
