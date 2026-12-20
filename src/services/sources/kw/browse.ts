import { recommendationParam } from '../../../shared/recommendations'
import { body, clean, obj, remoteTrack } from '../../media/remote'
import { asRows, tiles, tracks, metadata, type Context, type Results } from '../../catalogue/catalogue'
import { artistCards, current, kwId, pc, playlistCards, recover, web } from '../../catalogue/kuwo'
import { chartMenu, chartPage } from './charts'
import { collectionPage } from './collections'
import { artistPage } from './artist'
import { radio, recommendations } from './directory'

function videos(data: unknown) {
  return tracks(asRows(data).filter(current), (t) =>
    metadata(remoteTrack('KW', kwId(t.id), t.name, t.artist, 'MV', t.duration, true), t.pic, {
      credits: [{ id: t.artistid, name: t.artist }]
    })
  )
}

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'singers') {
    // Only read scalar literals in the public SSR list. Never execute remote scripts.
    const html = await body('https://www.kuwo.cn/singers', signal)
    const block = html.match(/artistList:\[([^\]]{1,180000})\]/)?.[1]
    if (!block) throw Error('schema')
    const singers = Array.from(block.matchAll(/\{([^{}]{1,4000})\}/g), ([, r]) => ({
      id: r.match(/(?:^|,)id:(\d+)/)?.[1],
      name: r.match(/(?:^|,)name:"([^"]+)"/)?.[1],
      artistFans: r.match(/(?:^|,)artistFans:(\d+)/)?.[1],
      musicNum: r.match(/(?:^|,)musicNum:(\d+)/)?.[1],
      pic: r.match(/(?:^|,)pic120:"([^"]+)"/)?.[1]?.replace(/\\u002f|\\\//gi, '/')
    }))
    return artistCards({ artistList: singers })
  }

  if (kind === 'hotRadio') return radio(page, signal)
  if (kind === 'rank') return chartMenu(signal)
  if (kind === 'hot' || kind === 'recommended') return recommendations(kind === 'hot', page, signal)
  if (kind === 'rankId' || kind === 'rising' || kind === 'new')
    return chartPage(kind === 'new' ? '17' : kind === 'rising' ? '93' : term, page, signal)
  if (kind === 'albumId' || kind === 'playlistId')
    return collectionPage(term, kind === 'albumId', page, signal)
  if (kind === 'artistId') return artistPage(term, page, signal)
  const query = { key: term, pn: page, rn: 30 }
  if (kind === 'playlist') {
    const q = new URLSearchParams({
      all: term,
      pn: String(page - 1),
      rn: '30',
      rformat: 'json',
      encoding: 'utf8',
      ver: 'mbox',
      vipver: 'MUSIC_8.7.7.0_BCS37',
      plat: 'pc',
      devid: '28156413',
      ft: 'playlist',
      pay: '0',
      needliveshow: '0'
    })

    return recover(
      signal,
      async () => {
        const data = await pc('https://search.kuwo.cn/r.s?' + q, signal)
        return tiles('KW', 'playlist', data.abslist, (t) => [
          t.playlistid || t.DC_TARGETID,
          t.name,
          t.nickname,
          t.pic
        ])
      },
      async () => {
        const d = obj(await web('search/searchPlayListBykeyWord', query, signal))
        return { ...playlistCards(d.list), more: d.total == null ? undefined : page * 30 < Number(d.total) }
      }
    )
  }
  if (kind !== 'artist' && kind !== 'album' && kind !== 'mv' && kind !== 'mvTop') throw Error('source')
  const d = obj(
    kind === 'mvTop'
      ? await web('music/mvList', { pid: recommendationParam('KW', kind, term), pn: page, rn: 30 }, signal)
      : await web(
          'search/search' + { artist: 'Artist', album: 'Album', mv: 'Mv' }[kind] + 'BykeyWord',
          query,
          signal
        )
  )
  const result =
    kind === 'artist'
      ? artistCards(d)
      : kind === 'album'
        ? tiles('KW', 'album', d.albumList, (t) => [
            kwId(t.albumid),
            t.album || t.name,
            [clean(t.artist), clean(t.releaseDate).match(/^\d{4}/)?.[0], clean(t.lang)]
              .filter(Boolean)
              .join(' · '),
            t.pic
          ])
        : videos(d.mvlist)
  return { ...result, more: d.total == null ? undefined : page * 30 < Number(d.total) }
}
