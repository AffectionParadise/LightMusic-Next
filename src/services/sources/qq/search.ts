import { parseItems } from '../../search/sourceSearch'
import { qqSearch } from '../../search/searchApi'
import { qqSong } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { field, obj } from '../../media/remote'

export function decode(data: unknown): Local[] {
  const items = field(data, 'req', 'data', 'body', 'song', 'list')
  for (const code of [obj(data).code, field(data, 'req', 'code')]) {
    if (code != null && Number(code) !== 0) throw Error('schema ' + String(code))
  }
  if (items == null && field(data, 'req', 'data', 'meta', 'sum') === 0) return []

  return parseItems(data, items, (t) => {
    return qqSong(t)
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return decode(await qqSearch(q, 0, page, signal))
}
