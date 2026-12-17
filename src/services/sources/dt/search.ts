import { directoryHits } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { body, field, json, obj } from '../../media/remote'

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const source = 'DT'
  const t = encodeURIComponent(q)
  const text = await body(
    'https://www.duitang.com/napi/album/list/by_search/?kw=' +
      t +
      '&type=album&limit=30&start=' +
      (page - 1) * 30,
    signal
  )
  const data = json(text)
  if (field(data, 'data', 'anti') || [-412, -352].includes(Number(obj(data).code)))
    throw Error('restricted')
  return directoryHits(source, field(data, 'data', 'object_list'), false)
}
