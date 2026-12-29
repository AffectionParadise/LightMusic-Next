import { accountCard, cardDate, cardText } from '../../integrations/accountCards'
import { accountId } from '../../integrations/websiteAccount'
import { type Subscription, type FeedResult } from '../../integrations/sourceAccount'
import { metadata } from '../../catalogue/catalogue'
import { episode } from './program'
import { obj, rowsOf, remoteTrack, credits } from '../../media/remote'
import { decode } from './search'
import { entityPlays, playCount, providerPlays } from '../../../shared/playCount'
import { picture } from '../../../shared/picture'

export const valid = (id: unknown) => /^[1-9]\d{0,22}$/.test(String(id))

export const size = 30

export function songs(raw: unknown): FeedResult {
  if (!Array.isArray(raw)) throw Error('invalid')
  const items = decode({ result: { songs: raw } }).map((song) => ({ song }))
  return { items, more: false, missing: raw.length - items.length }
}
export function recommendedMvs(raw: unknown): FeedResult {
  if (!Array.isArray(raw)) throw Error('invalid')
  const items = rowsOf(raw).flatMap((row) => {
    const id = row.mvId ?? row.id
    if ((typeof id !== 'string' && !Number.isSafeInteger(id)) || !valid(id)) return []
    // 已关注艺人的发行记录使用平铺的 MV 和艺人字段。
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
export function cards(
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
    // 历史记录在 data 外标注资源类型，只有内外标识一致才采用，禁止据此当作订阅。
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
      // 短片的 creator.userId 标识上传者，MV 署名使用艺人 ID。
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
        ...(playlist && Number(row.privacy) > 0 && { directory: { private: true } }),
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
