import { str, searchRows, make, request } from '../../search/sourceSearch'
import { providerPlays } from '../../../shared/playCount'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { type Local } from '../../../shared/model'
import { obj, credits } from '../../media/remote'
import { mvBinding } from '../../media/mvBinding'
import { z } from 'zod'

const kg = z
  .object({
    ID: str,
    SongName: z.string(),
    SingerName: z.string(),
    Singers: z.unknown().optional(),
    SingerId: z.unknown().optional(),
    AlbumID: str.nullish(),
    AlbumName: z.string().nullish(),
    Privilege: z.unknown().optional(),
    FileHash: z.string(),
    HQFileHash: z.string().nullish(),
    SQFileHash: z.string().nullish(),
    ResFileHash: z.string().nullish(),
    Image: z.string().nullish(),
    Duration: z.number().nullish()
  })
  .catchall(z.unknown())
// A malformed neighbouring hit must not remove an otherwise valid provider.
function kugouCredits(t: z.infer<typeof kg>) {
  const singers = credits(t.Singers)
  if (singers.length) return singers
  const ids = Array.isArray(t.SingerId) ? t.SingerId : [t.SingerId]
  // A slash may be part of a single artist's name, e.g. AC/DC.
  const names = t.SingerName.split(ids.length > 1 ? /[、/]/ : /\s+\/\s+|、/)
  return names.map((name, i) => ({ name: name.trim(), id: String(ids[i] || '') }))
}
export function decode(raw: unknown): Local[] {
  return z
    .object({ data: z.object({ lists: searchRows(kg) }) })
    .parse(raw)
    .data.lists.map((t) => {
      const singers = kugouCredits(t)
      return make('KG', {
        id: t.ID,
        playCount: providerPlays(t),
        mvId: mvBinding('KG', t),
        privilege: Number(t.Privilege) || 0,
        canDownload: t.canDownload ?? t.can_download,
        publicHash:
          t.Privilege === 0 && t.PayType === 0 && !Number(t.AlbumPrivilege) ? t.FileHash : undefined,
        qualityType: catalogueQuality('KG', t),
        hash: t.FileHash,
        hqHash: t.HQFileHash || '',
        sqHash: t.SQFileHash || '',
        hrHash: t.ResFileHash || '',
        albumThumbUrl: t.Image || '',
        name: t.SongName,
        artist:
          singers.length > 1 && t.SingerName.includes('/')
            ? singers.map((c) => c.name).join(' / ')
            : t.SingerName,
        credits: singers,
        releaseId: t.AlbumID || undefined,
        duration: t.Duration || 0,
        albumName: t.AlbumName || ''
      })
    })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const s = encodeURIComponent(q)
  const url =
    'https://songsearch.kugou.com/song_search_v2?keyword=' +
    s +
    '&page=' +
    page +
    '&pagesize=30&userid=0&clientver=&platform=WebFilter&filter=2&iscorrection=1&privilege_filter=0'
  const data = await request(url, signal)
  const code = Number(obj(data).code)
  if ([401, 403, 405, 429].includes(code)) throw Error(code === 429 ? 'HTTP 429' : 'restricted')
  return decode(data)
}
