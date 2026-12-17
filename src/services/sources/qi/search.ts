import { parseItems } from '../../search/sourceSearch'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { qiDirectory } from '../../catalogue/qiDirectory'
import { metadata } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { field, obj, remoteTrack, credits } from '../../media/remote'

export function decode(data: unknown): Local[] {
  const items = field(data, 'data', 'typeTrack')
  if (Number(obj(data).errno) === 22001) throw Error('restricted')
  return parseItems(data, items, (t) => {
    return metadata(remoteTrack('QI', t.TSID, t.title, t.artist, t.albumTitle, t.duration), t.pic, {
      qualityType: catalogueQuality('QI', t),
      credits: credits(t.artist, 'artistCode'),
      releaseId: t.albumAssetCode,
      isVip: t.isVip,
      canDownload: t.canDownload
    })
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return decode(
    await qiDirectory('search', { type: '1', pageSize: '30', pageNo: String(page), word: q }, signal)
  )
}
