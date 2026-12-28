import { cardDate, cardText } from '../../integrations/accountCards'
import { type AccountItem } from '../../integrations/sourceAccount'
import { audioSong } from '../../media/biliAudio'
import { obj, rowsOf } from '../../media/remote'
import { numberId, video } from './common'

export function accountId(value: unknown) {
  return typeof value === 'string' || Number.isSafeInteger(value) ? numberId(value) : ''
}

export function list(value: unknown, total?: unknown) {
  if (value == null && total === 0) return []
  if (!Array.isArray(value)) throw Error('invalid')
  return value
}

export function media(rows: unknown[], more: boolean, folder = false) {
  const items = rowsOf(rows).flatMap<AccountItem>((row) => {
    if (Number(row.state) < 0 || !cardText(row.title)) return []
    if (folder) {
      if (Number(row.attr) & 1) return []
      const upper = obj(row.upper)
      if (row.type === 12)
        return audioSong({ ...row, uid: upper.mid, uname: upper.name }).map((song) => ({ song }))
      if (row.type !== 2) return []
    }
    if (row.goto && row.goto !== 'av') return []
    const history = obj(row.history)
    if (row.history && history.business !== 'archive') return []
    const playedAt = row.history ? cardDate(row.view_at, true) : undefined
    return video({
      ...row,
      bvid: row.bvid ?? history.bvid,
      author: row.author_name ?? row.author,
      mid: row.author_mid ?? row.mid,
      playCount: obj(row.cnt_info).play ?? obj(row.stat).view ?? row.playCount ?? row.play
    }).map((song) => ({ song, playedAt }))
  })
  return { items, missing: rows.length - items.length, more: more && rows.length > 0 }
}
