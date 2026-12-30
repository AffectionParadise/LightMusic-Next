import type { AccountClient, AccountItem } from '../../integrations/sourceAccount'
import { cardDate, cardText } from '../../integrations/accountCards'
import { obj, rowsOf } from '../../media/remote'
import { accountId, list, media } from './accountMedia'
import { read } from './accountRequest'
import { api, video } from './common'

function dynamicArchive(row: ReturnType<typeof obj>) {
  const modules = obj(row.modules)
  const dynamic = obj(modules.module_dynamic)
  const major = obj(dynamic.major)
  const archive = obj(major.archive)
  const author = obj(modules.module_author)
  if (!archive.bvid) return
  return {
    bvid: archive.bvid,
    title: archive.title,
    desc: archive.desc,
    duration: archive.duration || archive.duration_text,
    cover: archive.cover,
    author: author.name,
    mid: author.mid,
    play: obj(archive.stat).play,
    pubdate: author.pub_ts
  }
}

function dynamicMedia(rows: unknown[], more: boolean) {
  const items = rowsOf(rows).flatMap<AccountItem>((row) => {
    const archive = dynamicArchive(row)
    if (archive) return video(archive).map((song) => ({ song }))
    const modules = obj(row.modules)
    const dynamic = obj(modules.module_dynamic)
    const desc = obj(dynamic.desc)
    const author = obj(modules.module_author)
    const title = cardText(desc.text, desc.orig_text, dynamic.type_name, row.type_name)
    const mid = accountId(author.mid)
    const name = cardText(author.name) || 'UP'
    return title && mid
      ? [{ title, subtitle: name, profile: mid, profileName: name, published: cardDate(author.pub_ts) }]
      : []
  })
  return { items, missing: rows.length - items.length, more: more && rows.length > 0 }
}

// 两种栏目分别持有下一页。相同页可重试，只有最后一次发起的请求能交付结果。
function cursorFeed<Cursor>() {
  type Visit = { owner: string; page: number; cursor?: Cursor }
  const visits = new WeakMap<AbortSignal, Visit>()
  return (signal: AbortSignal, owner: string, page: number) => {
    signal.throwIfAborted()
    const previous = visits.get(signal)
    if (!Number.isSafeInteger(page) || page < 1 ||
        (page > 1 && (previous?.owner !== owner || previous.page !== page || previous.cursor === undefined)))
      throw Error('changed')
    const visit = { owner, page, cursor: page === 1 ? undefined : previous?.cursor }
    visits.set(signal, visit)
    return {
      cursor: visit.cursor,
      finish(next?: Cursor) {
        signal.throwIfAborted()
        if (visits.get(signal) !== visit) throw Error('changed')
        if (next === undefined) visits.delete(signal)
        else visits.set(signal, { owner, page: page + 1, cursor: next })
      }
    }
  }
}

const dynamic = cursorFeed<string>()
const history = cursorFeed<{ max: string; before: number }>()

export async function followingDynamic(client: AccountClient, owner: string, page: number) {
  const request = dynamic(client.signal, owner, page)
  const offset = request.cursor ?? ''
  const data = await read(client,
    api + 'polymer/web-dynamic/v1/feed/all?type=all&platform=web&offset=' + encodeURIComponent(offset))
  const rows = list(data.items)
  const next = cardText(data.offset, data.next_offset)
  const more = (data.has_more === true || Number(data.has_more) === 1) && !!next && next !== offset
  const result = dynamicMedia(rows, more)
  request.finish(result.more ? next : undefined)
  return result
}

export async function recentVideos(client: AccountClient, owner: string, page: number) {
  const { cursor, finish } = history(client.signal, owner, page)
  const query = cursor ? '&business=archive&max=' + cursor.max + '&view_at=' + cursor.before : ''
  const data = await read(client, api + 'web-interface/history/cursor?type=archive&ps=30' + query)
  const rows = list(data.list)
  const next = obj(data.cursor)
  const max = accountId(next.max)
  const before = Number(next.view_at)
  const more = !!max && next.business === 'archive' && Number.isSafeInteger(before) &&
    before > 0 && before < (cursor?.before ?? Infinity)
  const result = media(rows, more)
  finish(result.more ? { max, before } : undefined)
  return result
}
