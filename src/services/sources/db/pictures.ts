import type { GalleryPhoto } from '../../../shared/model'
import type { Results } from '../../catalogue/catalogue'
import { body, clean } from '../../media/remote'
import { bookPictures, dbDocument, dbImage, gamePictures, mobileMoviePictures } from './subjects'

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
