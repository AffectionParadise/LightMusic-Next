import { asRows, kwArtists, tiles, type Row } from '../../catalogue/catalogue'
import { classified, kwId, musicInfo, optional, playlistCards, web } from '../../catalogue/kuwo'
import { obj, clean } from '../../media/remote'
import { albumCover } from './charts'

export function bannerCards(raw: unknown) {
  return asRows(raw)
    .slice(0, 12)
    .flatMap((row) => {
      // 禁止跳转运营方提供的网址，包括安装器地址。
      if (typeof row.url !== 'string') return []
      const match = /^https?:\/\/www\.kuwo\.cn\/(playlist|album)_detail\/([1-9]\d{0,22})\/?$/.exec(row.url)
      if (!match) return []
      return tiles('KW', match[1] === 'album' ? 'album' : 'playlist', [row], (t) => [
        match[2],
        t.newPicText,
        '',
        t.newPic || t.pic
      ]).items
    })
}

export async function recommendations(hot: boolean, page: number, signal: AbortSignal) {
  const base = classified(
    'getRcmPlayList',
    { pn: String(page), rn: '30', order: hot ? 'hot' : 'new' },
    signal
  )
  if (hot || page !== 1) return base
  const [result, featured, banners] = await Promise.all([
    base,
    optional(
      signal,
      async (budget) =>
        playlistCards(obj(await web('rcm/index/playlist', { id: 'rec', pn: 1, rn: 10 }, budget)).list).items
    ),
    optional(signal, async (budget) => bannerCards(await web('banner/index/bannerList', {}, budget)))
  ])
  const seen = new Set<string>()
  // 两路编辑流长度可变且可能重复，仅按常规流确定游标，普通卡片优先于广告。
  result.items = [...(featured || []), ...result.items, ...(banners || [])].filter((item) => {
    const key = item.kind + ':' + item.id
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return result
}

export async function radio(page: number, signal: AbortSignal) {
  if (page > 1) return { items: [], songs: [], more: false }
  const rows = asRows(obj(await web('radio/index/radioList', {}, signal)).albumList).slice(0, 12)
  const albums: Row[] = []
  // 电台 rid 指向示例节目，通过匹配节目定位合集，保持电台原序，避免网络完成顺序干扰。
  const budget = AbortSignal.any([signal, AbortSignal.timeout(3500)])
  let next = 0
  async function worker() {
    while (next < rows.length && !budget.aborted) {
      const index = next++
      const row = rows[index]
      const id = kwId(row.rid)
      if (!id) continue
      const track = await musicInfo(id, budget).catch(() => undefined)
      if (
        track &&
        kwId(track.albumid) &&
        clean(track.album) === clean(row.album) &&
        clean(track.artist) === clean(row.artist)
      )
        albums[index] = {
          ...row,
          albumid: track.albumid,
          pic: albumCover(row.pic, track.albumpic, track.pic)
        }
    }
  }
  await Promise.all(Array.from({ length: Math.min(rows.length, 4) }, worker))
  signal.throwIfAborted()
  if (rows.length && !albums.length) throw Error('schema')
  return {
    ...tiles('KW', 'album', albums.filter(Boolean), (t) => [t.albumid, t.album, kwArtists(t).artist, t.pic]),
    more: false
  }
}
