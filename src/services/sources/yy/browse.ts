import { type Context, type Results } from '../../catalogue/catalogue'
import { videoPage } from './search'
import { directoryPlaylists } from './directory'
import { playlist, recommended } from './playlists'
import { recommendation, related } from './videos'

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'mvTop') return recommendation('hot', page, signal)
  if (kind === 'related') return related(term, signal)
  if (kind === 'playlistId') return playlist(term, page, signal)
  if (kind === 'recommended') return recommended(page, signal)
  if (kind === 'playlist') return directoryPlaylists(term, page, signal)
  return videoPage(term, page, signal)
}
