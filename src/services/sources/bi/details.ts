import { asRows, resultCount, tracks, type Results, type Row } from '../../catalogue/catalogue'
import { biliVideoId } from '../../../shared/bili'
import { clean, obj, rowsOf } from '../../media/remote'
import { audioSong } from '../../media/biliAudio'
import { api, audio, bv, checked, numberId, optional, video } from './common'
import { listener } from '../../integrations/sourceAccount'
import { biliRequests } from '../../integrations/biliRead'
import { seasonCards } from './collections'
import { picture } from '../../../shared/picture'

function detailReader() {
  const { get } = biliRequests(listener('BI')?.client)
  const read = async (path: string, signal: AbortSignal) => checked(await get(api + path, signal))
  return { get, read }
}

export async function audioInfo(id: string, signal: AbortSignal, { get } = detailReader()) {
  if (!numberId(id)) throw Error('id')
  const song = obj(checked(await get(audio + 'song/info?sid=' + id, signal)))
  if (String(song.id) !== id) throw Error('schema song')
  return song
}
export async function view(id: string, signal: AbortSignal, { read } = detailReader()) {
  if (!bv(id)) throw Error('id')
  const data = obj(await read('web-interface/view?bvid=' + id, signal))
  if (data.bvid !== id) throw Error('schema bvid')
  return data
}
async function linkedVideo(t: Row, signal: AbortSignal, reader: ReturnType<typeof detailReader>) {
  const id = bv(t.bvid),
    aid = numberId(t.aid),
    cid = numberId(t.cid)
  if (!id && !aid) return []
  const v = id ? await view(id, signal, reader) : obj(await reader.read('web-interface/view?aid=' + aid, signal))
  if (!bv(v.bvid) || (aid && String(v.aid) !== aid)) return []
  if (!cid) return video(v)
  const pages = rowsOf(v.pages),
    part = pages.find((x) => String(x.cid) === cid)
  if (!part) return []
  return video(v, pages.length === 1 ? undefined : part)
}
export async function audioDetails(id: string, signal: AbortSignal): Promise<Results> {
  const reader = detailReader()
  const song = await audioInfo(id, signal, reader)
  const extra = (path: string) =>
    optional(signal, async (s) => checked(await reader.get(audio + path + '?sid=' + id, s)))
  const [members, tags, stats, linked] = await Promise.all([
    extra('member/song'),
    extra('tag/song'),
    song.statistic ? song.statistic : extra('stat/song'),
    optional(signal, (s) => linkedVideo(song, s, reader))
  ])
  const stat = obj(stats)
  const trusted = String(stat.sid) === id || (stats === song.statistic && stat.sid == null)
  const credits = rowsOf(members)
    .slice(0, 24)
    .map((group) => ({
      role: resultCount(group.type) ?? 0,
      names: rowsOf(group.list)
        .slice(0, 24)
        .map((t) => clean(t.name))
        .filter(Boolean)
    }))
    .filter((group) => group.names.length)
  const enriched = { ...song, statistic: trusted ? stat : undefined }
  return {
    items: [],
    songs: [...audioSong(enriched), ...(linked || [])],
    more: false,
    bili: {
      description: clean(song.intro),
      credits,
      tags: Array.isArray(tags)
        ? tags
            .slice(0, 24)
            .map((t) => clean(typeof t === 'string' ? t : obj(t).info))
            .filter(Boolean)
        : [],
      plays: trusted ? resultCount(stat.play) : undefined,
      saves: trusted ? resultCount(stat.collect) : undefined,
      replies: trusted ? resultCount(stat.comment) : undefined
    }
  }
}

export async function parts(id: string, page: number, signal: AbortSignal): Promise<Results> {
  if (!bv(id)) throw Error('id')
  // Older public pagelist responses lack author and cover. Require matching identity on enrichment.
  const { read } = detailReader()
  const dataView = obj(await read('web-interface/view?bvid=' + id, signal))
  if (dataView.bvid != null && dataView.bvid !== id) throw Error('schema bvid')
  const info = dataView.bvid === id ? dataView : undefined
  const rows = (
    info && rowsOf(info.pages).length
      ? rowsOf(info.pages)
      : asRows(await read('player/pagelist?bvid=' + id, signal))
  ).filter((t) => numberId(t.cid) && /^[1-9]\d{0,4}$/.test(String(t.page)))
  const start = (page - 1) * 30
  const data = tracks(rows.slice(start, start + 30), (t) => video(info || { bvid: id }, t))
  return { ...data, total: rows.length, more: start + 30 < rows.length }
}

async function preview(id: string, cid: string, signal: AbortSignal, read: ReturnType<typeof detailReader>['read']) {
  const data = obj(await read('player/videoshot?bvid=' + id + '&cid=' + cid + '&index=1', signal))
  const columns = Number(data.img_x_len),
    rows = Number(data.img_y_len)
  const ratio = Number(data.img_x_size) / Number(data.img_y_size)
  if (
    ![columns, rows].every((n) => Number.isInteger(n) && n > 0 && n <= 50) ||
    !(ratio >= 0.2 && ratio <= 6) ||
    !Array.isArray(data.image) ||
    !Array.isArray(data.index)
  )
    return
  const images = data.image.slice(0, 12).map((raw: unknown) => {
    const url =
      typeof raw === 'string' && raw.length <= 1024 ? URL.parse(raw.replace(/^\/\//, 'https://')) : null
    if (
      !url ||
      url.protocol !== 'https:' ||
      !/^i\d+\.hdslb\.com$/.test(url.hostname) ||
      url.port ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw Error('schema image')
    return url.href
  })
  const times = data.index.slice(1, 1 + Math.min(1200, images.length * rows * columns)).map(Number)
  if (
    times.length < 2 ||
    times.some((t, i) => !Number.isFinite(t) || t < 0 || t > 86400 || (i > 0 && t < times[i - 1]))
  )
    return
  return { images, times, rows, columns, ratio }
}
export async function videoDetails(key: string, signal: AbortSignal): Promise<Results> {
  const input = biliVideoId(key)
  if (!input) throw Error('id')
  const requested = input.bvid
  const aid = requested.startsWith('av') ? requested.slice(2) : ''
  const { read } = detailReader()
  const detail = obj(
    await read('web-interface/view/detail?' + (aid ? 'aid=' + aid : 'bvid=' + requested), signal)
  )
  const v = obj(detail.View),
    id = bv(v.bvid)
  if (!id || (aid ? String(v.aid) !== aid : id !== requested)) throw Error('schema bvid')
  const page = input.page
  const selected = page
    ? rowsOf(v.pages).find((p) => (!input.cid || String(p.cid) === input.cid) && Number(p.page) === page)
    : undefined
  if (page && !selected) throw Error('schema cid')
  const cid = numberId(selected?.cid || v.cid)
  const [player, desc, tags, snapshots] = await Promise.all([
    cid ? optional(signal, (s) => read('player/v2?bvid=' + id + '&cid=' + cid, s)) : undefined,
    clean(v.desc) ||
      rowsOf(v.desc_v2)
        .map((t) => clean(t.raw_text))
        .filter(Boolean)
        .join(' ') ||
      optional(signal, (s) => read('web-interface/archive/desc?bvid=' + id, s)),
    rowsOf(detail.Tags).length
      ? detail.Tags
      : optional(signal, (s) => read('web-interface/view/detail/tag?bvid=' + id, s)),
    cid && !Number(v.is_upower_exclusive) && !Number(obj(v.rights).pay)
      ? optional(signal, (s) => preview(id, cid, s, read))
      : undefined
  ])
  const p = obj(player)
  const matching = cid && String(p.cid) === cid && (!p.aid || String(p.aid) === String(v.aid))
  const stat = obj(v.stat),
    season = obj(v.ugc_season)
  const items = seasonCards([
    { ...season, season_id: season.id, mid: season.mid || obj(v.owner).mid }
  ]).items
  const staff = rowsOf(v.staff)
    .slice(0, 20)
    .map((t) => clean(t.name))
    .filter(Boolean)
  const duration = Number(selected?.duration || v.duration)
  const episodes = rowsOf(season.sections)
    .flatMap((t) => rowsOf(t.episodes))
    .slice(0, 100)
    .map((t) => {
      const arc = obj(t.arc)
      return {
        id: bv(t.bvid),
        title: clean(t.title),
        cover: [t.cover, t.pic, arc.pic, arc.cover].map(picture).find(Boolean)
      }
    })
    .filter((t, i, a) => t.id && t.title && a.findIndex((x) => x.id === t.id) === i)
  return {
    items,
    songs: video(v, selected),
    more: false,
    bili: {
      episodes,
      preview: snapshots,
      description: clean(desc),
      tags: rowsOf(tags)
        .slice(0, 24)
        .map((t) => clean(t.tag_name))
        .filter(Boolean),
      credits: staff.length ? [{ role: 0, names: staff }] : [],
      plays: resultCount(stat.view),
      saves: resultCount(stat.favorite),
      likes: resultCount(stat.like),
      replies: resultCount(stat.reply),
      bgm: matching ? clean(obj(p.bgm_info).music_title) : undefined,
      subtitles:
        matching && !p.need_login_subtitle
          ? rowsOf(obj(p.subtitle).subtitles)
              .slice(0, 16)
              .map((t) => clean(t.lan_doc))
              .filter(Boolean)
          : [],
      chapters: matching
        ? rowsOf(p.view_points)
            .slice(0, 100)
            .map((t) => ({ title: clean(t.content || t.title), seconds: Number(t.from) }))
            .filter((t) => t.title && Number.isFinite(t.seconds) && t.seconds >= 0 && t.seconds < duration)
        : []
    }
  }
}
