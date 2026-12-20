import type { PlaylistInfo } from '../../shared/playlist'
import { ncRead, optional } from '../integrations/neteaseRead'
import { resultCount } from './catalogue'

export async function ncCounts(info: PlaylistInfo, signal: AbortSignal) {
  const { kind, id } = info.item
  if (kind !== 'album' && kind !== 'playlist') return info
  const values = await optional(signal, (task) => ncRead(kind + '/detail/dynamic?id=' + id, task))
  if (!values || (values.id != null && String(values.id) !== id)) return info
  const fields = {
    saves: kind === 'playlist' ? values.bookedCount : values.subCount,
    likes: values.likedCount,
    shares: values.shareCount,
    comments: values.commentCount,
    plays: kind === 'playlist' ? values.playCount : undefined
  }
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const n = resultCount(fields[key])
    if (n != null) info[key] = n
  }
  if (info.plays != null) info.item.plays = info.plays
  return info
}
