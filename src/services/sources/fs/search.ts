import { parseItems } from '../../search/sourceSearch'
import { fiveSingSearch } from '../../integrations/fiveSingApi'
import { metadata } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { clean, field, remoteTrack } from '../../media/remote'

export function decode(data: unknown): Local[] {
  const items = field(data, 'list') ?? field(data, 'data', 'list')

  return parseItems(data, items, (t) => {
    return t.songId
      ? metadata(
          remoteTrack(
            'FS',
            clean(t.typeEname || t.songType || t.type) + '_' + t.songId,
            t.songName,
            t.singer
          ),
          undefined,
          {
            credits: [{ id: t.singerId, name: clean(t.singer) }],
            canDownload: t.canDownload ?? t.can_download,
            allowDownload: t.allowDownload,
            downloadPage: t.status === 1 && !!t.downloadurl
          }
        )
      : []
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  try {
    return decode(await fiveSingSearch(q, 'music', page, signal))
  } catch (error) {
    signal.throwIfAborted()
    const { fiveSingMatches } = await import('../../integrations/fiveSing')
    return (await fiveSingMatches('song', q, page, signal, error)).songs
  }
}
