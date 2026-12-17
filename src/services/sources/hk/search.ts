import { directoryHits } from '../../search/sourceSearch'
import { type Local } from '../../../shared/model'
import { body, field, json, obj } from '../../media/remote'

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const source = 'HK'
  const t = encodeURIComponent(q)
  const text = await body(
    'https://haokan.baidu.com/haokan/ui-search/pc/search/video?query=' + t + '&type=video&rn=30&pn=' + page,
    signal
  )
  const data = json(text)
  if (field(data, 'data', 'anti') || [-412, -352].includes(Number(obj(data).code)))
    throw Error('restricted')
  return directoryHits(source, field(data, 'data', 'list'), true)
}
