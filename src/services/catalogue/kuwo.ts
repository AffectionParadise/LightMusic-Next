import { obj, clean } from '../media/remote'
import { get, type Row } from './catalogue'

export function kwId(value: unknown) {
  if (typeof value !== 'string' && !Number.isSafeInteger(value)) return ''
  const id = String(value)
  return /^[1-9]\d{0,22}$/.test(id) ? id : ''
}
export function current(row: Row) {
  return row.online == null || row.online === true || String(row.online) === '1'
}
export function recording(row: Row) {
  const id = kwId(row.rid)
  return id && (row.musicrid == null || clean(row.musicrid).replace(/^MUSIC_/, '') === id) ? id : ''
}

export async function musicDetail(id: string, signal: AbortSignal, legacySections = false) {
  if (!kwId(id)) throw Error('id')
  const response = await get(
    'https://wapi.kuwo.cn/api/www/music/musicInfo?mid=' + id + '&httpsStatus=1',
    signal
  )
  signal.throwIfAborted()
  const row = obj(response.data)
  // Older section-only replies carry a prefixed ID and no business code.
  const legacy =
    legacySections && response.code == null && row.rid == null && row.musicrid === 'MUSIC_' + id
  if (response.success === false || (!legacy && Number(response.code) !== 200)) throw Error('restricted')
  if ((!legacy && recording(row) !== id) || !current(row)) throw Error('schema id')
  return { response, row }
}
