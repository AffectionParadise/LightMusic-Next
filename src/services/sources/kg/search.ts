import { str, searchRows, make, request } from '../../search/sourceSearch'
import { providerPlays } from '../../../shared/playCount'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { type Local } from '../../../shared/model'
import { obj, credits, rowsOf, clean } from '../../media/remote'
import { artistNames, displayText } from '../../../shared/displayText'
import { mvBinding } from '../../media/mvBinding'
import { z } from 'zod'
import { kgCatalogue } from '../../catalogue/kgCatalogue'
import { numeric, temporary } from './records'

const kg = z
  .object({
    ID: str,
    SongName: z.string(),
    SingerName: z.string(),
    Singers: z.unknown().optional(),
    SingerId: z.unknown().optional(),
    AlbumID: str.nullish(),
    AlbumName: z.string().nullish(),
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
  const names = artistNames(t.SingerName)
  const parts = names.length === 1 && ids.length > 1 ? displayText(t.SingerName).split('/') : names
  return parts.map((name, i) => ({ name: name.trim(), id: String(ids[i] || '') }))
}
export function decode(raw: unknown): Local[] {
  return z
    .object({ data: z.object({ lists: searchRows(kg) }) })
    .parse(raw)
    .data.lists.map((t) => {
      const singers = kugouCredits(t)
      const track = make(
        'KG',
        {
          id: t.ID,
          playCount: providerPlays(t),
          mvId: mvBinding('KG', t),
          qualityType: catalogueQuality('KG', t),
          hash: t.FileHash,
          hqHash: t.HQFileHash || '',
          sqHash: t.SQFileHash || '',
          hrHash: t.ResFileHash || '',
          albumThumbUrl: t.Image || '',
          name: t.SongName,
          artist: singers.map(c => c.name).join(' / ') || t.SingerName,
          credits: singers,
          releaseId: t.AlbumID || undefined,
          duration: t.Duration || 0,
          albumName: t.AlbumName || ''
        },
        t
      )
      const mix = numeric(t.MixSongID ?? t.ID)
      if (mix && mix === t.ID) track.remote!.kgMixId = mix
      return track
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
  try {
    const data = obj(await request(url, signal))
    const code = Number(data.code)
    if ([401, 403, 405, 429].includes(code)) throw Error(code === 429 ? 'HTTP 429' : 'restricted')
    const tracks = decode(data)
    if (
      tracks.length ||
      page !== 1 ||
      (data.status != null && Number(data.status) !== 1) ||
      Number(data.errcode) ||
      (data.code != null && ![0, 200].includes(code))
    )
      return tracks
  } catch (error) {
    signal.throwIfAborted()
    if (
      !(error instanceof Error) ||
      !/^(?:HTTP (?:404|408|500|502|503|504)|fetch failed)$/.test(error.message)
    )
      throw error
  }
  // The mobile and web catalogues share album_audio_id (not audio_id).
  // This only supplements missing search results. Media still goes through
  // the ordinary provider checks for the selected recording and quality.
  const modern = await kgCatalogue(
    '/v2/search/song',
    signal,
    {
      keyword: q,
      page: String(page),
      pagesize: '30',
      platform: 'AndroidFilter',
      iscorrection: '1',
      privilegefilter: '0',
      area_code: '1',
      dopicfull: '1'
    },
    undefined,
    'complexsearch.kugou.com'
  ).catch((error) => {
    signal.throwIfAborted()
    if (!temporary(error)) throw error
    return undefined
  })
  if (Array.isArray(modern?.lists) && modern.lists.length) return decode({ data: modern })
  let info = modern?.info
  if (!Array.isArray(info)) {
    const second = obj(await request(
      'https://mobiles.kugou.com/api/v3/search/song?format=json&keyword=' +
        s + '&page=' + page + '&pagesize=30', signal))
    if (Number(second.status) !== 1 || Number(second.errcode)) return []
    info = obj(second.data).info
  }
  const lists = rowsOf(info)
    .slice(0, 30)
    .flatMap((row) => {
      const id = clean(row.album_audio_id)
      const name = clean(row.songname)
      const artist = clean(row.singername)
      const hash = clean(row.hash)
      if (!/^[1-9]\d{0,19}$/.test(id) || !name || !artist || !/^[a-f\d]{32}$/i.test(hash)) return []
      return [
        {
          ID: id,
          SongName: name,
          SingerName: artist,
          AlbumID: row.album_id,
          AlbumName: clean(row.album_name),
          FileHash: hash,
          HQFileHash: clean(row['320hash']),
          SQFileHash: clean(row.sqhash),
          Duration: Number(row.duration) || 0,
          Image: clean(obj(row.trans_param).union_cover),
          MvHash: clean(row.mvhash)
        }
      ]
    })
  return decode({ data: { lists } })
}
