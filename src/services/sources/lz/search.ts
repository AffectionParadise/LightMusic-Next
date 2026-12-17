import { directoryHits } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { body, field, json, obj } from '../../media/remote'

export async function search(_q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const source = 'LZ'
  const text = await body('https://www.lizhinb.com/api/v1/music/albums?per_page=30&page=' + page, signal)
  const data = json(text)
  if (field(data, 'data', 'anti') || [-412, -352].includes(Number(obj(data).code)))
    throw Error('restricted')
  return directoryHits(source, obj(data).items, false)
}
