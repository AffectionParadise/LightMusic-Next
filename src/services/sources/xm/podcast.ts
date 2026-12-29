import { readKey } from '../../integrations/accountReads'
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

// 仅使用电台独立发布的附件，禁止从曲库、粘贴链接或其他来源接收订阅网址或 CDN 地址。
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
      // 仅完整公开分发、附件类型明确且电台和节目 ID 匹配的节目可作为下载候选。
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
  const hit = recent.get(readKey('XM', album))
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
  const key = readKey('XM', album)
  recent.delete(key)
  if (recent.size >= 4) recent.delete(recent.keys().next().value!)
  recent.set(key, { at: Date.now(), feed })
  return feed
}

// 单独记录专辑启用 RSS 的原因，与短期媒体地址分开。查询单集不能让整个专辑切到 RSS 目录。
type FeedMode = 'restricted' | 'missing'
const openFeeds = new Map<string, FeedMode>()
export function podcastMode(album: string, openingCatalogue = false) {
  // 重新进入目录可再探测网页列表，已打开订阅中的显式统计请求仍须能续取 RSS。
  const key = readKey('XM', album)
  if (openingCatalogue && !cachedFeed(album)) openFeeds.delete(key)
  return openFeeds.get(key)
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
  const key = readKey('XM', album)
  openFeeds.delete(key)
  if (openFeeds.size >= 30) openFeeds.delete(openFeeds.keys().next().value!)
  openFeeds.set(key, mode)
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
  // 正反序页边界不同，仅保留对应 RSS 节目的已核实计数，与该订阅同时过期。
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
  artist ||= cachedFeed(String(album.albumId))?.author || ''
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
  // 仅独立核实免费的声音可用网页播放器，身份检查失败或访问异常时禁止发起播放请求。
  if (!entry) throw new NotAvailable(download ? 'podcast' : 'xm-player')
  if (!close(entry.duration)) throw new NotAvailable('podcast')
  if (download) {
    // RSS 长度可能描述原始上传文件，CDN 实际提供转码附件，须核验真实音轨和时长。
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
