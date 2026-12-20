import { resultCount, tiles, type Results, type Row } from './catalogue'
import { releaseDate } from './collectionInfo'
import { clean } from '../media/remote'

export function qiPage(result: Results, data: Row, page: number): Results {
  const total = resultCount(data.total) ?? resultCount(data.trackCount)
  if (total !== undefined) return { ...result, total, more: page * 30 < total }
  if (data.haveMore == null) return result
  return { ...result, more: Number(data.haveMore) === 1 }
}

export function qiCards(kind: 'artist' | 'album' | 'playlist', rows: unknown): Results {
  return tiles('QI', kind, rows, (t) => {
    const trackCount = resultCount(t.trackCount ?? t.trackTotal)
    if (kind === 'artist')
      return [
        t.artistCode,
        t.name,
        t.region || t.country,
        t.pic,
        {
          trackCount,
          albumCount: resultCount(t.albumTotal),
          mvCount: resultCount(t.videoTotal)
        }
      ]
    if (kind === 'album')
      return [
        t.albumAssetCode,
        t.title,
        t.artist || releaseDate(t.releaseDate),
        t.pic,
        {
          trackCount,
          published: releaseDate(t.releaseDate)
        }
      ]
    return [
      t.id,
      t.title,
      t.desc || t.theme,
      t.pic,
      { trackCount, description: clean(t.theme) || undefined }
    ]
  })
}
