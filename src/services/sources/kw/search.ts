import { repairAlbums } from './collections'
import { parseItems } from '../../search/sourceSearch'
import JSON5 from 'json5'
import { kuwoSongs } from '../../search/searchApi'
import { kwSong } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, field } from '../../media/remote'

export function decode(data: unknown): Local[] {
  const items = field(data, 'abslist')

  return parseItems(data, items, (t) => {
    return kwSong(t)
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const url = kuwoSongs(q, page)
  const text = await body(url, signal)
  const songs = decode(JSON5.parse(text))
  await repairAlbums(songs, signal)
  return songs
}
