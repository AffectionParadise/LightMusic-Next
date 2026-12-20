import { asRows, resultCount, tiles, type Results, type Row } from '../../catalogue/catalogue'
import { clean, obj } from '../../media/remote'
import { bv, numberId, optional, read } from './common'
import { folderData } from './collections'
import { picture, coverUrl } from '../../../shared/picture'

const base = 'copyright-music-publicity/toplist/'
async function periods(type: number, signal: AbortSignal) {
  const list = obj(obj(await read(base + 'all_period?list_type=' + type, signal)).list)
  return Object.entries(list)
    .filter(([year]) => /^\d{4}$/.test(year))
    .flatMap(([, rows]) =>
      asRows(rows).flatMap((row) => {
        const id = numberId(row.ID),
          time = resultCount(row.publish_time)
        if (!id || !time || time > 9999999999) return []
        const date = new Date((time + 8 * 3600) * 1000).toISOString().slice(0, 10)
        return [{ id: type + '_' + id, time, date, type, issue: numberId(row.priod) }]
      })
    )
}
type Period = Awaited<ReturnType<typeof periods>>[number]
let cached: { until: number; list: Period[] } | undefined
const featured = new Map<string, Row>()
function label(t: Period) {
  return (t.type === 1 ? '音乐热榜' : '原创榜') + ' · ' + t.date
}
async function detail(id: string, signal: AbortSignal) {
  return obj(await read(base + 'detail?list_id=' + id, signal))
}
export async function charts(page: number, signal: AbortSignal): Promise<Results> {
  let list = cached && cached.until > Date.now() ? cached.list : undefined
  if (!list) {
    const groups = await Promise.allSettled([periods(1, signal), periods(2, signal)])
    signal.throwIfAborted()
    // The two charts publish at different intervals. Pin the newest issue of each before the archive.
    const streams = groups.map((r) =>
      (r.status === 'fulfilled' ? r.value : []).sort((a, b) => b.time - a.time)
    )
    list = [
      ...streams.flatMap((rows) => rows.slice(0, 1)),
      ...streams.flatMap((rows) => rows.slice(1)).sort((a, b) => b.time - a.time || a.type - b.type)
    ]
    if (!list.length) throw Error('schema periods')
    const covers = await Promise.all(
      streams
        .flatMap((rows) => rows.slice(0, 1))
        .map(async (t) => {
          const id = t.id.slice(2)
          const data = await optional(signal, (s) =>
            detail(id, AbortSignal.any([s, AbortSignal.timeout(1500)]))
          )
          return { id, data }
        })
    )
    featured.clear()
    for (const { id, data } of covers) if (data) featured.set(id, data)
    if (groups.every((g) => g.status === 'fulfilled')) cached = { until: Date.now() + 300000, list }
  }
  const result = tiles('BI', 'rank', list.slice((page - 1) * 30, page * 30), (t) => [
    t.id,
    label(t as Period),
    t.issue ? '第 ' + t.issue + ' 期' : t.date,
    featured.get(String(t.id).slice(2))?.cover_url
  ])
  return { ...result, total: list.length, more: page * 30 < list.length }
}
async function chartFolders(details: Row, signal: AbortSignal) {
  const owner = numberId(details.fav_mid)
  if (!owner) return []
  // The raw fid may also resolve to an unrelated user's real collection.
  const fids = new Set([numberId(details.all_fid), numberId(details.listen_fid)].filter(Boolean))
  const folders = await Promise.all(
    [...fids].map((fid) =>
      optional(signal, async (budget) => {
        const ml = fid + owner.slice(-2).padStart(2, '0')
        const info = obj((await folderData(ml, 1, budget)).info)
        if (String(obj(info.upper).mid) === owner) return info
      })
    )
  )
  return tiles('BI', 'playlist', folders.filter(Boolean), (t: Row) => [
    'ml' + t.id,
    t.title,
    obj(t.upper).name,
    t.cover,
    { trackCount: resultCount(t.media_count), creatorId: owner }
  ]).items
}
export async function chart(term: string, signal: AbortSignal): Promise<Results> {
  const id = /^(?:[12]_)?([1-9]\d{0,20})$/.exec(term)?.[1]
  if (!id) throw Error('id')
  const [data, extra] = await Promise.all([
    read(base + 'music_list?list_id=' + id, signal),
    optional(signal, async (s) => {
      const existing = cached && cached.until > Date.now() && featured.get(id)
      const details = existing || (await detail(id, s))
      return { details, folders: await chartFolders(details, s) }
    })
  ])
  const seen = new Set<string>()
  const entries = asRows(obj(data).list)
    .slice(0, 200)
    .flatMap((t, i) => {
      const musicId = clean(t.music_id),
        title = clean(t.music_title)
      if (!/^MA\d{1,30}$/.test(musicId) || !title || seen.has(musicId)) return []
      seen.add(musicId)
      const mv = bv(t.mv_bvid),
        creation = bv(t.creation_bvid)
      return [
        {
          musicId,
          title,
          singer: clean(t.singer),
          album: clean(t.album),
          rank: resultCount(t.rank) || i + 1,
          heat: resultCount(t.heat),
          mv: mv || undefined,
          creation: creation && creation !== mv ? creation : undefined
        }
      ]
    })
    .sort((a, b) => a.rank - b.rank)
  if (!entries.length) throw Error('schema chart')
  const period = cached?.list.find((t) => t.id.slice(2) === id)
  const summary =
    period && extra
      ? {
          item: {
            kind: 'rank' as const,
            source: 'BI',
            id: term,
            name: label(period),
            by: period.issue ? '第 ' + period.issue + ' 期' : period.date,
            image: picture(coverUrl('BI', extra.details.cover_url))
          },
          tracks: entries.length,
          tags: []
        }
      : undefined
  return {
    items: extra?.folders || [],
    songs: [],
    album: summary,
    more: false,
    total: entries.length,
    bili: { chart: entries }
  }
}
