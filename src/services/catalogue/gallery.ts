import { readKey } from '../integrations/accountReads'
import { bookPictures, dbDocument, dbImage, gamePictures, mobileMoviePictures } from '../sources/db/subjects'
import { get, asRows, type Results } from './catalogue'
import { obj, clean, body } from '../media/remote'
import { picture } from '../../shared/picture'
import type { GalleryPhoto } from '../../shared/model'

// 各专辑有独立的 after_id，可能是含括号的字符串，须原样保留。
const cursors = new Map<string, { value: string; until: number }>()
export async function albumPictures(id: string, page: number, signal: AbortSignal): Promise<Results> {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  const key = (i: number) => readKey('DT', id + '/' + i)
  let from = page
  while (from > 1) {
    const cursor = cursors.get(key(from))
    if (cursor && cursor.until > Date.now()) break
    if (page - from >= 5) throw Error('cursor')
    from--
  }
  let after = from === 1 ? '' : cursors.get(key(from))!.value
  for (let n = from; n <= page; n++) {
    signal.throwIfAborted()
    const url =
      'https://www.duitang.com/napi/vienna/blog/by_album/?album_id=' +
      id +
      '&limit=30&after_id=' +
      encodeURIComponent(after)
    const response = await get(url, signal)
    if (response.status !== undefined && Number(response.status) !== 1) throw Error('restricted')
    const data = obj(response.data)
    const list = asRows(data.object_list)
    signal.throwIfAborted()
    const next = String(data.after ?? '')
    const more =
      Number(data.more) === 1 &&
      next !== after &&
      /^(?:\d{1,24}|\[\d{1,24}(?:,\d{1,24}){0,4}\])$/.test(next)
    if (more) {
      if (cursors.size >= 256) cursors.delete(cursors.keys().next().value!)
      cursors.set(key(n + 1), { value: next, until: Date.now() + 600000 })
    } else cursors.delete(key(n + 1))
    if (n < page && !more) break
    after = next
    if (n === page) {
      const photos: GalleryPhoto[] = []
      const seen = new Set<string>()
      for (const t of list.slice(0, 60)) {
        const src = picture(obj(t.photo).path)
        if (!src || seen.has(src) || !/(^|\.)(dtstatic|duitang)\.com$/i.test(new URL(src).hostname))
          continue
        seen.add(src)
        photos.push({ src, title: clean(t.msg).slice(0, 160) })
      }
      return { items: [], songs: [], photos, more }
    }
  }
  return { items: [], songs: [], photos: [], more: false }
}
export async function filmPictures(
  id: string,
  page: number,
  poster: boolean | 'artist',
  signal: AbortSignal
): Promise<Results> {
  if (poster === false && id.startsWith('book_')) return bookPictures(id, page, signal)
  if (poster === false && id.startsWith('game_')) return gamePictures(id, page, signal)
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  const start = (page - 1) * 30
  const url =
    poster === 'artist'
      ? 'https://movie.douban.com/celebrity/' + id + '/photos/?start=' + start
      : 'https://movie.douban.com/subject/' + id + '/photos?type=' +
        (poster ? 'R' : 'S') + '&start=' + start + '&sortby=like&size=a&subtype=a'
  let $
  try {
    $ = dbDocument(await body(url, signal))
  } catch (error) {
    signal.throwIfAborted()
    // 移动版公开图集可分页。独立海报只有第一页预览，影人照片不属于影片图集。
    if (poster !== 'artist' && (!poster || page === 1) && error instanceof Error &&
        /^(restricted|HTTP (403|404|410))$/.test(error.message))
      return mobileMoviePictures(id, page, poster, signal)
    throw error
  }
  const count = Number(
    $('span.count')
      .text()
      .match(/共\s*(\d+)\s*张/)?.[1]
  )
  const photos: GalleryPhoto[] = []
  for (const node of $('ul.poster-col3 .cover img').toArray().slice(0, 60)) {
    const src = dbImage($(node).attr('src')?.replace('/m/', '/l/'))
    if (src) photos.push({ src, title: clean($(node).attr('alt')) })
  }
  if (!photos.length && !$('.poster-col3,span.count').length) throw Error('schema')
  const total = Number.isSafeInteger(count) ? count : undefined
  return {
    items: [],
    songs: [],
    photos,
    total,
    more: total === undefined ? photos.length >= 30 : start + 30 < total
  }
}
