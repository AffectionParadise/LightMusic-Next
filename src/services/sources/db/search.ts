import { type Local } from '../../../shared/model'
import { body, field, json, obj, remoteTrack } from '../../media/remote'

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const source = 'DB'
  const t = encodeURIComponent(q)
  const text = await body(
    'https://www.douban.com/j/search?cat=1003&q=' + t + '&start=' + (page - 1) * 20,
    signal
  )
  const data = json(text)
  if (field(data, 'data', 'anti') || [-412, -352].includes(Number(obj(data).code)))
    throw Error('restricted')
  const { load } = await import('cheerio')
  const results = obj(data).items
  if (!Array.isArray(results)) throw Error('schema')
  return results.flatMap((raw) => {
    const $ = load(String(raw)),
      a = $('.result h3 a')
    return remoteTrack(
      source,
      a.attr('onclick')?.match(/sid:\s*(\d+)/)?.[1],
      a.text(),
      $('.subject-cast').text(),
      '专辑'
    )
  })
}
