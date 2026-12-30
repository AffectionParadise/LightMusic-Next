import { fiveSingSearch, fiveSingVideoList } from '../../integrations/fiveSingApi'
import { fiveSingDirectory, fiveSingMatches } from '../../integrations/fiveSing'
import {
  tiles,
  tracks,
  metadata,
  resultCount,
  userStats,
  type Context,
  type Results
} from '../../catalogue/catalogue'
import { clean, obj, remoteTrack } from '../../media/remote'

export async function browse({ kind, page, term, signal }: Context): Promise<Results> {
  if (kind === 'mvTop') {
    const data = await fiveSingVideoList(page, signal)
    return tracks(obj(data.data).list, (t) =>
      metadata(
        remoteTrack('FS', t.id, t.title, t.user_name || obj(t.user).name, 'MV', t.duration, true),
        t.cover_url
      )
    )
  }
  if (kind === 'playlist' || kind === 'user') {
    let r
    try {
      r = await fiveSingSearch(term, kind, page, signal)
    } catch (error) {
      if (kind === 'playlist') return fiveSingMatches('playlist', term, page, signal, error)
      throw error
    }
    if (kind === 'user')
      return {
        ...tiles('FS', 'user', r.list, (t) => [
          t.id,
          t.nickName || t.userName || t.name,
          t.description || t.intro,
          t.pictureUrl || t.headUrl,
          { userStats: userStats('FS', t) }
        ]),
        more: r.more
      }
    return {
      ...tiles('FS', 'playlist', r.list, (t) => [
        t.userId + '_' + t.songListId,
        t.title,
        t.userName,
        t.pictureUrl,
        { trackCount: resultCount(t.songCnt), creatorId: clean(t.userId) }
      ]),
      more: r.more
    }
  }
  return fiveSingDirectory({ source: 'FS', kind, term, page, signal })
}
