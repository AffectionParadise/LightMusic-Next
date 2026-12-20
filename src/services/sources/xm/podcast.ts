import { load } from 'cheerio'
import { offFlag, onFlag, setFlag } from '../../../shared/access'
import type { Local } from '../../../shared/model'
import { get, metadata, playlistPage, seconds } from '../../catalogue/catalogue'
import { checkAccess, mediaHost, NotAvailable, validatedUrl, type Purpose } from '../../media/mediaPolicy'
import { body, clean, obj, remoteTrack } from '../../media/remote'

const numeric = /^[1-9]\d{0,19}$/
type Episode = {
  id: string
  title: string
  duration: number
  url: string
  image?: string
  attachment: boolean
}
type Feed = { title: string; author: string; image?: string; episodes: Map<string, Episode> }
const recent = new Map<string, { at: number; feed: Feed }>()

// Only use enclosures independently published by the station. The player never accepts a
// feed URL or a CDN address from the library, a pasted link or another source.
export function parsePodcast(xml: string, album: string): Feed {
  if (
    !numeric.test(album) ||
    !/^\s*(?:<\?xml[^>]*>\s*)?<rss\b/.test(xml) ||
    /<!(?:DOCTYPE|ENTITY)/i.test(xml)
  )
    throw new NotAvailable('podcast')
  const $ = load(xml, { xml: true })
  const channel = $('rss > channel')
  const title = channel.children('title').text().trim()
  const station = /^https?:\/\/(?:www\.)?ximalaya\.com\/album\/(\d+)\/?$/.exec(
    channel.children('link').text().trim()
  )
  if (channel.length !== 1 || !title || station?.[1] !== album) throw new NotAvailable('podcast')
  const episodes = new Map<string, Episode>()
  const duplicates = new Set<string>()
  const distributed = /^no$/i.test(channel.children('itunes\\:block').text().trim())
  for (const node of channel.children('item').toArray()) {
    const item = $(node)
    const id = /^https?:\/\/(?:www\.)?ximalaya\.com\/sound\/(\d+)\/?$/.exec(
      item.children('link').text().trim()
    )?.[1]
    if (!id || !numeric.test(id)) continue
    const guid = /^xmly_track_(\d+)$/.exec(item.children('guid').text().trim())
    const duration = seconds(item.children('itunes\\:duration').text().trim())
    const title = item.children('title').text().trim()
    const file = item.children('enclosure')
    if (!title || !(duration > 0 && duration < 86400) || (guid && guid[1] !== id) || file.length !== 1)
      continue
    let url: URL
    try {
      url = new URL(validatedUrl(file.attr('url')))
    } catch {
      continue
    }
    if (
      !mediaHost('XM', url) ||
      url.hash ||
      url.href.length > 4096 ||
      !(url.hostname === 'jt.ximalaya.com' || url.hostname.endsWith('.xmcdn.com'))
    )
      continue
    if (episodes.has(id)) duplicates.add(id)
    episodes.set(id, {
      id,
      title,
      duration,
      url: url.href,
      // Only a full episode published for distribution, with an explicitly
      // typed enclosure and matching station/episode IDs, is a download candidate.
      attachment:
        distributed &&
        /^no$/i.test(item.children('itunes\\:block').text().trim()) &&
        item.children('itunes\\:episodeType').text().trim() === 'full' &&
        guid?.[1] === id &&
        /^audio\/(?:mpeg|mp3|mp4|x-m4a|m4a)$/i.test(file.attr('type') || '') &&
        /^[1-9]\d{0,11}$/.test(file.attr('length') || ''),
      image: item.children('itunes\\:image').attr('href')
    })
  }
  for (const id of duplicates) episodes.delete(id)
  if (!episodes.size) throw new NotAvailable('podcast')
  return {
    title,
    author: channel.children('itunes\\:author').text().trim(),
    image: channel.children('itunes\\:image').attr('href'),
    episodes
  }
}

async function subscription(album: string, signal: AbortSignal, refresh = false): Promise<Feed> {
  signal.throwIfAborted()
  if (!numeric.test(album)) throw new NotAvailable('podcast')
  const hit = recent.get(album)
  if (!refresh && hit && Date.now() - hit.at < 120000) return hit.feed
  const xml = await body('https://www.ximalaya.com/album/' + album + '.xml', signal).catch((error) => {
    signal.throwIfAborted()
    if (error instanceof Error && /^HTTP (204|404|410)$/.test(error.message))
      throw new NotAvailable('podcast')
    throw error
  })
  const feed = parsePodcast(xml, album)
  recent.delete(album)
  if (recent.size >= 4) recent.delete(recent.keys().next().value!)
  recent.set(album, { at: Date.now(), feed })
  return feed
}

// Remember only station IDs across page changes. Refresh short-lived media URLs
// separately. Opening a single episode must not replace the station's web catalogue.
const openFeeds = new Set<string>()
export function hasPodcastPage(album: string) {
  return openFeeds.has(album)
}
export async function podcastPage(album: string, page: number, reverse: boolean, signal: AbortSignal) {
  const feed = await subscription(album, signal)
  openFeeds.delete(album)
  if (openFeeds.size >= 30) openFeeds.delete(openFeeds.values().next().value!)
  openFeeds.add(album)
  const items = [...feed.episodes.values()]
  if (reverse) items.reverse()
  const songs = items
    .slice((page - 1) * 30, page * 30)
    .flatMap((t) =>
      metadata(
        remoteTrack('XM', t.id, t.title, feed.author, feed.title, t.duration),
        t.image || feed.image,
        { releaseId: album, publicFeed: true, podcastAttachment: t.attachment }
      )
    )
  return playlistPage({ items: [], songs }, page, items.length)
}

async function detail(id: string, signal: AbortSignal) {
  if (!numeric.test(id)) throw new NotAvailable()
  const reply = await get('https://www.ximalaya.com/revision/track/simple?trackId=' + id, signal)
  const data = obj(reply.data),
    track = obj(data.trackInfo),
    album = obj(data.albumInfo),
    host = obj(data.anchorInfo)
  if (reply.ret !== 200 || data.riskLevel || String(track.trackId) !== id) throw new NotAvailable()
  return { track, album, host }
}

export async function program(id: string, signal: AbortSignal) {
  const { track, album, host } = await detail(id, signal)
  const artist = clean(
    host.nickname || track.nickname || album.nickname || recent.get(String(album.albumId))?.feed.author
  )
  return metadata(
    remoteTrack('XM', id, track.title, artist, album.title, track.duration),
    track.coverPath || album.coverPath,
    {
      releaseId: album.albumId,
      playCount: track.playCount,
      credits: artist ? [{ id: track.anchorUid, name: artist }] : undefined
    }
  )
}

export async function publicEpisode(
  song: Local,
  id: string,
  signal: AbortSignal,
  purpose: Purpose = 'play'
) {
  const { track, album } = await detail(id, signal)
  const station = String(album.albumId)
  if ([track.isPaid, album.isPaid].some(setFlag) || offFlag(track.isAuthorized))
    throw new NotAvailable('programme-access')
  checkAccess(track, purpose)
  checkAccess(album, purpose)
  if (
    !offFlag(track.isPaid) ||
    !offFlag(album.isPaid) ||
    !onFlag(track.isAuthorized) ||
    [
      track.draft,
      track.vipType,
      track.paidSoundType,
      track.isFreePart,
      track.payType,
      track.vipFirst,
      track.isVideo,
      track.is_pay,
      album.payType,
      album.is_pay,
      album.vipType
    ].some(setFlag) ||
    track.freeTrialInfo ||
    track.trialInfo ||
    album.freeTrialInfo ||
    album.trialInfo ||
    (song.remote?.releaseId && String(song.remote.releaseId) !== station)
  )
    throw new NotAvailable()
  const download = purpose === 'download'
  const entry = (await subscription(station, signal, download)).episodes.get(id)
  const duration = Number(track.duration)
  const close = (n: number) => Math.abs(n - duration) <= Math.max(3, duration * 0.02)
  if (!entry || !close(entry.duration) || (song.duration > 0 && !close(song.duration)))
    throw new NotAvailable('podcast')
  if (download) {
    // RSS length can describe the source upload, while the CDN serves
    // a transcoded enclosure. Check the actual audio track and duration.
    if (
      !entry.attachment ||
      Math.abs(duration - entry.duration) > 3 ||
      (song.duration > 0 && Math.abs(song.duration - duration) > 3)
    )
      throw new NotAvailable('audio-download')
    return { url: entry.url, format: '', recording: { source: 'XM', id, seconds: duration } }
  }
  return { url: entry.url, format: '' }
}
