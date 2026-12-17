import { tracks, metadata, type Context, type Results } from '../../catalogue/catalogue'
import { search } from './search'
import { body, remoteTrack } from '../../media/remote'

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'mvTop') {
    const { load } = await import('cheerio')
    const $ = load(
      await body('https://www.chatcyf.com/video/' + (page > 1 ? 'page/' + page + '/' : ''), signal)
    )
    const list = $('.post.list')
      .toArray()
      .map((el) => {
        const a = $(el).find('.con h3 a')
        return {
          id: a.attr('href')?.match(/topics\/(\d+)/)?.[1],
          title: a.text(),
          by: $(el).find('.author a').text(),
          image: $(el).find('.img img').attr('src')
        }
      })
    return tracks(list, (t) =>
      metadata(remoteTrack('FA', t.id, t.title, t.by || '发姐', 'MV', 0, true), t.image)
    )
  }
  return { items: [], songs: await search(term, page, signal) }
}
