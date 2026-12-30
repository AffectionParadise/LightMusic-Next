import { recommendationParam } from '../../../shared/recommendations'
import { type Context, type Results } from '../../catalogue/catalogue'
import { body } from '../../media/remote'
import { forumListings } from '../../catalogue/forumCatalogue'

export async function browse({ source, kind, term, page, signal }: Context): Promise<Results> {
  const param = recommendationParam(source, kind, term)
  const period = param.startsWith('index-0-')
  if (period && page > 1) return { items: [], songs: [], more: false }
  const url = 'https://www.hifiti.net/' + (kind === 'new' ? 'music' : 'top/week/download') + '?page=' + page

  const songs = forumListings(source, await body(url, signal))
  return { items: [], songs, more: !period && songs.length > 0 }
}
