import { ncRead } from '../../integrations/neteaseRead'
import { ncWeapi } from '../../integrations/neteaseApi'
import { listener } from '../../integrations/sourceAccount'
import { ncMvInfo } from '../../media/mvDetails'
import { supplement } from '../../catalogue/songFields'
import { clean, credits, obj, remoteTrack } from '../../media/remote'
import {
  asRows,
  get,
  metadata,
  resultCount,
  tiles,
  tracks,
  type Results,
  type Row
} from '../../catalogue/catalogue'
import { releaseDate } from '../../catalogue/collectionInfo'
import { recommendedRadios } from '../../catalogue/neteaseCounts'
import { feedRows, localPage, pageRows } from '../../catalogue/tagResults'
import { episode } from './program'
import { decode } from './search'

const valid = (id: unknown) => /^[1-9]\d{0,19}$/.test(String(id))
const unique = (rows: Row[], key = 'id') => {
  const seen = new Set<string>()
  return rows.filter((t) => {
    const id = String(t[key])
    if (!valid(id) || seen.has(id)) return false
    seen.add(id)
    return true
  })
}

function radios(rows: Row[], paid = false) {
  return tiles('NC', 'radio', rows, (t) => {
    const by = clean(obj(t.dj).nickname || t.creatorName || t.rcmdText)
    return [
      t.id,
      t.name,
      paid ? ['付费', by].filter(Boolean).join(' · ') : by,
      t.picUrl,
      { trackCount: resultCount(t.programCount), description: clean(t.rcmdText || t.rcmdtext) || undefined }
    ]
  })
}

export async function ncFeed(code: string, page: number, signal: AbortSignal): Promise<Results> {
  const slice = 'offset=' + (page - 1) * 30 + '&limit=30'
  if (page > 1 && ['ncSongs', 'ncAlbums', 'ncPrograms', 'ncMv', 'ncRadio'].includes(code))
    return { items: [], songs: [], more: false }
  const read = (path: string) => ncRead(path, signal)
  const viewer = listener('NC')
  const personal = async (
    path: Parameters<typeof ncWeapi>[0],
    params: Parameters<typeof ncWeapi>[1] = {}
  ) => {
    if (!viewer) return undefined
    const data = await ncWeapi(path, params, AbortSignal.any([signal, viewer.client.signal]), viewer.client)
    if (viewer !== listener('NC')) throw Error('changed')
    return data
  }
  if (code === 'ncSongs') {
    const data = viewer
      ? await personal('v3/discovery/recommend/songs')
      : await read('personalized/newsong?type=recommend&limit=30&areaId=0')
    const songs = unique(
      viewer
        ? asRows(obj(data!.data).dailySongs)
        : asRows(data!.result).map((t) => obj(t.song))
    )
    return { items: [], songs: decode({ result: { songs } }), more: false }
  }
  if (code === 'ncAlbums' || code === 'ncDigital') {
    const digital = code === 'ncDigital'
    const rows = digital
      ? await feedRows(code, page, signal, async () => {
          const data = await read('vipmall/albumproduct/list?area=ALL&limit=200&offset=0&total=true&type=')
          return unique(asRows(data.products), 'albumId')
        })
      : unique(asRows((await read('discovery/newAlbum')).albums))
    const result = tiles('NC', 'album', pageRows(rows, page), (t) => [
      digital ? t.albumId : t.id,
      digital ? t.albumName : t.name,
      digital ? t.artistName : t.artists,
      digital ? t.coverUrl : t.picUrl,
      { published: releaseDate(t.pubTime ?? t.publishTime), trackCount: resultCount(t.size) }
    ])
    return localPage(result, rows.length, page)
  }
  if (code === 'ncPrograms' || code === 'ncHours' || code === 'ncChart') {
    const hours = code === 'ncHours'
    const list = await feedRows(code, page, signal, async () => {
      const data = !hours && code !== 'ncChart'
        ? (viewer
            ? await personal('personalized/djprogram')
            : await read('personalized/djprogram'))
        : await read(hours ? 'djprogram/toplist/hours?limit=100' : 'program/toplist/v1?offset=0&limit=200')
      const rows = asRows(
        hours ? obj(data!.data).list : code === 'ncChart' ? data!.toplist : data!.result
      )
      return unique(rows.map((t) => obj(t.program)))
    })
    return localPage(
      tracks(pageRows(list, page), (t) => episode(t)),
      list.length,
      page
    )
  }
  if (code === 'ncMv' || code === 'ncExclusive') {
    const exclusive = code === 'ncExclusive'
    const data = exclusive
      ? await get('https://interface.music.163.com/api/mv/exclusive/rcmd?' + slice, signal)
      : viewer
        ? await personal('personalized/mv')
        : await read('personalized/mv')
    if (data!.code !== 200) throw Error('schema ' + Number(data!.code))
    const list = unique(asRows(exclusive ? data!.data : data!.result))
    const result = tracks(list, (t) =>
      metadata(
        remoteTrack('NC', t.id, t.name, t.artists || t.artistName, 'MV', Number(t.duration) / 1000, true),
        t.picUrl || t.cover || t.imgurl,
        { credits: credits(t.artists), videoType: 0 }
      )
    )
    // This list can supply zero durations. The detail reader verifies the same MV ID.
    if (exclusive)
      await supplement(
        result.songs.filter((t) => !t.duration),
        signal,
        async (song, task) => {
          const detail = await ncMvInfo(String(song.remote!.id), task)
          const seconds = Number(detail.duration) / 1000
          if (Number.isFinite(seconds) && seconds > 0 && !task.aborted)
            song.duration = song.remote!.duration = seconds
        }
      )
    return { ...result, more: exclusive && list.length > 0 && data!.more === true }
  }
  if (code === 'ncHot' || code === 'ncRadio') {
    const hot = code === 'ncHot'
    const data = viewer && !hot
      ? await personal('djradio/personalize/rcmd', { limit: 30 })
      : await read(hot ? 'djradio/hot/v1?' + slice : 'djradio/recommend/v1')
    const rows = viewer && !hot
      ? await recommendedRadios(data!.data ?? data!.djRadios, AbortSignal.any([signal, viewer.client.signal]))
      : asRows(data!.djRadios)
    if (viewer && !hot && viewer !== listener('NC')) throw Error('changed')
    const result = radios(unique(rows))
    return { ...result, more: hot && result.items.length > 0 && data!.hasMore === true }
  }
  if (code === 'ncCategories') {
    const list = await feedRows(code, page, signal, async () => {
      const data = await read('djradio/home/category/recommend')
      return unique(asRows(data.data).flatMap((group) =>
        asRows(group.radios).filter((t) => clean(t.name)).map((t) => ({
          ...t, creatorName: clean(group.categoryName)
        }))
      ))
    })
    return localPage(radios(pageRows(list, page)), list.length, page)
  }
  if (code === 'ncPaid') {
    const list = await feedRows(code, page, signal, async () =>
      unique(asRows(obj((await read('djradio/toplist/pay?limit=100')).data).list))
    )
    return localPage(radios(pageRows(list, page), true), list.length, page)
  }
  if (code === 'ncGifts') {
    const data = obj((await read('djradio/home/paygift/list?' + slice)).data)
    const list = unique(asRows(data.list))
    return { ...radios(list, true), more: list.length > 0 && data.hasMore === true }
  }
  throw Error('schema unknown feed')
}
