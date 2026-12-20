import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { asRows, tracks, type Results, type Row } from '../../catalogue/catalogue'
import { clean, obj, rowsOf } from '../../media/remote'
import { audioDetails, numeric, recording } from './records'

// A score is not a recording. Only the mix ID can bind the catalogue item
// to a song, and private or unavailable scores must not produce a result.
export async function scoreCatalogue(term: string, page: number, signal: AbortSignal): Promise<Results> {
  const match = /^(rank|rec)_([1-4])_(0|[1-9]\d{0,9})$/.exec(term)
  if (!match) throw Error('id')
  const [, mode, instruments, tagid] = match
  const [data, tags] = await Promise.all([
    kgCatalogue(
      '/opern/v1/home/get_' + mode + '_opern',
      signal,
      { pagesize: '30', page: String(page), opern_level: '0', instruments, tagid },
      mode === 'rec' ? { exposure_mixids: '' } : {}
    ),
    page === 1
      ? kgCatalogue('/opern/v1/home/get_tags', AbortSignal.any([signal, AbortSignal.timeout(2200)])).catch(
          () => undefined
        )
      : undefined
  ])
  signal.throwIfAborted()
  const rows = asRows(data.list)
  if (rows.length > 30) throw Error('schema')
  const ids = rows.flatMap((t) => {
    const id = numeric(t.mixsongid)
    if (
      !id ||
      !rowsOf(t.list).some(
        (s) =>
          numeric(s.mixsongid) === id &&
          numeric(s.instruments) === instruments &&
          Number(s.status) === 1 &&
          Number(s.privacy) === 1 &&
          Number(s.can_play) === 1
      )
    )
      return []
    return [id]
  })
  const byMix = new Map<string, Row | null>()
  if (ids.length) {
    for (const row of await audioDetails([...new Set(ids)], signal)) {
      const id = numeric(obj(row.base).album_audio_id)
      if (id) byMix.set(id, byMix.has(id) ? null : row)
    }
  }
  return {
    ...tracks(
      ids.flatMap((id) => byMix.get(id) || []),
      (row) => recording(row)
    ),
    more: Number(data.have_next_page) === 1 && rows.length > 0,
    kg: {
      tags: rowsOf(tags?.list)
        .slice(0, 60)
        .flatMap((t) => {
          const id = numeric(t.tagid),
            name = clean(t.tagname).slice(0, 50)
          return id && name ? [{ id, name }] : []
        })
    }
  }
}
