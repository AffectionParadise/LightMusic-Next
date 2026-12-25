import type { PlaylistInfo } from '../../shared/playlist'
import { ncRead, optional } from '../integrations/neteaseRead'
import { entityPlays } from '../../shared/playCount'
import { asRows, resultCount } from './catalogue'
import { feedRows } from './tagResults'

function stationId(value: unknown) {
  return (typeof value === 'string' || Number.isSafeInteger(value)) && /^[1-9]\d{0,22}$/.test(String(value))
    ? String(value) : undefined
}

// The personalized feed and v2/get can both return placeholder zeroes.
// Cache only public IDs and totals, never a user's list or its order.
export async function recommendedRadios(raw: unknown, signal: AbortSignal) {
  signal.throwIfAborted()
  const rows = asRows(raw)
  if (!rows.some(row => stationId(row.id) && !entityPlays('NC', 'radio', row))) return rows
  const counts = await optional(signal, task =>
    feedRows('ncPublicRadioPlays', 'cached', task, async () => {
      const hot = await ncRead('djradio/hot/v1?offset=0&limit=100', task)
      return asRows(hot.djRadios).flatMap(row => {
        const id = stationId(row.id)
        const plays = entityPlays('NC', 'radio', row)
        return id && plays ? [{ id, plays }] : []
      })
    })
  )
  if (!counts?.length) return rows
  const byId = new Map(counts.map(row => [row.id, row.plays]))
  return rows.map(row => {
    const plays = byId.get(stationId(row.id))
    return plays && !entityPlays('NC', 'radio', row) ? { ...row, playCount: plays } : row
  })
}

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
