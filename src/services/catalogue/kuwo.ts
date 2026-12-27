import JSON5 from 'json5'
import { task } from '../worker'
import { body, obj, clean, remoteTrack } from '../media/remote'
import { get, asRows, tiles, resultCount, kwArtists, tracks, metadata, type Row } from './catalogue'
import { picture } from '../../shared/picture'

export function kwId(value: unknown) {
  if (typeof value !== 'string' && !Number.isSafeInteger(value)) return ''
  const id = String(value)
  return /^[1-9]\d{0,22}$/.test(id) ? id : ''
}
export function current(row: Row) {
  return row.online == null || row.online === true || String(row.online) === '1'
}
export function kwVideos(rows: Row[]) {
  return tracks(rows.filter(current), (t) => {
    const { artist, credits } = kwArtists(t)
    return metadata(remoteTrack('KW', kwId(t.id), t.name, artist, 'MV', t.duration, true), t.pic, { credits })
  })
}
export function recording(row: Row) {
  const id = kwId(row.rid)
  return id && (row.musicrid == null || clean(row.musicrid).replace(/^MUSIC_/, '') === id) ? id : ''
}

export async function pc(url: string, signal: AbortSignal) {
  const raw = await body(url, signal)
  signal.throwIfAborted()
  // Full artist snapshots can take hundreds of milliseconds to parse.
  const data = obj(
    raw.length > 512 * 1024 && process.versions.electron
      ? await task(new URL('./json5Worker.js', import.meta.url), raw, signal)
      : JSON5.parse(raw)
  )
  signal.throwIfAborted()
  if (Number(data.code) === 429) throw Error('HTTP 429')
  if (
    data.success === false ||
    data.result === 'error' ||
    (data.code != null && ![0, 200].includes(Number(data.code)))
  )
    throw Error('restricted')
  return data
}

export async function web(route: string, params: Record<string, string | number>, signal: AbortSignal) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) query.set(key, String(value))
  query.set('httpsStatus', '1')
  const response = await get('https://wapi.kuwo.cn/api/www/' + route + '?' + query, signal)
  signal.throwIfAborted()
  if (Number(response.code) === 429) throw Error('HTTP 429')
  if (response.success === false || (response.code != null && Number(response.code) !== 200))
    throw Error('restricted')
  if (response.code == null || !response.data || typeof response.data !== 'object') throw Error('schema')
  return response.data
}

// A failed optional lookup cannot discard an otherwise usable catalogue page.
export async function optional<T>(signal: AbortSignal, read: (budget: AbortSignal) => Promise<T>) {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2500)])
  try {
    const value = await read(budget)
    budget.throwIfAborted()
    return value
  } catch {
    signal.throwIfAborted()
    return undefined
  }
}

// Only fall back on a broken transport or missing response shape. Do not
// route around an explicit refusal, wrong entity, or a successful empty page.
export async function recover<T>(signal: AbortSignal, first: () => Promise<T>, backup: () => Promise<T>) {
  signal.throwIfAborted()
  try {
    return await first()
  } catch (error) {
    signal.throwIfAborted()
    if (!(
      error instanceof SyntaxError ||
      error instanceof TypeError ||
      (error instanceof Error && /^(schema|HTTP 5\d\d|size|network|fetch failed)$/.test(error.message))
    ))
      throw error
    return backup()
  }
}

export async function musicDetail(id: string, signal: AbortSignal, legacySections = false) {
  if (!kwId(id)) throw Error('id')
  const response = await get(
    'https://wapi.kuwo.cn/api/www/music/musicInfo?mid=' + id + '&httpsStatus=1',
    signal
  )
  signal.throwIfAborted()
  const row = obj(response.data)
  if (Number(response.code) === 429) throw Error('HTTP 429')
  // Older section-only replies carry a prefixed ID and no business code.
  const legacy =
    legacySections && response.code == null && row.rid == null && row.musicrid === 'MUSIC_' + id
  if (response.success === false || (!legacy && Number(response.code) !== 200)) throw Error('restricted')
  if ((!legacy && recording(row) !== id) || !current(row)) throw Error('schema id')
  return { response, row }
}

export async function musicInfo(id: string, signal: AbortSignal, legacySections = false) {
  return (await musicDetail(id, signal, legacySections)).row
}

export function playlistArt(row: Row) {
  return [row.img700, row.img500, row.img300, row.img, row.pic].map(picture).find(Boolean)
}

export function playlistCards(rows: unknown) {
  return tiles('KW', 'playlist', rows, (t) => [
    kwId(t.id),
    t.name,
    t.uname || t.userName,
    playlistArt(t),
    { trackCount: resultCount(t.total) }
  ])
}

export function artistCards(data: Row) {
  const extra = Array.isArray(data.artistList) ? asRows(data.artistList) : []
  const list = Array.isArray(data.list) ? asRows(data.list) : asRows(data.artistList)
  const byId = new Map(extra.map((t) => [kwId(t.id), t]))
  return tiles('KW', 'artist', [...list, ...extra], (row) => {
    const id = kwId(row.id)
    const detail = byId.get(id)
    const fans = resultCount(detail?.artistFans ?? row.artistFans)
    const works = resultCount(row.musicNum ?? detail?.musicNum)
    return [
      id,
      row.name,
      row.country || detail?.country,
      row.pic300 || detail?.pic300 || row.pic120 || row.pic,
      { trackCount: works, ...(fans === undefined ? {} : { userStats: { fans } }) }
    ]
  })
}
export async function classified(
  route: 'getRcmPlayList' | 'getTagPlayList',
  params: Record<string, string>,
  signal: AbortSignal
) {
  const read = (raw: unknown) => {
    const data = obj(raw)
    const rows = asRows(data.data)
    if (data.pn != null && Number(data.pn) !== Number(params.pn)) throw Error('schema page')
    return {
      ...playlistCards(rows),
      more: data.total == null ? rows.length === 30 : Number(params.pn) * 30 < Number(data.total)
    }
  }
  const path = 'classify/playlist/' + route
  return recover(
    signal,
    async () =>
      read(
        (await pc('https://wapi.kuwo.cn/api/pc/' + path + '?' + new URLSearchParams(params), signal)).data
      ),
    async () => read(await web(path, params, signal))
  )
}
