import { forumListings } from '../../catalogue/forumCatalogue'
import { type Local } from '../../../shared/model'
import { body } from '../../media/remote'

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const key = 'HF'
  const term = encodeURIComponent(q)
  const url = 'https://www.hifiti.net/search' + (page === 1 ? '?keyword=' + term : '/' + term + '/' + page)
  const text = await body(url, signal)
  return forumListings(key, text)
}
