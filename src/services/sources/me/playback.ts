import { type Link, type PlaybackRequest } from '../contract'
import { meAudio } from '../../media/meAudio'

export async function link({
  song: t,
  purpose,
  quality,
  signal
}: PlaybackRequest): Promise<Link | undefined> {
  return meAudio(t, quality, purpose, signal)
}
