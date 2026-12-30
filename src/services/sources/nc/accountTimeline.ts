import { cardImage, type AccountClient, type FeedResult } from '../../integrations/sourceAccount'
import { obj, rowsOf } from '../../media/remote'
import { recommendedMvs, size, songs } from './accountCards'
import { call } from './accountLookup'

type Timeline = 'receivedComments' | 'myComments' | 'newSongs' | 'newVideos'
type Visit = { userId: string; pages: Map<number, number> }
const visits = new WeakMap<AbortSignal, Map<Timeline, Visit>>()

// 同一登录可反复打开同一栏目。先登记本次请求，迟到的响应不能覆盖较新的分页链。
function begin(signal: AbortSignal, feed: Timeline, userId: string, page: number) {
  if (signal.aborted || !Number.isSafeInteger(page) || page < 1) throw Error('changed')
  const session = visits.get(signal) ?? new Map<Timeline, Visit>()
  visits.set(signal, session)
  const previous = session.get(feed)
  const pages = page > 1 && previous?.userId === userId ? previous.pages : new Map<number, number>()
  const cursor = pages.get(page)
  if (page > 1 && cursor === undefined) throw Error('changed')
  const visit = { userId, pages }
  session.set(feed, visit)
  return {
    before: cursor ?? (feed === 'myComments' ? 0 : Date.now()),
    publish(next?: number) {
      if (signal.aborted || session.get(feed) !== visit) throw Error('changed')
      // 上一页重查成功后才作废后续游标。失败时仍能用本页原游标重试。
      for (const n of visit.pages.keys()) if (n > page) visit.pages.delete(n)
      if (next !== undefined) visit.pages.set(page + 1, next)
    }
  }
}

export async function accountTimeline(
  client: AccountClient, userId: string, feed: Timeline, page: number
): Promise<FeedResult> {
  const { before, publish } = begin(client.signal, feed, userId, page)
  const mine = feed === 'myComments'
  const received = feed === 'receivedComments'
  const result = mine
    ? await call(client, 'comment/user/comment/history', {
        user_id: userId, limit: size, time: before, compose_reminder: 'true', compose_hot_comment: 'true'
      })
    : received
      ? await call(client, `v1/user/comments/${userId}`, {
          beforeTime: page === 1 ? -1 : before, limit: size, total: true, uid: userId
        })
      : await call(
          client, feed === 'newSongs' ? 'sub/artist/new/works/song/list' : 'sub/artist/new/works/mv/list',
          { limit: size, startTimestamp: before }
        )
  const data = obj(mine ? result.data : result.data ?? result)
  const raw = mine ? data.comments ?? data.list ?? result.comments
    : received ? data.comments : data.newWorks ?? data.list
  if (!Array.isArray(raw)) throw Error(mine ? 'unavailable' : 'invalid')
  const entries = rowsOf(raw)
  const rows = mine ? entries.map(row => obj(row.comment ?? row)) : entries
  const last = rows.at(-1)
  const next = Number(mine ? data.time ?? data.cursor ?? last?.time
    : data.lastTime ?? data.lastTimestamp ?? last?.publishTime ?? last?.time)
  const more = !!rows.length && (data.more === true || data.hasMore === true) &&
    Number.isSafeInteger(next) && next > 0 && (!before || next < before)
  let collection: FeedResult
  if (mine || received) {
    const items = rows.flatMap(row => {
      if (typeof row.content !== 'string') return []
      const user = obj(row.user)
      if (mine) return String(user.userId ?? row.userId) === userId ? [{ title: row.content }] : []
      return row.content.trim()
        ? [{ title: row.content, subtitle: String(user.nickname ?? ''), ...cardImage(user.avatarUrl) }]
        : []
    })
    collection = { items, missing: raw.length - items.length, more }
  } else {
    // 发行分组决定游标，解码时再展开组内的歌曲。
    const works = rows.flatMap(row => feed === 'newSongs' && Array.isArray(row.songLists)
      ? row.songLists : [row.song ?? row.mv ?? row.work ?? row])
    collection = { ...(feed === 'newSongs' ? songs(works) : recommendedMvs(works)), more }
  }
  publish(more ? next : undefined)
  return collection
}
