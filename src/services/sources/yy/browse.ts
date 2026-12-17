import { type Context, type Results } from '../../catalogue/catalogue'
import { search } from './search'

export async function browse({ term, page, signal }: Context): Promise<Results> {
  return { items: [], songs: await search(term, page, signal) }
}
