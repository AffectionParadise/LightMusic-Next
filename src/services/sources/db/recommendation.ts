import { tiles, type Results } from '../../catalogue/catalogue'
import { body } from '../../media/remote'

export async function recommendation(code: string, page: number, signal: AbortSignal): Promise<Results> {
  if (code !== 'dbReleases') throw Error('schema unknown feed')
  if (page > 1) return { items: [], songs: [], more: false }
  const { load } = await import('cheerio')
  const $ = load(await body('https://music.douban.com/chart', signal))
  const section = $('h2')
    .filter((_, el) => $(el).text().trim().startsWith('豆瓣新碟榜'))
    .first()
    .next('ul')
  if (!section.length) throw Error('schema')
  const rows = section
    .find('p.entry')
    .toArray()
    .map((el) => {
      const link = $(el).find('a').first()
      return {
        id: link.attr('href')?.match(/^https:\/\/music\.douban\.com\/subject\/([1-9]\d{0,19})\/?$/)?.[1],
        name: link.text(),
        artist: $(el)
          .clone()
          .children()
          .remove()
          .end()
          .text()
          .replace(/^\s*\/\s*/, '')
      }
    })
  return { ...tiles('DB', 'album', rows, (t) => [t.id, t.name, t.artist]), more: false }
}
