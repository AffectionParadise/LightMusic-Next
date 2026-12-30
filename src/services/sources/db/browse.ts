import { combineTagged } from '../../catalogue/tagResults'
import { dbPage } from './search'
import { tiles, type Context, type Results } from '../../catalogue/catalogue'
import { body } from '../../media/remote'
import { filmPictures } from './pictures'
import { filmography } from './filmography'

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'artistId') return filmography(term, page, signal)
  if (kind === 'artistPhotosId') return filmPictures(term, page, 'artist', signal)
  if (kind === 'radioId' || kind === 'radioPostersId')
    return filmPictures(term, page, kind === 'radioPostersId', signal)
  const q = encodeURIComponent(term)
  const { load } = await import('cheerio')
  if (kind === 'hotRadio') {
    const $ = load(
      await body('https://movie.douban.com/top250?start=' + (page - 1) * 25 + '&filter=', signal)
    )
    const entries = $('.item')
      .toArray()
      .map((el) => {
        const a = $(el).find('.hd a')
        return {
          id: a.attr('href')?.match(/subject\/(\d+)/)?.[1],
          name: a.find('.title').first().text(),
          pic: $(el).find('img').attr('src')
        }
      })
    return tiles('DB', 'radio', entries, (t) => [t.id, t.name, '电影', t.pic])
  }
  if (kind === 'album' || kind === 'user' || kind === 'radio') {
    const search = async (cat: Parameters<typeof dbPage>[0]) => {
      const { rows, more } = await dbPage(cat, term, page, signal)
      return { ...tiles('DB', kind, rows, (t) => [t.id, t.title, t.artist, t.image]), more }
    }
    return kind === 'radio'
      ? combineTagged([search(1002), search(1001), search(3114)], signal)
      : search(kind === 'album' ? 1003 : 1005)
  }
  const $ = load(
    await body(
      kind === 'artist'
        ? 'https://movie.douban.com/celebrities/search?search_text=' + q + '&start=' + (page - 1) * 15
        : 'https://music.douban.com/top250?start=' + (page - 1) * 25,
      signal
    )
  )
  const rows = $('a[href*="/subject/"],a[href*="/celebrity/"],a[href*="/musician/"]')
    .toArray()
    .map((el) => {
      const a = $(el),
        box = a.closest('tr,li')
      return {
        id: a.attr('href')?.match(/\/(?:subject|musician|celebrity)\/(\d+)/)?.[1],
        name: a.attr('title') || a.text(),
        artist: box.find('p.pl').text().split('/')[0],
        pic: box.find('img').attr('src')
      }
    })
  if (!rows.length) throw Error('restricted')
  const result = tiles('DB', kind === 'artist' ? 'artist' : 'album', rows, (t) => [
    t.id,
    t.name,
    t.artist,
    t.pic
  ])
  return kind === 'artist' ? { ...result, more: !!$('.paginator .next a').length } : result
}
