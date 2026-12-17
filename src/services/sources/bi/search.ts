import { browse } from './browse'
import { type Local } from '../../../shared/model'

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return (await browse({ kind: 'mv', source: 'BI', term: q, page, signal })).songs
}
