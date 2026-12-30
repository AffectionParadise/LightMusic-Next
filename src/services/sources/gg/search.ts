import { type Local } from '../../../shared/model'
import { body } from '../../media/remote'
import { forumListings } from '../../catalogue/forumCatalogue'

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const key = 'GG'
  const term = encodeURIComponent(q)
  const url = 'https://www.gggmusic.com/search-' + term.replace(/-/g, '%2D').replace(/%/g, '_') + '.htm'
  const text = await body(url, signal)
  return forumListings(key, text, undefined, page * 30).slice((page - 1) * 30)
}
