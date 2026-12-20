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

type Candidate = { id: string; rank: number; hash?: string }
type Detail = NonNullable<Results['kg']>

async function ranked(
  candidates: Candidate[],
  page: number,
  signal: AbortSignal,
  kg: Detail,
  alreadyPaged = false
): Promise<Results> {
  const offset = (page - 1) * 30
  const entries = alreadyPaged ? candidates : candidates.slice(offset, offset + 30)
  const ranks = new Map<string, Candidate>()
  for (const [i, entry] of entries.entries()) {
    if (entry.id && entry.rank === offset + i + 1 && !ranks.has(entry.id)) ranks.set(entry.id, entry)
  }
  const details = new Map<string, Row | null>()
  if (ranks.size)
    for (const row of await audioDetails([...ranks.keys()], signal)) {
      const id = numeric(obj(row.base).album_audio_id),
        entry = ranks.get(id)
      if (
        !entry ||
        (entry.hash !== undefined &&
          (!entry.hash || entry.hash.toLowerCase() !== fileHash(obj(row.audio_info).hash).toLowerCase()))
      )
        continue
      details.set(id, details.has(id) ? null : row)
    }
  const result = tracks(
    [...ranks.keys()].flatMap((id) => details.get(id) || []),
    (row) => recording(row)
  )
  const positions = new Set<number>()
  result.chart = {}
  for (const song of result.songs) {
    const entry = ranks.get(numeric(song.remote?.kgMixId))
    if (!entry) throw Error('schema id')
    positions.add(entry.rank)
    result.chart[song.id] = { rank: entry.rank, period: kg.issue || '' }
  }
  if (alreadyPaged) {
    result.kg = kg
    return result
  }
  if (entries.length && !positions.size) throw Error('schema id')
  const missing = entries.map((_, i) => offset + i + 1).filter((n) => !positions.has(n))
  result.kg = { ...kg, unavailable: missing.length, unavailablePositions: missing }
  return playlistPage(result, page, candidates.length, entries.length)
}

async function embedded(ai: boolean, signal: AbortSignal) {
  const page = await readPage(
    ai
      ? 'https://m.kugou.com/ssr/aik_ssr/rank?tab=3'
      : 'https://yobang.tencentmusic.com/chart/uni-chart/rankList/',
    signal
  )
  const script = load(page)('script#__NEXT_DATA__[type="application/json"]')
  if (script.length !== 1) throw Error('schema')
  return obj(field(JSON.parse(script.text()), 'props', 'pageProps'))
}

async function ydata(path: string, signal: AbortSignal) {
  const json = obj(
    JSON.parse(await readPage('https://yobang.tencentmusic.com/unichartsapi/v1/' + path, signal))
  )
  if (String(json.code) !== '0' || !json.data) throw Error('schema')
  return json.data
}

async function uniChart(page: number, signal: AbortSignal) {
  // The website requests the whole issue. Its paging.total is 0 even with 200 entries.
  let data: Row
  let excerpt = false
  try {
    data = obj(await ydata('songs/charts/dynamic?offset=0&limit=200&platform=website', signal))
    if (!asRows(data.chartsList).length) throw Error('schema')
  } catch (error) {
    signal.throwIfAborted()
    if (page !== 1) throw error
    data = await embedded(false, signal)
    excerpt = true
  }
  const list = asRows(data.chartsList).slice(0, excerpt ? 10 : 200)
  if (!list.length) throw Error('schema')
  return ranked(
    list.map((t) => ({ id: numeric(t.kgTrackId), rank: Number(t.rank) })),
    page,
    signal,
    {
      special: 'uni',
      issue: clean(data.issueTitle).slice(0, 60),
      chartSize: list.length,
      partial: excerpt
    }
  )
}

async function waveChart(requested: string, page: number, signal: AbortSignal) {
  const path = 'uniprorec/publish/'
  const list = asRows(await ydata(path + 'all/charts', signal)).slice(0, 180)
  const current = list.find((t) => (requested ? numeric(t.chartId) === requested : t.isCurrent === true))
  const id = numeric(current?.chartId)
  if (!id) throw Error('schema id')
  const data = obj(await ydata(path + 'range/list?uniProRecChartId=' + id + '&start=0&end=100', signal))
  const entries = asRows(data.content)
  if (!entries.length || entries.length > 100 || Number(data.totalCount) !== entries.length)
    throw Error('schema')
  return ranked(
    entries.map((t) => ({ id: numeric(t.kugouSongId), rank: Number(t.rank) })),
    page,
    signal,
    {
      special: 'wave',
      issue: clean(current?.title),
      chartSize: entries.length,
      chartIssue: 'wave_' + id,
      chartIssues: list.flatMap((t) =>
        numeric(t.chartId) && clean(t.title)
          ? [{ id: 'wave_' + numeric(t.chartId), name: clean(t.title).slice(0, 60) }]
          : []
      )
    }
  )
}

async function aiChart(requested: string, page: number, signal: AbortSignal) {
  const home = obj(field(await embedded(true, signal), 'state', 'homeData', 'data'))
  if (Number(home.rank_id) !== 3) throw Error('schema id')
  const periods = rowsOf(obj(home.periods)['3']).slice(0, 400)
  const current = numeric(home.period)
  const id = requested || current
  const issue = periods.find((t) => numeric(t.volid) === id)
  if (requested && !issue) throw Error('schema id')
  const sample = asRows(obj(home.rankData).list)
    .slice(0, 20)
    .map((t) => {
      const mix = numeric(t.mixsongid)
      return {
        id: mix === numeric(obj(t.kmrInfo).album_audio_id) ? mix : '',
        rank: Number(t.rank),
        hash: fileHash(obj(t.kmrInfo).hash)
      }
    })
  const kg: Detail = {
    special: 'ai',
    issue: clean(issue?.date),
    chartIssue: 'ai_' + id,
    chartIssues: periods.flatMap((t) =>
      numeric(t.volid) && clean(t.date)
        ? [{ id: 'ai_' + numeric(t.volid), name: clean(t.date).slice(0, 32) }]
        : []
    )
  }
  let list: Row[]
  try {
    if (!id) throw Error('schema id')
    const data = await kgCatalogue(
      '/aisinger/v1/proxy/kmr_rank/opus_list',
      signal,
      { srcappid: '2919' },
      {
        rank_id: Number(id),
        rank_info_rank_id: 94997,
        vol_type: 0,
        page: 0,
        pagesize: 20
      }
    )
    list = asRows(data.list)
    if (!list.length || list.length > 100 || Number(data.has_next) !== 0) throw Error('schema')
  } catch (error) {
    signal.throwIfAborted()
    if (requested || page !== 1 || !sample.length) throw error
    return ranked(sample, 1, signal, { ...kg, chartSize: sample.length, partial: true })
  }
  const candidates = list.map((t, i) => {
    const mix = numeric(t.mixsongid),
      opus = obj(t.opus_detail),
      kmr = obj(opus.kmr_audio)
    const hash = fileHash(obj(kmr.audio_info).hash)
    const valid =
      Number(opus.publish_status) === 1 &&
      mix === numeric(obj(t.song_detail).mixsongid) &&
      mix === numeric(opus.mixsongid) &&
      mix === numeric(obj(kmr.base).album_audio_id) &&
      Number(obj(kmr.base).is_publish) !== 0
    if (
      id === current &&
      sample[i] &&
      (sample[i].id !== mix || sample[i].hash.toLowerCase() !== hash.toLowerCase())
    )
      throw Error('schema id')
    return { id: valid ? mix : '', hash, rank: Number(t.rank) }
  })
  return ranked(candidates, page, signal, { ...kg, chartSize: list.length })
}

// The ringtone site's categories have their own order. Only the embedded
// original recording can become a song. Never return a ringtone media URL.
async function ringSongs(category: string, page: number, signal: AbortSignal) {
  const data = obj(
    JSON.parse(
      await readPage(
        'https://ringtone.kugou.com/v1/category/ctgdetails?srcappid=2919&ctid=' +
          category +
          '&p=' +
          page +
          '&pn=30',
        signal
      )
    )
  )
  if (data.resCode !== '000000') throw Error('schema')
  const list = asRows(obj(data.response).musicInfo)
  if (list.length > 30) throw Error('schema')
  const entries = list.map((r, i) => {
    const song = obj(r.origin_song)
    const id = numeric(song.mixsongid),
      hash = fileHash(song.hash_128) || fileHash(song.hash)
    return { id: hash && Number(song.is_publish) === 1 ? id : '', hash, rank: (page - 1) * 30 + i + 1 }
  })
  const result = await ranked(entries, page, signal, { special: 'ringSongs' }, true)
  result.more = !!data.nextPage && list.length === 30 && !!result.songs.length
  delete result.total
  return result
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

async function physicalChart(
  kind: 'week' | 'month' | 'year',
  requested: string,
  signal: AbortSignal
): Promise<Results> {
  const html = await readPage('https://yobang.tencentmusic.com/chart/physical-album/', signal)
  const next = load(html)('script#__NEXT_DATA__[type="application/json"]')
  if (next.length !== 1) throw Error('schema')
  const groups = asRows(field(JSON.parse(next.text()), 'props', 'pageProps', 'issueData'))
  const issues = asRows(groups.find((t) => t.type === kind)?.issueInitialList).slice(0, 60)
  const current = issues.find((t) => (requested ? String(t.issue) === requested : t.currentIssue === true))
  const issue = numeric(current?.issue)
  if (!/^\d{6}$/.test(issue)) throw Error('schema id')
  const code = { week: 4, month: 3, year: 2 }[kind]
  const url =
    'https://yobang.tencentmusic.com/unichartsapi/physical/album/chart/list?issue=' +
    issue +
    '&chartCode=physical_album_' +
    code +
    '&pageNo=1&pageSize=100'
  const response = obj(JSON.parse(await readPage(url, signal)))
  const data = obj(response.data)
  const rows = asRows(data.data)
  if (
    String(response.code) !== '0' ||
    !rows.length ||
    rows.length > 100 ||
    rows.length !== Number(obj(data.page).totalCount)
  )
    throw Error('schema')
  const items = rows.map((r, i) => {
    const name = clean(r.productName).slice(0, 120)
    if (!name || Number(r.rank) !== i + 1) throw Error('schema id')
    return {
      name,
      by: Array.isArray(r.singerNames) ? r.singerNames.map(clean).join(' / ').slice(0, 100) : '',
      rank: i + 1
    }
  })
  return {
    items: [],
    songs: [],
    more: false,
    kg: {
      physical: kind,
      excerpt: items,
      chartSize: items.length,
      chartIssue: 'physical_' + kind + '_' + issue,
      chartIssues: issues
        .filter((t) => /^\d{6}$/.test(numeric(t.issue)))
        .map((t) => ({
          id: 'physical_' + kind + '_' + t.issue,
          name:
            kind === 'year'
              ? String(t.year)
              : clean(t.startTime).slice(0, 10) + ' – ' + clean(t.endTime).slice(0, 10)
        }))
    }
  }
}

export function specialChart(id: string, page: number, signal: AbortSignal) {
  const physical = /^physical_(week|month|year)(?:_(\d{6}))?$/.exec(id)
  if (physical) return physicalChart(physical[1] as 'week' | 'month' | 'year', physical[2] || '', signal)
  const history = /^(wave|ai)_([1-9]\d{0,8})$/.exec(id)
  if (history)
    return history[1] === 'wave' ? waveChart(history[2], page, signal) : aiChart(history[2], page, signal)
  const ring = /^rings_(920|936|932)$/.exec(id)
  if (ring) return ringSongs(ring[1], page, signal)
  switch (id) {
    case '195303':
      return topSongs(page, signal)
    case '67149':
      return albumSales(false, signal)
    case 'salesAll':
      return albumSales(true, signal)
    case '33911':
      return uniChart(page, signal)
    case 'wave':
      return waveChart('', page, signal)
    case '82754':
      return aiChart('', page, signal)
    case '141931':
    case '44687':
      return excerpt(id, signal)
  }
}
