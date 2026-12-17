import { type Local } from '../../../shared/model'
import { body } from '../../media/remote'

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const key = 'GG'
  const term = encodeURIComponent(q)
  const url = 'https://www.gggmusic.com/search-' + term.replace(/-/g, '%2D').replace(/%/g, '_') + '.htm'
  const text = await body(url, signal)
  const { forumListings } = await import('../../catalogue/forumCatalogue')
  return forumListings(key, text, undefined, page * 30).slice((page - 1) * 30)
}
