import { parseItems } from '../../search/sourceSearch'
import { metadata } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, clean, field, json, remoteTrack } from '../../media/remote'

export function decode(data: unknown): Local[] {
  const items = field(data, 'data', 'track', 'docs')
  if (field(data, 'data', 'riskLevel')) throw Error('restricted')
  return parseItems(data, items, (t) => {
    return metadata(
      remoteTrack(
        'XM',
        t.id || t.trackId,
        t.title || t.trackName,
        t.nickname || t.anchorName,
        t.albumTitle,
        t.duration
      ),
      t.coverPath || t.cover || t.albumCoverPath,
      {
        isPaid: t.isPaid,
        canDownload: t.canDownload,
        credits: [{ id: t.uid || t.anchorId, name: clean(t.nickname || t.anchorName) }],
        releaseId: t.albumId
      }
    )
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const term = encodeURIComponent(q)
  const url =
    'https://www.ximalaya.com/revision/search/main?kw=' +
    term +
    '&core=track&condition=relation&spellchecker=true&device=iPhone&fq=&paidFilter=false&rows=30&page=' +
    page
  const text = await body(url, signal)
  return decode(json(text))
}
