import { netEaseLevel, type MediaQuality } from '../shared/quality'
import { forum, playerTrack } from './forum'
import { netEaseLyric } from '../core/neteaseLyrics'
import { body, bodyBytes, json, credits } from './remote'
import { kugouLyrics, kuwoLyrics, normalizeTimed } from './lyricFormats'
import { seconds } from './catalogue'
import {
  miguInfo,
  checkAccess,
  resolveMedia,
  mediaHost,
  extraLyrics,
  NotAvailable,
  validatedUrl,
  type Purpose
} from './mediaSources'
import { alternateKeywords, matchSources } from '../core/match'
import { songChannels, otherChannels } from '../shared/sources'
import { picture } from '../shared/picture'
import { querySource, auxiliary, field, obj, rowsOf } from './providers'
import { z } from 'zod'
import { createHash } from 'node:crypto'
import type { Local, Track } from '../shared/model'
const str = z.union([z.string(), z.number()]).transform(String)
const artist = z.object({ id: str.nullish(), name: z.string(), picUrl: z.string().nullable().optional() })
const album = z.object({
  id: str.nullish(),
  name: z.string().nullish(),
  picUrl: z.unknown().optional(),
  blurPicUrl: z.unknown().optional()
})
const nc = z.object({
  id: str,
  name: z.string(),
  artists: z.array(artist).optional(),
  ar: z.array(artist).optional(),
  album: album.nullish(),
  al: album.nullish(),
  picUrl: z.unknown().optional(),
  coverUrl: z.unknown().optional(),
  duration: z.number().optional(),
  dt: z.number().optional()
})
const kg = z.object({
  ID: str,
  SongName: z.string(),
  SingerName: z.string(),
  Singers: z.unknown().optional(),
  SingerId: z.unknown().optional(),
  AlbumID: str.nullish(),
  AlbumName: z.string().optional(),
  FileHash: z.string(),
  HQFileHash: z.string().nullish(),
  SQFileHash: z.string().nullish(),
  ResFileHash: z.string().nullish(),
  Image: z.string().nullish(),
  Duration: z.number()
})
function kugouCredits(t: z.infer<typeof kg>) {
  const singers = credits(t.Singers)
  if (singers.length) return singers
  const ids = Array.isArray(t.SingerId) ? t.SingerId : [t.SingerId]
  // A slash may be part of a single artist's name, e.g. AC/DC.
  const names = t.SingerName.split(ids.length > 1 ? /[、/]/ : /\s+\/\s+|、/)
  return names.map((name, i) => ({ name: name.trim(), id: String(ids[i] || '') }))
}
function netEaseCover(song: Record<string, unknown>) {
  const album = obj(song.album),
    al = obj(song.al)
  return [album.picUrl, al.picUrl, song.picUrl, song.coverUrl, album.blurPicUrl, al.blurPicUrl]
    .map(picture)
    .find(Boolean)
}

// Search often returns only album.picId. Use one detail request for the
// missing thumbnails, matching by ID even if a result is unavailable or repeated.
async function completeNetEaseCovers(tracks: Local[], signal: AbortSignal) {
  const missing = new Set(
    tracks
      .filter((t) => !t.remote?.albumThumbUrl)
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
    const covers = new Map<string, string>()
    for (const song of rowsOf(obj(detail).songs)) {
      const id = String(song.id)
      if (!missing.has(id)) continue
      const cover = netEaseCover(song)
      if (cover) covers.set(id, cover)
    }
    for (const { remote } of tracks) {
      if (remote && !remote.albumThumbUrl) remote.albumThumbUrl = covers.get(String(remote.id)) || ''
    }
  } catch {
    // Artwork is optional. A detail timeout must not hide a playable result.
  }
}

export function decodeSongs(source: string, raw: unknown): Local[] {
  if (source === 'NC') {
    const result = z.object({ result: z.object({ songs: z.array(nc).optional() }) }).parse(raw).result
    return (result.songs ?? []).map((t) =>
      make(source, {
        id: t.id,
        name: t.name,
        artist: (t.artists || t.ar || []).map((a) => a.name).join(' / '),
        albumName: (t.album || t.al)?.name || '',
        credits: credits(t.artists || t.ar),
        releaseId: (t.album || t.al)?.id || undefined,
        albumThumbUrl: netEaseCover(t) || '',
        duration: (t.duration || t.dt || 0) / 1000
      })
    )
  }
  return z
    .object({ data: z.object({ lists: z.array(kg) }) })
    .parse(raw)
    .data.lists.map((t) =>
      make(source, {
        id: t.ID,
        hash: t.FileHash,
        hqHash: t.HQFileHash || '',
        sqHash: t.SQFileHash || '',
        hrHash: t.ResFileHash || '',
        albumThumbUrl: t.Image || '',
        name: t.SongName,
        artist: t.SingerName,
        credits: kugouCredits(t),
        releaseId: t.AlbumID || undefined,
        duration: t.Duration,
        albumName: t.AlbumName || ''
      })
    )
}
function make(
  source: string,
  s: {
    id: string
    hash?: string
    hqHash?: string
    sqHash?: string
    hrHash?: string
    credits?: Track['credits']
    releaseId?: string
    albumThumbUrl?: string
    name: string
    artist: string
    duration: number
    albumName: string
  }
): Local {
  return {
    id: source + '-' + createHash('sha256').update(s.id).digest('hex'),
    title: s.name,
    artist: s.artist,
    album: s.albumName,
    duration: s.duration,
    format: source,
    source,
    remote: { ...s, source: source === 'NC' ? 0 : 1 }
  }
}
async function request(url: string, signal: AbortSignal) {
  return json(await body(url, signal))
}
async function one(q: string, key: string, page: number, signal: AbortSignal): Promise<Local[]> {
  if (otherChannels.some((x) => x === key)) return auxiliary(key, q, page, signal)
  if (key !== 'NC' && key !== 'KG') return querySource(key, q, page, signal)
  const s = encodeURIComponent(q)
  const url =
    key === 'NC'
      ? 'https://music.163.com/api/search/get?s=' + s + '&type=1&limit=30&offset=' + (page - 1) * 30
      : 'https://songsearch.kugou.com/song_search_v2?keyword=' +
        s +
        '&page=' +
        page +
        '&pagesize=30&platform=WebFilter&userid=0'
  const data = await request(url, signal)
  const code = Number(obj(data).code)
  if ([401, 403, 405, 429].includes(code)) throw Error(code === 429 ? 'HTTP 429' : 'restricted')
  return decodeSongs(key, data)
}
export function serviceError(e: unknown, timedOut = false) {
  const message = e instanceof Error ? e.message : ''
  if (timedOut || (e instanceof Error && e.name === 'TimeoutError')) return 'timeout'
  if (
    e instanceof Error &&
    /^(?:ERR_TLS_CERT_ALTNAME_INVALID|CERT_HAS_EXPIRED|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT)$/.test(
      String((e.cause as NodeJS.ErrnoException)?.code)
    )
  )
    return 'certificate'
  if (/HTTP (401|402|403|412|451)|restricted|schema (-352|-412|22001)/.test(message)) return 'restricted'
  if (/HTTP 429|schema 2001/.test(message)) return 'limited'
  if (/HTTP 4(04|10)/.test(message)) return 'offline'
  if (e instanceof SyntaxError || e instanceof z.ZodError || /^schema/.test(message)) return 'format'
  return 'network'
}
export function mediaIssue(e: unknown, en: boolean, timedOut = false) {
  if (e instanceof NotAvailable) {
    if (e.detail === 'playlist')
      return en
        ? 'Only a streaming playlist is available. Open the source page.'
        : '来源仅提供分段播放列表，可在原站收听'
    return en ? 'No authorized full media' : '来源未提供可用的完整媒体'
  }
  const issue = serviceError(e, timedOut)
  if (issue === 'restricted')
    return en ? 'Access restricted by the source' : '来源限制访问，请在原站检查权限'
  if (issue === 'certificate')
    return en ? 'Source certificate validation failed' : '来源证书验证失败，连接已停止'
  if (issue === 'limited') return en ? 'Rate limited. Try later.' : '请求过于频繁，请稍后重试'
  if (issue === 'offline') return en ? 'Source address no longer available' : '来源地址已失效'
  if (issue === 'timeout') return en ? 'Media request timed out' : '获取媒体超时'
  return ''
}
export async function search(
  q: string,
  source: string,
  page: number,
  signal: AbortSignal,
  onFailure?: (key: string, reason: string) => void
) {
  const keys = source === 'ALL' ? [...songChannels] : [source]
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(source === 'ALL' ? 6000 : 12000)])
  const groups: Local[][] = []
  let index = 0
  async function worker() {
    while (index < keys.length) {
      const i = index++,
        key = keys[i]
      try {
        deadline.throwIfAborted()
        groups[i] = await one(q, key, page, deadline)
        if (key === 'NC') await completeNetEaseCovers(groups[i], deadline)
      } catch (e) {
        onFailure?.(key, serviceError(e, deadline.aborted))
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, keys.length) }, worker))
  signal.throwIfAborted()
  if (!groups.length) throw Error('在线服务暂时不可用，请稍后重试')
  return groups.flat()
}
export async function alternatives(t: Local, signal: AbortSignal, manual = false) {
  if (t.video || !t.source || !t.title || (!t.artist && !manual)) return []
  const targets = ['NC', 'KG', 'QQ', 'KW', 'MG', 'ME'].filter((k) => k !== t.source)
  const tried = new Set<string>()
  const keywords = [t.title + ' ' + t.artist, alternateKeywords(t)]
  for (const query of new Set(keywords)) {
    if (!query.trim()) continue
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(4200)])
    // Matching alternate streams only needs track metadata.
    const hits = await Promise.all(targets.map((k) => one(query, k, 1, deadline).catch(() => [])))
    signal.throwIfAborted()
    const shortlist = matchSources(
      t,
      hits.flat().filter((candidate) => {
        if (tried.has(candidate.id)) return false
        tried.add(candidate.id)
        return true
      }),
      { manual, pending: true }
    )
    const pending = shortlist.filter((c) => !c.duration && c.source === 'MG' && c.remote?.id).slice(0, 3)
    await Promise.all(
      pending.map(async (c) => {
        const info = await miguInfo(
          String(c.remote!.id),
          AbortSignal.any([signal, AbortSignal.timeout(1600)])
        ).catch(() => null)
        const duration = seconds(info?.length)
        if (Number.isFinite(duration) && duration > 0) c.duration = duration
      })
    )
    signal.throwIfAborted()
    const candidates = matchSources(t, shortlist, { manual })
    if (candidates.length) return candidates.slice(0, 5)
  }
  return []
}
export async function lyrics(
  t: Local,
  signal?: AbortSignal
): Promise<{ lyric?: string; translation?: string; roman?: string } | undefined> {
  if (t.video) return
  const deadline = (ms = 6500) =>
    signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms)
  if (t.source === 'BI' && /^\d{1,23}$/.test(String(t.remote?.id))) {
    const r = obj(
      await request(
        'https://www.bilibili.com/audio/music-service-c/web/song/lyric?sid=' + t.remote?.id,
        deadline()
      )
    )
    if (r.code != null && Number(r.code) !== 0) return
    const value = r.data
    if (
      typeof value === 'string' &&
      value.trim() &&
      value.length <= 4000000 &&
      !/^https?:\/\//i.test(value.trim())
    )
      return { lyric: normalizeTimed(value) }
    return
  }
  if (t.source === 'HF' || t.source === 'GG') {
    const sig = deadline(10000)
    const info = await forum(t, sig)
    const inner = playerTrack(t, info)
    if (inner) {
      const result = await lyrics(inner, sig).catch(() => undefined)
      sig.throwIfAborted()
      if (result?.lyric) return result
    }
    return info.lyrics ? { lyric: info.lyrics } : undefined
  }
  if (t.source === 'QS' && /^\d{1,24}$/.test(String(t.remote?.id))) {
    const result = await request(
      'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + t.remote?.id + '&device_platform=web',
      deadline()
    )
    const text = field(result, 'lyric', 'content'),
      sub = field(result, 'lyric', 'translations', 'cn')
    if (typeof text === 'string' && text.length <= 4000000)
      return {
        lyric: normalizeTimed(text),
        translation: typeof sub === 'string' ? normalizeTimed(sub) : undefined
      }
    return
  }
  if (['QQ', 'MG', 'LZ'].includes(t.source || ''))
    return extraLyrics(
      t,
      signal ? AbortSignal.any([signal, AbortSignal.timeout(6500)]) : AbortSignal.timeout(6500)
    )
  if (t.source === 'KG' && /^[a-f0-9]{32}$/i.test(String(t.remote?.hash))) {
    const sig = AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(6500)])
    const r = await request(
      'https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=' +
        encodeURIComponent(t.title) +
        '&hash=' +
        t.remote?.hash +
        '&timelength=' +
        Math.round(t.duration * 1000),
      sig
    )
    const item = rowsOf(obj(r).candidates)[0]
    if (!item?.id || !item.accesskey) return
    const download = async (fmt: 'krc' | 'lrc') => {
      const data = await request(
        'https://lyrics.kugou.com/download?ver=1&client=pc&fmt=' +
          fmt +
          '&charset=utf8&id=' +
          encodeURIComponent(String(item.id)) +
          '&accesskey=' +
          encodeURIComponent(String(item.accesskey)),
        fmt === 'krc' ? AbortSignal.any([sig, AbortSignal.timeout(2800)]) : sig
      )
      const text = obj(data).content
      if (typeof text === 'string' && text.length < 4000000) return kugouLyrics(text)
    }
    const krc = await download('krc').catch(() => undefined)
    if (krc && /\[\d+:\d+/.test(krc.lyric)) return krc
    sig.throwIfAborted()
    return download('lrc')
  }
  if (t.source === 'KW' && /^\d+$/.test(String(t.remote?.id))) {
    const timed = await bodyBytes(
      'https://mlyric.kuwo.cn/mobi.s?f=web&type=lyric&lrcx=1&rid=' + t.remote?.id + '&encode=utf8',
      deadline(2600)
    )
      .then(kuwoLyrics)
      .catch(() => undefined)
    if (timed && /\[\d+:\d+/.test(timed.lyric)) return timed
    signal?.throwIfAborted()
    const data = await request(
      'https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=' + t.remote?.id,
      signal ? AbortSignal.any([signal, AbortSignal.timeout(6500)]) : AbortSignal.timeout(6500)
    )
    const lines = rowsOf(field(data, 'data', 'lrclist') || obj(data).lrclist).filter((l) =>
      Number.isFinite(+String(l.time))
    )
    if (lines.length)
      return {
        lyric: lines
          .map(
            (l) =>
              '[' +
              String(Math.floor(Number(l.time) / 60)).padStart(2, '0') +
              ':' +
              (Number(l.time) % 60).toFixed(3).padStart(6, '0') +
              ']' +
              String(l.lineLyric || '')
          )
          .join('\n'),
        translation: undefined
      }
    return
  }
  if (t.source !== 'NC' || !/^\d+$/.test(String(t.remote?.id))) return
  const prop = z.object({ lyric: z.string().nullish() }).nullish()
  const r = z
    .object({ lrc: prop, yrc: prop, tlyric: prop, ytlrc: prop, romalrc: prop, yromalrc: prop })
    .parse(
      await request(
        'https://music.163.com/api/song/lyric/v1?lv=-1&tv=-1&yv=-1&ytv=-1&yrv=-1&rv=-1&id=' + t.remote?.id,
        signal ? AbortSignal.any([signal, AbortSignal.timeout(6500)]) : AbortSignal.timeout(6500)
      )
    )
  const timed = netEaseLyric(r.yrc?.lyric || '')
  const word = /<-?\d+,\d+>/.test(timed)
  return {
    lyric: word ? timed : netEaseLyric(r.lrc?.lyric || '') || timed,
    translation: netEaseLyric((word && r.ytlrc?.lyric) || r.tlyric?.lyric || '') || undefined,
    roman: netEaseLyric((word && r.yromalrc?.lyric) || r.romalrc?.lyric || '') || undefined
  }
}
// The response carries the actual container. Never label a preference as the delivered bitrate.
export function qualityLabel(t: Local, response: Response) {
  const h = response.headers
  const type = h.get('content-type')?.split(';')[0].toLowerCase() || ''
  const format =
    type === 'audio/mp4'
      ? 'M4A'
      : type === 'video/mp4'
        ? 'MP4'
        : type === 'audio/mpeg' || type === 'audio/mp3'
          ? 'MP3'
          : type.includes('flac')
            ? 'FLAC'
            : type === 'audio/aac'
              ? 'AAC'
              : ''
  const size = Number(
    response.status === 206 ? h.get('content-range')?.split('/')[1] : h.get('content-length')
  )
  const kbps = Math.round((size * 8) / t.duration / 1000)
  return [format, !t.video && t.duration > 0 && kbps > 0 && kbps < 30000 ? '≈' + kbps + ' kbps' : '']
    .filter(Boolean)
    .join(' · ')
}
async function detectMedia(response: Response, video: boolean, range: string | null) {
  if (!response.body || (range && !/^bytes=0-/.test(range))) return response
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    while (bytes < 12) {
      const r = await reader.read()
      if (r.done) break
      chunks.push(r.value)
      bytes += r.value.length
    }
    const start = Buffer.concat(chunks, Math.min(bytes, 12))
    const mp4 = start.toString('ascii', 4, 8) === 'ftyp'
    const mime = mp4
      ? video
        ? 'video/mp4'
        : 'audio/mp4'
      : video
        ? ''
        : start.toString('ascii', 0, 4) === 'fLaC'
          ? 'audio/flac'
          : start[0] === 255 && (start[1] & 246) === 240
            ? 'audio/aac'
            : start.toString('ascii', 0, 3) === 'ID3' || (start[0] === 255 && (start[1] & 224) === 224)
              ? 'audio/mpeg'
              : ''
    if (!mime) throw new NotAvailable()
    const headers = new Headers(response.headers)
    headers.set('content-type', mime)
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk)
        },
        async pull(controller) {
          const next = await reader.read()
          if (next.done) controller.close()
          else controller.enqueue(next.value)
        },
        cancel: (reason) => reader.cancel(reason)
      }),
      { status: response.status, headers }
    )
  } catch (e) {
    await reader.cancel()
    throw e
  }
}
type Link = { url: string; format: string; via?: string }
const resolvedSources = new WeakMap<Response, string>()
export const deliveredSource = (t: Local, r: Response) => resolvedSources.get(r) || t.source
async function resolveLink(
  t: Local,
  signal: AbortSignal,
  requested: MediaQuality,
  purpose: Purpose
): Promise<Link> {
  const quality = typeof requested === 'number' ? requested : 999000
  let url: string,
    format = ''
  const id = String(t.remote?.id)
  if (t.source === 'HF' || t.source === 'GG') {
    const info = await forum(t, signal, purpose === 'download')
    if (purpose === 'download' && info.forbidDownload) throw new NotAvailable()
    if (info.direct) return { url: validatedUrl(info.direct), format: '' }
    const target = playerTrack(t, info)
    if (!target) throw new NotAvailable()
    if (purpose === 'download' && target.source === 'KW') {
      const data = await request(
        'https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=' + target.remote?.id,
        signal
      )
      const meta = obj(field(data, 'data', 'songinfo'))
      if (
        String(meta.id) !== target.remote?.id ||
        Number(meta.isdownload) !== 1 ||
        Number(obj(meta.payInfo).download) ||
        Number(meta.pay) ||
        Number(meta.tpay)
      )
        throw new NotAvailable()
    }
    return { ...(await resolveLink(target, signal, requested, purpose)), via: target.source }
  }
  if (
    t.video &&
    !['NC', 'KG', 'QQ', 'KW', 'BI', 'HK', 'FA', 'FS', 'LZ', 'QI', 'YY'].includes(t.source || '')
  )
    throw new NotAvailable()
  if (t.source === 'NC' && t.video && /^\d+$/.test(id)) {
    const data = obj(await request('https://music.163.com/api/mv/detail?id=' + id + '&type=mp4', signal))
    checkAccess(obj(data.data), purpose)
    const links = obj(obj(data.data).brs)
    const key = Object.keys(links)
      .filter((n) => Number(n) <= quality)
      .sort((a, b) => Number(b) - Number(a))[0]
    if (!key || typeof links[key] !== 'string') throw Error('没有可用画质')
    url = String(links[key]).replace(/^http:/, 'https:')
  } else if (t.source === 'XM' && /^\d+$/.test(id)) {
    const data = await request('https://www.ximalaya.com/revision/play/v1/audio?ptype=1&id=' + id, signal)
    const info = obj(obj(data).data)
    if (obj(data).ret != null && Number(obj(data).ret) !== 200) throw new NotAvailable()
    checkAccess(info, purpose)
    if (Number(info.payType) || Number(info.isPaid) || Number(info.trial) || Number(info.isFreePart))
      throw new NotAvailable()
    url = validatedUrl(info.src)
  } else if (t.source === 'ME' && /^\d+$/.test(id)) {
    const data = obj(
      field(await request('https://www.missevan.com/sound/getsound?soundid=' + id, signal), 'info', 'sound')
    )
    if (
      Number(data.is_paid || 0) !== 0 ||
      Number(data.episode_vip || 0) !== 0 ||
      Number(data.pay_type || 0) !== 0 ||
      Number(t.remote?.needPay) ||
      Number(t.remote?.payType) ||
      (purpose === 'download' && Number(data.download) !== 1)
    )
      throw new NotAvailable()
    const options =
      quality > 128000 ? [data.soundurl, data.soundurl_128] : [data.soundurl_128, data.soundurl]
    const direct = options
      .filter((v): v is string => typeof v === 'string' && !!v)
      .map((v) => URL.parse(v, 'https://static.missevan.com/'))
      .find((u) => u && mediaHost('ME', u) && !u.pathname.toLowerCase().endsWith('.m3u8'))
    if (!direct)
      throw new NotAvailable(
        options.some((v) => typeof v === 'string' && /\.m3u8(?:\?|$)/i.test(v)) ? 'playlist' : 'unavailable'
      )
    url = direct.href
  } else if (t.source === 'FS' && !t.video && /^[a-z]+_\d+$/i.test(id)) {
    const [kind, key] = id.split('_')
    const data = obj(
      obj(
        await request(
          'https://service.5sing.kugou.com/song/getsongurl?songtype=' +
            kind +
            '&songid=' +
            key +
            '&version=6.6.72',
          signal
        )
      ).data
    )
    if (
      Number(data.isvip) ||
      Number(data.ispay) ||
      Number(data.isTrial) ||
      Number(data.isPreview) ||
      Number(data.needPay) ||
      Number(data.isEncrypted) ||
      (purpose === 'download' &&
        (Number(data.canDownload) === 0 || Number(data.allowDownload) === 0 || Number(data.payDown)))
    )
      throw new NotAvailable()
    url = validatedUrl((quality >= 320000 && data.squrl) || (quality >= 192000 && data.hqurl) || data.lqurl)
  } else if (
    t.source === 'FA' &&
    !t.video &&
    /^https:\/\/(?:(?:www|67373)\.)?chatcyf\.com\/[\w%./-]+\.mp3$/i.test(String(t.remote?.url))
  ) {
    url = String(t.remote?.url)
  } else if (t.source === 'NC' && /^\d+$/.test(String(t.remote?.id))) {
    const sid = String(t.remote?.id)
    const reply = await request(
      typeof requested === 'string' || quality === 999000
        ? 'https://music.163.com/api/song/enhance/player/url/v1?ids=[' +
            sid +
            ']&level=' +
            netEaseLevel(requested) +
            '&encodeType=flac'
        : 'https://music.163.com/api/song/enhance/player/url?id=' +
            sid +
            '&ids=[' +
            sid +
            ']&br=' +
            (quality === 192000 ? 320000 : quality),
      signal
    )
    const item = z
      .object({
        data: z.array(
          z.object({
            code: z.number(),
            url: z.string().nullable(),
            type: z.string().nullable().optional(),
            freeTrialInfo: z.unknown(),
            id: str.nullish(),
            isTrial: z.unknown().optional(),
            canDownload: z.unknown().optional()
          })
        )
      })
      .parse(reply).data[0]
    if (
      !item ||
      item.code !== 200 ||
      !item.url ||
      item.freeTrialInfo ||
      (item.id != null && item.id !== sid) ||
      Number(item.isTrial) ||
      (purpose === 'download' && Number(item.canDownload) === 0) ||
      !['mp3', 'flac', 'm4a'].includes(item.type || '')
    )
      throw new NotAvailable()
    format = item.type || ''
    url = item.url.replace(/^http:/, 'https:')
  } else url = await resolveMedia(t, signal, requested, purpose)
  if (!format && !t.video)
    format =
      URL.parse(url)
        ?.pathname.match(/\.(mp3|m4a|flac)$/i)?.[1]
        .toLowerCase() || ''
  return { url, format }
}

// Reuse only between playback probes, seeks and the media element. Downloads always start fresh.
const recent = new WeakMap<Local, { link: Link; quality: MediaQuality; until: number }>()
export async function stream(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  quality: MediaQuality = 128000,
  purpose: Purpose = 'play',
  reuse = false
) {
  signal.throwIfAborted()
  checkAccess(t.remote || {}, purpose)
  const remember = reuse && purpose === 'play'
  const cached = remember ? recent.get(t) : undefined
  if (cached && cached.quality === quality && cached.until > Date.now()) {
    try {
      return await openMedia(t, range, signal, cached.link)
    } catch (e) {
      signal.throwIfAborted()
      recent.delete(t)
      if (e instanceof NotAvailable) throw e
    }
  }
  const link = await resolveLink(t, signal, quality, purpose)
  const response = await openMedia(t, range, signal, link, purpose === 'download')
  if (remember) recent.set(t, { link, quality, until: Date.now() + 60000 })
  return response
}
async function openMedia(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  link: Link,
  download = false
) {
  const response = await fetchMedia(link.via || t.source || '', t, range, signal, link, download)
  if (link.via) resolvedSources.set(response, link.via)
  return response
}
async function fetchMedia(
  provider: string,
  t: Local,
  range: string | null,
  signal: AbortSignal,
  { url, format }: Link,
  download = false
) {
  for (let i = 0; i < 4; i++) {
    const u = new URL(url)
    if (!mediaHost(provider, u)) break
    const headers: Record<string, string> = range ? { Range: range } : {}
    if (t.source === 'BI') headers.Referer = 'https://www.bilibili.com/'
    const res = await fetch(u, { signal, redirect: 'manual', headers })
    if (res.status >= 300 && res.status < 400 && res.headers.has('location')) {
      await res.body?.cancel()
      url = new URL(res.headers.get('location')!, u).href
      continue
    }
    if (
      res.ok &&
      (t.video
        ? /^(?:video\/mp4|application\/octet-stream)/i
        : /^(?:audio\/(?:mpeg|mp3|flac|x-flac|mp4|aac)|application\/octet-stream)/i
      ).test(res.headers.get('content-type') || '')
    ) {
      if (
        res.headers.get('content-type')?.includes('octet-stream') &&
        (!range || range.startsWith('bytes=0-'))
      )
        return detectMedia(res, !!t.video, range)
      if ((format || t.video) && res.headers.get('content-type')?.includes('octet-stream')) {
        const h = new Headers(res.headers)
        h.set(
          'content-type',
          t.video
            ? 'video/mp4'
            : format === 'flac'
              ? 'audio/flac'
              : format === 'm4a'
                ? 'audio/mp4'
                : 'audio/mpeg'
        )
        return new Response(res.body, { status: res.status, headers: h })
      }
      return res
    }
    await res.body?.cancel()
    if ([401, 402, 403, 451].includes(res.status)) {
      if (download) throw new NotAvailable()
      throw Error('HTTP ' + res.status)
    }
    break
  }
  throw Error('来源没有提供可用音频')
}
