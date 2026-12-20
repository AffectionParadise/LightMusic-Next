import { addEpisodeStats } from './episodes'
import { optional, web } from './web'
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
  stats?: { playCount: number; credits?: unknown }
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

function cachedFeed(album: string) {
  const hit = recent.get(album)
  return hit && Date.now() - hit.at < 120000 ? hit.feed : undefined
}

async function subscription(album: string, signal: AbortSignal, refresh = false): Promise<Feed> {
  signal.throwIfAborted()
  if (!numeric.test(album)) throw new NotAvailable('podcast')
  const hit = !refresh && cachedFeed(album)
  if (hit) return hit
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

// Remember why the album is using RSS, separately from short-lived media URLs.
// Looking up a single episode must not switch the album to the RSS catalogue.
type FeedMode = 'restricted' | 'missing'
const openFeeds = new Map<string, FeedMode>()
export function podcastMode(album: string, openingCatalogue = false) {
  // A new catalogue visit can probe the web list again. An explicit stats
  // request is still part of the open feed and must be able to renew its RSS.
  if (openingCatalogue && !cachedFeed(album)) openFeeds.delete(album)
  return openFeeds.get(album)
}
export async function podcastPage(
  album: string,
  page: number,
  reverse: boolean,
  signal: AbortSignal,
  mode: FeedMode,
  withStats = false
) {
  const feed = await subscription(album, signal)
  openFeeds.delete(album)
  if (openFeeds.size >= 30) openFeeds.delete(openFeeds.keys().next().value!)
  openFeeds.set(album, mode)
  const items = [...feed.episodes.values()]
  if (reverse) items.reverse()
  const songs = items
    .slice((page - 1) * 30, page * 30)
    .flatMap((t) =>
      metadata(
        remoteTrack('XM', t.id, t.title, feed.author, feed.title, t.duration),
        t.image || feed.image,
        { releaseId: album, publicFeed: true, podcastAttachment: t.attachment, ...t.stats }
      )
    )
  const result = playlistPage({ items: [], songs, xm: { feedCount: items.length } }, page, items.length)
  // Forward and reverse pages have different boundaries. Keep only verified
  // counts on the corresponding RSS episode, expiring with that feed.
  if ((withStats || mode === 'missing') && songs.some((song) => song.remote?.playCount == null)) {
    await addEpisodeStats(result, album, signal)
    signal.throwIfAborted()
    for (const song of songs) {
      const meta = song.remote
      if (!meta || typeof meta.playCount !== 'number') continue
      const episode = feed.episodes.get(String(meta.id))
      if (episode) episode.stats = { playCount: meta.playCount, credits: meta.credits }
    }
  }
  return result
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
  let artist = clean(host.nickname || host.nickName || track.nickname || album.nickname)
  const uid = clean(track.anchorUid)
  if (!artist && numeric.test(uid)) {
    const basic = await optional(signal, s => web('user/basic?uid=' + uid, s))
    if (String(basic?.uid) === uid) artist = clean(basic?.nickName || basic?.nickname)
  }
  artist ||= recent.get(String(album.albumId))?.feed.author || ''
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
    !numeric.test(station) ||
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
  const duration = Number(track.duration)
  const close = (n: number) => Math.abs(n - duration) <= Math.max(3, duration * 0.02)
  if (!(duration > 0 && duration < 86400) || (song.duration > 0 && !close(song.duration)))
    throw new NotAvailable('podcast')
  const feed = await subscription(station, signal, download).catch((error) => {
    signal.throwIfAborted()
    if (!download && error instanceof NotAvailable && error.detail === 'podcast') return undefined
    throw error
  })
  const entry = feed?.episodes.get(id)
  // Only an independently verified free sound may use the website player.
  // Failed identity checks and access errors never become a player request.
  if (!entry) throw new NotAvailable(download ? 'podcast' : 'xm-player')
  if (!close(entry.duration)) throw new NotAvailable('podcast')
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
