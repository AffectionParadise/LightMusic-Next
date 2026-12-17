import { combineTagged } from '../../catalogue/tagResults'
import { get, tiles, type Context, type Results } from '../../catalogue/catalogue'
import { body } from '../../providers'

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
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
    const search = async (cat: number) => {
      const r = await get(
        'https://www.douban.com/j/search?cat=' + cat + '&q=' + q + '&start=' + (page - 1) * 20,
        signal
      )
      if (!Array.isArray(r.items)) throw Error('schema')
      const prefix = cat === 1001 ? 'book_' : cat === 3114 ? 'game_' : ''
      const rows = r.items.flatMap((html) => {
        const $ = load(String(html)),
          a = $('.result h3 a')
        const id = a.attr('onclick')?.match(/sid:\s*(\d+)/)?.[1]
        return id
          ? [
              {
                id: prefix + id,
                title: a.text(),
                artist: $('.subject-cast').text(),
                image: $('img').attr('src')
              }
            ]
          : []
      })
      return {
        ...tiles('DB', kind, rows, (t) => [t.id, t.title, t.artist, t.image]),
        more: r.items.length >= 20
      }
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
  return tiles('DB', kind === 'artist' ? 'artist' : 'album', rows, (t) => [t.id, t.name, t.artist, t.pic])
}
