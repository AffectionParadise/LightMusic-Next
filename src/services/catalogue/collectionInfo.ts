import { releaseDate } from '../../shared/albumDate'
export { releaseDate } from '../../shared/albumDate'
import { validUserId } from '../../shared/user'
import { validArtistId } from '../../shared/artist'
import { playCount } from '../../shared/playCount'
import { load } from 'cheerio'
import { artistNames, displayText } from '../../shared/displayText'
import { clean, credits, obj, names } from '../media/remote'
import { picture, avatarPicture, coverUrl } from '../../shared/picture'
import type { PlaylistInfo } from '../../shared/playlist'
import type { Results } from './catalogue'

export interface CollectionFields {
  id?: unknown
  name: unknown
  by?: unknown
  owner?: unknown
  image?: unknown
  tracks?: unknown
  plays?: unknown
  text?: unknown
  tags?: unknown
}
function count(value: unknown) {
  if (!/^\d+$/.test(String(value))) return
  const n = Number(value)
  return Number.isSafeInteger(n) ? n : undefined
}
function description(value: unknown) {
  if (typeof value !== 'string') return
  const text = load(value.slice(0, 12000).replace(/<(?:br\s*\/?|\/p)>/gi, '\n'), null, false)
  text('script,style,iframe,noscript').remove()
  return (
    text
      .root()
      .text()
      .replace(/^\s*简介[：:]\s*/, '')
      .replace(/\r/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 4000) || undefined
  )
}
function labels(value: unknown) {
  const list = typeof value === 'string' ? value.split(/[,，;；|]/) : Array.isArray(value) ? value : []
  return [
    ...new Set(
      list
        .map((t) =>
          typeof t === 'string' ? displayText(t) : displayText(obj(t).name || obj(t).tagname || obj(t).tagName)
        )
        .filter((t) => t && t.length < 60)
    )
  ].slice(0, 12)
}
export function collectionInfo(
  source: string,
  id: string,
  d: CollectionFields,
  kind: 'album' | 'playlist' | 'artist' | 'radio' | 'user' = 'playlist'
): PlaylistInfo {
  if (d.id != null && String(d.id) !== id) throw Error('schema id')
  const name = displayText(d.name)
  if (!name) throw Error('schema')
  const ownerId = clean(d.owner)
  const plays = playCount(d.plays)
  return {
    item: {
      kind, source, id, name, by: displayText(d.by), plays,
      image: kind === 'user' ? avatarPicture(d.image) : picture(coverUrl(source, d.image))
    },
    ownerId: (source === 'QQ' && kind === 'playlist'
      ? validUserId(source, ownerId)
      : /^[\w-]{1,120}$/.test(ownerId) && ownerId !== '0') ? ownerId : undefined,
    tracks: count(d.tracks),
    plays,
    tags: labels(d.tags),
    description: description(d.text)
  }
}

export interface AlbumFields extends CollectionFields {
  published?: unknown
  company?: unknown
  language?: unknown
}
function albumArtists(source: string, data: AlbumFields) {
  const field = source === 'QQ' ? 'mid' : source === 'QI' ? 'artistCode' : 'id'
  const structured = credits(data.by, field)
  const labels = artistNames(names(data.by))
  const ids = clean(data.owner).split('|')
  const artists = structured.length ? structured : labels.map((name, i) => ({
    name, id: labels.length === ids.length ? ids[i] : ''
  }))
  return artists.map(({ name, id }) => ({
    name, id: id && id !== '0' && validArtistId(source, id) ? id : undefined
  }))
}
// Metadata is optional. Never replace the requested album with a different
// release from a provider's recommendations or an unrelated search result.
export function withAlbum(result: Results, source: string, id: string, data: AlbumFields): Results {
  if (data.id != null && clean(data.id) !== id) throw Error('schema id')
  const first = result.songs[0]
  const name = displayText(data.name) || first?.album
  if (!name) return result
  // Album metadata can lag behind its track endpoint, especially for
  // brand new singles. Never display fewer tracks than are already listed.
  const reported = count(data.tracks)
  const known = count(result.total)
  const tracks =
    reported === undefined && known === undefined
      ? undefined
      : Math.max(reported ?? 0, known ?? 0, result.songs.length)
  const album = collectionInfo(
    source,
    id,
    {
      ...data,
      name,
      by: names(data.by) || first?.artist,
      image: picture(data.image) || first?.remote?.albumThumbUrl,
      tracks
    },
    'album'
  )
  // A track credit is not evidence of album ownership, especially on compilations.
  const artists = albumArtists(source, data)
  if (artists.length) {
    album.artists = artists
    if (artists.length > 1) album.ownerId = undefined
  }
  album.published = releaseDate(data.published)
  album.company = displayText(data.company) || undefined
  album.language = displayText(data.language) || undefined
  for (const song of result.songs) {
    if (!song.remote) continue
    song.album ||= name
    song.remote.albumName ||= name
    song.remote.releaseId ||= id
    song.remote.albumThumbUrl ||= album.item.image
  }
  return { ...result, album }
}
