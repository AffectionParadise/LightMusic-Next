import { load } from 'cheerio'
import { asRows, playlistPage, tiles, tracks, type Results, type Row } from '../../catalogue/catalogue'
import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { clean, field, obj, responseBytes, rowsOf } from '../../media/remote'
import { audioDetails, fileHash, numeric, recording } from './records'

// Never navigate to a jump_url returned by a chart. Read only the fixed public
// pages below, and treat embedded JSON (including the JSONP wrapper) as data.
async function readPage(url: string, signal: AbortSignal) {
  const res = await fetch(url, { signal, redirect: 'error', credentials: 'omit' })
  return (await responseBytes(res, 2 * 1024 * 1024)).toString('utf8')
}

async function albumSales(all: boolean, signal: AbortSignal): Promise<Results> {
  const method = all ? 'All' : 'OneDay'
  const callback = 'albumRankingCrossDomain' + method
  const body = (
    await readPage(
      'https://zhuanjidata.kugou.com/v3/albumRankingList/crossDomain' +
        method +
        '?appid=0&version=v1&callback=' +
        callback,
      signal
    )
  )
    .trim()
    .replace(/;$/, '')
  if (!body.startsWith(callback + '(') || !body.endsWith(')')) throw Error('schema')
  const data = obj(JSON.parse(body.slice(callback.length + 1, -1)))
  if (data.status !== 1) throw Error('schema')
  const result = tiles('KG', 'album', asRows(data.list).slice(0, 20), (t) => [
    numeric(t.albumid),
    t.albumname,
    t.singername,
    t.img
  ])
  if (!result.items.length) throw Error('schema')
  return { ...result, more: false, kg: { special: all ? 'salesAll' : 'salesDay' } }
}

async function topSongs(page: number, signal: AbortSignal): Promise<Results> {
  const d = await kgCatalogue(
    '/kmr/qmusic/rank/audio',
    signal,
    {},
    { rank_id: 195303, pagesize: 30, date_day: '', page },
    'openapi.kugou.com'
  )
  if (numeric(obj(d.rank_info).rank_id) !== '195303') throw Error('schema id')
  const entries = asRows(d.songlist)
  if (entries.length > 30) throw Error('schema')
  const chart: NonNullable<Results['chart']> = {}
  const unavailablePositions: number[] = []
  let position = (page - 1) * 30
  const result = tracks(entries, (row) => {
    position++
    const song = obj(row.song)
    const songs =
      numeric(row.album_audio_id) === numeric(obj(song.base).album_audio_id) ? recording(song) : []
    if (!songs.length) unavailablePositions.push(position)
    for (const t of songs) chart[t.id] = { rank: position, period: clean(obj(d.rank_info).update_time) }
    return songs
  })
  result.chart = chart
  result.kg = { unavailable: unavailablePositions.length, unavailablePositions }
  return playlistPage(result, page, d.total, entries.length)
}

async function publicSongs(ai: boolean, signal: AbortSignal): Promise<Results> {
  const page = await readPage(
    ai
      ? 'https://m.kugou.com/ssr/aik_ssr/rank?tab=3'
      : 'https://yobang.tencentmusic.com/chart/uni-chart/rankList/',
    signal
  )
  const script = load(page)('script#__NEXT_DATA__[type="application/json"]')
  if (script.length !== 1) throw Error('schema')
  const props = obj(field(JSON.parse(script.text()), 'props', 'pageProps'))
  const home = obj(field(props, 'state', 'homeData', 'data'))
  if (ai && Number(home.rank_id) !== 3) throw Error('schema id')
  const list = asRows(ai ? obj(home.rankData).list : props.chartsList)
  const ids = new Map<string, { hash: string; rank: number }>()
  for (const [i, t] of list.slice(0, ai ? 20 : 10).entries()) {
    const id = numeric(ai ? t.mixsongid : t.kgTrackId)
    const hash = fileHash(obj(t.kmrInfo).hash)
    if (!id || ids.has(id) || Number(t.rank) !== i + 1) continue
    if (ai && (id !== numeric(obj(t.kmrInfo).album_audio_id) || !hash)) continue
    ids.set(id, { hash: hash.toLowerCase(), rank: i + 1 })
  }
  if (!ids.size) throw Error('schema id')
  const details = new Map<string, Row | null>()
  for (const row of await audioDetails([...ids.keys()], signal)) {
    const id = numeric(obj(row.base).album_audio_id)
    if (!ids.has(id) || (ai && ids.get(id)?.hash !== fileHash(obj(row.audio_info).hash).toLowerCase()))
      continue
    details.set(id, details.has(id) ? null : row)
  }
  const result = tracks(
    [...ids.keys()].flatMap((id) => details.get(id) || []),
    (row) => recording(row)
  )
  if (!result.songs.length) throw Error('schema id')
  const period = ai ? numeric(home.period) : clean(props.issueTitle).slice(0, 60)
  result.chart = {}
  for (const song of result.songs) {
    const position = ids.get(numeric(song.remote?.kgMixId))
    if (!position) throw Error('schema id')
    result.chart[song.id] = { rank: position.rank, period }
  }
  return {
    ...result,
    more: false,
    kg: { special: ai ? 'ai' : 'uni', issue: ai ? undefined : period }
  }
}

// Merchandise and ringtone excerpts have no recording IDs. They are never
// playable rows, even when an artist and a song name happen to match.
async function excerpt(id: string, signal: AbortSignal): Promise<Results> {
  const data = await kgCatalogue('/ocean/v6/rank/list', signal, { plat: '2', withsong: '1', parentid: '0' })
  const rank = asRows(data.info).find((t) => numeric(t.rankid) === id && Number(t.is_publish) !== 0)
  const entries = rowsOf(rank?.songinfo)
    .slice(0, 3)
    .flatMap((t, i) => {
      const name = clean(t.name).slice(0, 150)
      return name ? [{ rank: i + 1, name, by: clean(t.author).slice(0, 80) }] : []
    })
  if (!entries.length) throw Error('schema')
  return {
    items: [],
    songs: [],
    more: false,
    kg: { special: id === '141931' ? 'merchandise' : 'ringtones', excerpt: entries }
  }
}

export function specialChart(id: string, page: number, signal: AbortSignal) {
  switch (id) {
    case '195303':
      return topSongs(page, signal)
    case '67149':
      return albumSales(false, signal)
    case 'salesAll':
      return albumSales(true, signal)
    case '33911':
      return publicSongs(false, signal)
    case '82754':
      return publicSongs(true, signal)
    case '141931':
    case '44687':
      return excerpt(id, signal)
  }
}
