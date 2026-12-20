import { str, searchRows, make, request } from '../../search/sourceSearch'
import { providerPlays } from '../../../shared/playCount'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { type Local } from '../../../shared/model'
import { obj, rowsOf, credits } from '../../media/remote'
import { picture } from '../../../shared/picture'
import { mvBinding } from '../../media/mvBinding'
import { ncSearch } from '../../search/searchApi'
import { z } from 'zod'

const artist = z.object({ id: str.nullish(), name: z.string(), picUrl: z.string().nullable().optional() })
const album = z.object({
  id: str.nullish(),
  name: z.string().nullish(),
  picUrl: z.unknown().optional(),
  blurPicUrl: z.unknown().optional()
})
const nc = z
  .object({
    id: str,
    name: z.string(),
    artists: z.array(artist).optional(),
    ar: z.array(artist).optional(),
    album: album.nullish(),
    al: album.nullish(),
    picUrl: z.unknown().optional(),
    coverUrl: z.unknown().optional(),
    duration: z.number().nullish(),
    dt: z.number().nullish()
  })
  .catchall(z.unknown())
// Keep blurPicUrl usable offline, but request a real cover in the same
// batched detail lookup as missing covers. No transient flag in saved data.
const blurred = new WeakSet<Local>()
function netEaseCover(song: Record<string, unknown>) {
  const album = obj(song.album),
    al = obj(song.al)
  return [album.picUrl, al.picUrl, song.picUrl, song.coverUrl].map(picture).find(Boolean)
}

// Lyric search can include a full cover but omit every bitrate. Fill both
// fields in one bounded request and match partial or reordered replies by ID.
export async function enrich(tracks: Local[], signal: AbortSignal, includeQuality = false) {
  const missing = new Set(
    tracks
      .filter(
        (t) =>
          !t.remote?.albumThumbUrl || blurred.has(t) || (includeQuality && t.remote.qualityType == null)
      )
      .map((t) => String(t.remote?.id))
      .filter((id) => /^[1-9]\d{0,22}$/.test(id))
  )
  if (!missing.size || signal.aborted) return
  const ids = [...missing].slice(0, 30).map((id) => ({ id }))
  try {
    const detail = await request(
      'https://music.163.com/api/v3/song/detail?c=' + encodeURIComponent(JSON.stringify(ids)),
      AbortSignal.any([signal, AbortSignal.timeout(2200)])
    )
    if (signal.aborted) return
    const covers = new Map<string, string>()
    const qualities = new Map<string, number>()
    for (const song of rowsOf(obj(detail).songs)) {
      const id = String(song.id)
      if (!missing.has(id)) continue
      const tier = catalogueQuality('NC', song)
      if (tier !== undefined) qualities.set(id, tier)
      const cover =
        netEaseCover(song) || picture(obj(song.album).blurPicUrl) || picture(obj(song.al).blurPicUrl)
      if (cover) covers.set(id, cover)
    }
    for (const track of tracks) {
      const { remote } = track
      if (remote && remote.qualityType == null && qualities.has(String(remote.id)))
        remote.qualityType = qualities.get(String(remote.id))
      if (remote && (!remote.albumThumbUrl || blurred.has(track))) {
        const cover = covers.get(String(remote.id))
        if (cover) {
          remote.albumThumbUrl = cover
          blurred.delete(track)
        }
      }
    }
  } catch {
    // Missing metadata or a detail timeout must not hide a playable result.
  }
}

export function decode(raw: unknown): Local[] {
  const result = z.object({ result: z.object({ songs: searchRows(nc).optional() }) }).parse(raw).result
  return (result.songs ?? []).map((t) => {
    const cover = netEaseCover(t)
    const song = make(
      'NC',
      {
        id: t.id,
        playCount: providerPlays(t),
        mvId: mvBinding('NC', t),
        qualityType: catalogueQuality('NC', t),
        name: t.name,
        artist: (t.artists || t.ar || []).map((a) => a.name).join(' / '),
        albumName: (t.album || t.al)?.name || '',
        credits: credits(t.artists || t.ar),
        releaseId: (t.album || t.al)?.id || undefined,
        albumThumbUrl: cover || picture(t.album?.blurPicUrl) || picture(t.al?.blurPicUrl) || '',
        duration: (t.duration || t.dt || 0) / 1000
      },
      t
    )
    if (!cover && song.remote?.albumThumbUrl) blurred.add(song)
    return song
  })
}
export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return decode({ result: await ncSearch(q, 1, page, signal) })
}
