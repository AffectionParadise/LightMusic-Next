import { readKey } from '../integrations/accountReads'
import { get, asRows, type Results } from './catalogue'
import { obj, clean } from '../media/remote'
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
