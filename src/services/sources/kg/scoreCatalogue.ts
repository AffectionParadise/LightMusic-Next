import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { asRows, tracks, type Results, type Row } from '../../catalogue/catalogue'
import { clean, obj, rowsOf } from '../../media/remote'
import { audioDetails, numeric, recording } from './records'

async function square(position: string, selected: string, signal: AbortSignal): Promise<Results> {
  const data = await kgCatalogue('/miniyueku/v1/opern_square/get_home_module_config', signal, {
    srcappid: '2919',
    position
  })
  const group =
    position === '2' ? data.good_selection : position === '3' ? data.music_textbook : data.classical_piano
  const byId = new Map<string, Row[]>()
  const collections = asRows(obj(group).list)
    .slice(0, 20)
    .flatMap((t) => {
      const id = numeric(t.collection_id),
        title = clean(t.title)
      if (!id || !title || byId.has(id)) return []
      const samples = rowsOf(position === '4' ? t.opern_list : t.song_list).slice(0, 12)
      byId.set(id, samples)
      return [
        {
          id,
          title,
          info: clean(t.info),
          sample: samples.map((s) => clean(s.song_name || s.opern_name)).filter(Boolean)
        }
      ]
    })
  if (!collections.length) throw Error('schema')
  if (selected === '0') return { items: [], songs: [], more: false, kg: { collections } }
  const records = byId.get(selected)
  if (!records?.length) throw Error('schema id')
  const ids = records.map((t) => numeric(t.album_audio_id)).filter(Boolean)
  if (!ids.length) throw Error('schema id')
  const songs = new Map<string, Row | null>()
  for (const row of await audioDetails(ids, signal)) {
    const id = numeric(obj(row.base).album_audio_id)
    if (ids.includes(id)) songs.set(id, songs.has(id) ? null : row)
  }
  const result = tracks(
    ids.flatMap((id) => songs.get(id) || []),
    (row) => recording(row)
  )
  if (!result.songs.length) throw Error('schema id')
  return { ...result, more: false, kg: { collections: collections.filter((t) => t.id === selected) } }
}

// A score is not a recording. Only the mix ID can bind the catalogue item
// to a song, and private or unavailable scores must not produce a result.
export async function scoreCatalogue(term: string, page: number, signal: AbortSignal): Promise<Results> {
  const featured = /^pick_([234])_(0|[1-9]\d{0,8})$/.exec(term)
  if (featured) return square(featured[1], featured[2], signal)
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
