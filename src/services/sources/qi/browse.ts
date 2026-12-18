import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { withAlbum } from '../../catalogue/collectionInfo'
import { qiDirectory } from '../../catalogue/qiDirectory'
import { recommendationParam } from '../../../shared/recommendations'
import { asRows, tiles, tracks, metadata, type Context, type Results } from '../../catalogue/catalogue'
import { clean, obj, remoteTrack, rowsOf } from '../../providers'
import { credits } from '../../media/remote'

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  const [letter = '', region = '', gender = ''] = recommendationParam('QI', kind, term).split(' ')
  const routes: Record<string, [string, Record<string, string>]> = {
    rank: ['bd/category', {}],
    rankId: ['bd/list', { bdid: term }],
    albumId: ['album/info', { albumAssetCode: term }],
    artistId: ['artist/song', { artistCode: term }],
    playlistId: ['tracklist/info', { id: term }],
    album: ['search', { type: '3', word: term }],
    artist: ['search', { type: '2', word: term }],
    new: ['index', { type: 'song' }],
    singers: ['artist/list', { artistFristLetter: letter, artistGender: gender, artistRegion: region }],
    newAlbum: ['album/list', {}],
    recommended: ['index', { type: 'song' }],
    hot: ['tracklist/list', {}],
    mvTop: ['video/list', {}]
  }
  if (!Object.hasOwn(routes, kind)) throw Error('unsupported')
  const [path, params] = routes[kind]
  if (path === 'index') params.pageSize = '12'
  else if (kind !== 'rank' && kind !== 'albumId')
    Object.assign(params, { pageNo: String(page), pageSize: '30' })
  const r = await qiDirectory(path, params, signal)
  const data = obj(r.data)
  const paged = (result: Results): Results => {
    if (path === 'index' || kind === 'rank') return { ...result, more: false }
    const n = Number(data.total ?? data.trackCount)
    if (Number.isSafeInteger(n) && n >= 0) return { ...result, total: n, more: n > page * 30 }
    return data.haveMore == null ? result : { ...result, more: !!Number(data.haveMore) }
  }
  if (kind === 'rank') return tiles('QI', 'rank', r.data, (t) => [t.bdid, t.title, t.desc, t.pic])
  if (kind === 'album' || kind === 'newAlbum')
    return paged(
      tiles('QI', 'album', data.typeAlbum || data.result, (t) => [
        t.albumAssetCode,
        t.title,
        t.artist,
        t.pic
      ])
    )
  if (kind === 'artist' || kind === 'singers')
    return paged(
      tiles('QI', 'artist', data.typeArtist || data.result, (t) => [t.artistCode, t.name, t.country, t.pic])
    )
  if (kind === 'recommended' || kind === 'hot')
    return paged(
      tiles(
        'QI',
        'playlist',
        kind === 'hot'
          ? data.result
          : asRows(r.data)
              .filter((t) => /歌单/.test(clean(t.title || t.module_name)))
              .flatMap((t) => rowsOf(t.result)),
        (t) => [t.id, t.title, t.desc, t.pic]
      )
    )
  const mv = kind === 'mvTop'
  const items =
    kind === 'new'
      ? asRows(r.data)
          .flatMap((t) => rowsOf(t.result))
          .filter((t) => t.TSID)
      : data.result || data.trackList
  // The album endpoint always returns its entire ordered track list.
  const list = asRows(items)
  const album = kind === 'albumId'
  if (album && data.albumAssetCode != null && String(data.albumAssetCode) !== term) throw Error('schema id')
  const found = tracks(album ? list.slice((page - 1) * 30, page * 30) : list, (t) =>
    metadata(
      remoteTrack(
        'QI',
        mv ? t.assetCode || t.assetId : album ? t.assetId || t.TSID : t.TSID,
        t.title,
        t.artist || (album ? data.artist : undefined),
        mv ? 'MV' : t.albumTitle || (album ? data.title : undefined),
        mv ? Number(t.duration) / 1000 : t.duration,
        mv
      ),
      t.pic || t.albumPic || (album ? data.pic : undefined),
      {
        qualityType: mv ? undefined : catalogueQuality('QI', t),
        credits: credits(t.artist || (album ? data.artist : undefined), 'artistCode'),
        releaseId: album ? term : t.albumAssetCode,
        ...(mv ? { isVip: t.isVip, canDownload: t.canDownload } : {})
      }
    )
  )
  if (!album) return paged(found)
  const artists = rowsOf(data.artist)
  return withAlbum({ ...found, total: list.length, more: page * 30 < list.length }, 'QI', term, {
    id: data.albumAssetCode,
    name: data.title,
    by: data.artist,
    owner: artists.length === 1 ? artists[0].artistCode : undefined,
    image: data.pic,
    text: data.introduce,
    published: data.releaseDate,
    language: data.lang,
    tags: data.genre
  })
}
