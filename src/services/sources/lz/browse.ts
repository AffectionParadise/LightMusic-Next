import { withAlbum } from '../../catalogue/collectionInfo'
import { asRows, get, tiles, tracks, metadata, type Context, type Results } from '../../catalogue/catalogue'
import { remoteTrack, obj, clean } from '../../media/remote'

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  const api = 'https://www.lizhinb.com/api/v1/'
  if (kind === 'mvTop')
    return tracks((await get(api + 'videos?page=' + page + '&limit=24', signal)).items, (t) =>
      metadata(remoteTrack('LZ', t.slug || t.id, t.title, '李志', 'MV', 0, true), t.image)
    )
  if (kind === 'newAlbum' || kind === 'album') {
    const data = asRows((await get(api + 'music/albums?per_page=30&page=' + page, signal)).items)
    return tiles(
      'LZ',
      'album',
      data.filter((t) => kind === 'newAlbum' || clean(t.title).toLowerCase().includes(term.toLowerCase())),
      (t) => [t.slug || t.id, t.title, t.artist || '李志', t.image]
    )
  }
  const data = await get(api + 'music/albums/' + term, signal)
  const album = obj(data.album),
    list = asRows(data.tracks)
  const result = tracks(list.slice((page - 1) * 30, page * 30), (t) =>
    metadata(
      remoteTrack(
        'LZ',
        t.id || t.track_id,
        t.title,
        t.artist || '李志',
        t.album || obj(data.album).title,
        t.seconds || t.duration
      ),
      t.image,
      { slug: t.slug }
    )
  )
  return withAlbum({ ...result, total: list.length, more: page * 30 < list.length }, 'LZ', term, {
    id: album.slug === term || String(album.id) === term ? term : album.slug,
    name: album.title,
    by: album.artist || '李志',
    published: album.year,
    tracks: album.trackCount,
    image: album.image,
    text: album.description,
    tags: album.categories
  })
}
