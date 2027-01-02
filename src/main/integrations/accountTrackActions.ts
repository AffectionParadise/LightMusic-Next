import type { AccountRequest, AccountResult } from '../../shared/sourceAccounts'
import type { Local } from '../../shared/model'
import type { PersonalAction } from '../../shared/sourceAccounts'
import { canComment } from '../../shared/comments'
import { canRequestDownload } from '../../shared/download'
import { canQueueDirectorySong } from '../playback/directoryPlay'
import { publicRecording, favoriteVideoKey, type AccountFeedState, type AccountFeedOptions } from './accountFeed'
import { continueQueue, queueRows, type QueueWriter } from './accountQueue'
import { accountSong } from './accountRows'
import { accountTargets } from './accountTargets'
import type { FavoritePlacement } from '../library/favorites'

export type AccountDestination = { kind: 'play'; index: number } | { kind: 'favorites'; placement: FavoritePlacement }

export type AccountTrackOptions = Pick<AccountFeedOptions, 'describe'> & {
  dispatch?: (songs: Local[], action: PersonalAction) => Promise<string>
  register?: (songs: Local[]) => void
  accept: (songs: Local[], destination: AccountDestination) => Promise<void | QueueWriter>
}

type TrackAction = Extract<AccountRequest, { op: 'play' | 'tracks' | 'link' }>

// 行句柄只能在核验过的账号和当前页面内解析，整批通过资格检查后才交给曲库。
export async function accountTrackAction(
  q: TrackAction,
  entry: AccountFeedState,
  options: AccountTrackOptions,
  validate: () => void
): Promise<Omit<AccountResult, 'accounts'>> {
  const { source } = q
  if (q.op === 'link') {
    const item = entry.items.get(q.key)
    if (!item || ('song' in item && item.song.source !== source)) throw Error('changed')
    if (q.target === 'comments') {
      const t = 'song' in item && options.describe?.(item.song)
      if (!t || !canComment(t)) throw Error('unsupported')
      const { id, title, artist, album, duration, format, resourceId, commentId, programId, video } = t
      return {
        discussion: {
          id,
          source,
          title,
          artist,
          album,
          duration,
          format,
          resourceId,
          commentId,
          programId,
          video
        }
      }
    }
    const links = accountTargets(source, item)
    const destination = q.artistIndex === undefined ? links[q.target] : links.artists?.[q.artistIndex]?.destination
    if (!destination) throw Error('unsupported')
    return { destination }
  }
  if (q.op === 'tracks') {
    // 分派前解析整个批次，不得因键过期而静默截断。
    const songs = q.keys.map((key) => {
      const item = accountSong(entry, source, key)
      if (q.action === 'prepare' && !publicRecording(item.song, source)) throw Error('unsupported')
      if ((q.action === 'play' || q.action === 'insert' || q.action === 'append') &&
          item.origin?.feed === 'playlist' && !canQueueDirectorySong(item.song, source)) throw Error('unavailable')
      if (q.action === 'favoriteVideo' && !favoriteVideoKey(item.song)) throw Error('unsupported')
      if (q.action === 'download' && !canRequestDownload(options.describe?.(item.song)))
        throw Error('unsupported')
      return item.song
    })
    if (q.action === 'prepare') {
      if (!options.register) throw Error('unsupported')
      options.register(songs)
      return {}
    }
    if (!options.dispatch) throw Error('unsupported')
    const feedback = await options.dispatch(songs, q.action)
    validate()
    return { feedback }
  }
  const { items, index } = queueRows(entry.items, source, q.key, q.keys)
  entry.queue = undefined
  const playlist = items[index].origin.feed === 'playlist'
  const allowed = (song: Local) => !playlist || canQueueDirectorySong(song, source)
  const playable = items.filter(row => allowed(row.song))
  const selected = playable.indexOf(items[index])
  if (selected < 0) throw Error('unavailable')
  const write = await options.accept(playable.map(row => row.song), { kind: 'play', index: selected })
  validate()
  // 即使整页受限也保留原分页和签名，仅合格条目进入队列写入器。
  if (write && q.keys) entry.queue = continueQueue(items, more => {
    const next = more.filter(allowed)
    return !next.length || write(next)
  })
  return { continuation: entry.queue?.ticket }
}
