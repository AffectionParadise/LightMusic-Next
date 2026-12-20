import { parseItems } from '../../search/sourceSearch'
import { qiDirectory, qiId } from '../../catalogue/qiDirectory'
import { asRows } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { field, obj } from '../../media/remote'
import { qiDetails, qiResource, qiTrack, qiVideoInfo, repairSongs } from './tracks'

export function decode(data: unknown): Local[] {
  if (Number(obj(data).errno) === 22001) throw Error('restricted')
  return parseItems(data, field(data, 'data', 'typeTrack'), (row) => qiTrack(row))
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const key = qiResource(q)
  if (key) {
    if (page !== 1) return []
    if (key.startsWith('V')) return qiTrack(await qiVideoInfo(key, signal), true)
    const id = await qiId('song', key, signal)
    const rows = await qiDetails([id], signal)
    if (!rows.length) throw Error('schema id')
    return rows.flatMap((row) => qiTrack(row))
  }
  if (/^https?:\/\//i.test(q.trim())) throw Error('id')
  const result = await qiDirectory(
    'search',
    { type: '1', pageSize: '30', pageNo: String(page), word: q },
    signal
  )
  const rows = asRows(field(result, 'data', 'typeTrack'))
  return parseItems(result, await repairSongs(rows, signal), (row) => qiTrack(row))
}
