import { validMediaRange } from './mediaResponse'
import { catalogueQuality } from './catalogueQuality'
import { canVerifyPlayback, playbackRestricted } from '../shared/access'
import { qiDirectory } from './qiDirectory'
import { fiveSingUrls, musicdlLinks, musicdlMedia } from './musicdl'
import { javaLinks, type JavaResolverReport } from './javaResolvers'
import { meAudio, audioFile, type AudioList } from './meAudio'
import { ncEapi, ncWeapi } from './neteaseApi'
import { isHiRes, netEaseLevel, type MediaQuality } from '../shared/quality'
import { forum, playerTrack } from './forum'
import { sourceLyrics, type SourceLyrics } from './sourceLyrics'
import { body, bodyBytes, json, credits, responseBytes } from './remote'
import { seconds } from './catalogue'
import {
  miguInfo,
  checkAccess,
  resolveMedia,
  mediaHost,
  directVideoHost,
  extraLyrics,
  NotAvailable,
  EmptyMediaLink,
  validatedUrl,
  type Purpose
} from './mediaSources'
import { alternateKeywords, matchSources, rankSources, sameRecording } from '../core/match'
import { songChannels, otherChannels } from '../shared/sources'
import { picture } from '../shared/picture'
import { mvBinding } from './mvBinding'
import { fiveSingSound } from './fiveSingApi'
import { ncSearch } from './searchApi'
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
function searchRows<T>(schema: z.ZodType<T>) {
  return z.array(z.unknown()).transform((rows) => {
    const valid = rows.flatMap((row) => {
      const parsed = schema.safeParse(row)
      return parsed.success ? [parsed.data] : []
    })
    if (rows.length && !valid.length) throw Error('schema')
    return valid
  })
}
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
    const qualities = new Map<string, number>()
    for (const song of rowsOf(obj(detail).songs)) {
      const id = String(song.id)
      if (!missing.has(id)) continue
      const tier = catalogueQuality('NC', song)
      if (tier !== undefined) qualities.set(id, tier)
      const cover = netEaseCover(song)
      if (cover) covers.set(id, cover)
    }
    for (const { remote } of tracks) {
      if (remote && qualities.has(String(remote.id))) remote.qualityType = qualities.get(String(remote.id))
      if (remote && !remote.albumThumbUrl) remote.albumThumbUrl = covers.get(String(remote.id)) || ''
    }
  } catch {
    // Artwork is optional. A detail timeout must not hide a playable result.
  }
}

// dl is the account's current download ceiling. downloadMaxbr by itself
// describes available encodings and can also be present on a paid recording.
function netEaseDownloadRates(song: Record<string, unknown>) {
  const p = obj(song.privilege)
  if (
    String(p.id) !== String(song.id) ||
    Number(p.st) !== 0 ||
    Number(p.fee) !== 0 ||
    Number(song.fee) !== 0 ||
    !(Number(p.dl) > 0)
  )
    return
  return rowsOf(p.chargeInfoList)
    .filter((r) => r.chargeType === 0 && Number(r.rate) > 0 && Number(r.rate) <= Number(p.dl))
    .map((r) => Number(r.rate))
}
export function decodeSongs(source: string, raw: unknown): Local[] {
  if (source === 'NC') {
    const result = z.object({ result: z.object({ songs: searchRows(nc).optional() }) }).parse(raw).result
    return (result.songs ?? []).map((t) =>
      make(source, {
        id: t.id,
        mvId: mvBinding('NC', t),
        fee: Number(t.fee) || 0,
        canDownload: t.canDownload,
        downloadRates: netEaseDownloadRates(t),
        qualityType: catalogueQuality('NC', t),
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
    .object({ data: z.object({ lists: searchRows(kg) }) })
    .parse(raw)
    .data.lists.map((t) => {
      const singers = kugouCredits(t)
      return make(source, {
        id: t.ID,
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
function make(
  source: string,
  s: {
    id: string
    hash?: string
    mvId?: string
    fee?: number
    privilege?: number
    canDownload?: unknown
    downloadRates?: number[]
    publicHash?: string
    qualityType?: number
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
  if (key === 'NC') return decodeSongs('NC', { result: await ncSearch(q, 1, page, signal) })
  const url =
    'https://songsearch.kugou.com/song_search_v2?keyword=' +
    s +
    '&page=' +
    page +
    '&pagesize=30&userid=0&clientver=&platform=WebFilter&filter=2&iscorrection=1&privilege_filter=0'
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
    if (e.vkeysCode != null)
      return en
        ? 'Vkeys returned ' + e.vkeysCode + '. QQ Music did not provide the full track.'
        : 'Vkeys 返回 ' + e.vkeysCode + '，QQ 音乐也未提供完整音频'
    if (e.detail === 'login')
      return en
        ? 'Sign in on the Li Zhi website to watch this video. Playback unchanged.'
        : '该视频需在李志官网登录后观看，原播放状态已保留'
    if (e.detail === 'protected')
      return en
        ? 'MissEvan provided a protected audio stream. Open the source page.'
        : '猫耳仅提供受保护的分段音轨，请在原站收听'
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
  const groups = await searchPages(keys, q, page, deadline, true, onFailure)
  signal.throwIfAborted()
  if (!groups.length) throw Error('在线服务暂时不可用，请稍后重试')
  if (source !== 'ALL') return groups[0]
  // ListUtil.joinAll in the Java client interleaves sources in registration order.
  const results = new Map<string, Local>()
  const lists = groups.filter(Boolean)
  for (let i = 0; i < Math.max(0, ...lists.map((list) => list.length)); i++)
    for (const list of lists) {
      const item = list[i]
      if (item && !results.has(item.id)) results.set(item.id, item)
    }
  return [...results.values()]
}
async function searchPages(
  keys: string[],
  q: string,
  page: number,
  deadline: AbortSignal,
  withCovers: boolean,
  onFailure?: (key: string, reason: string) => void
) {
  const groups: Local[][] = []
  let index = 0
  async function worker() {
    while (index < keys.length) {
      const i = index++,
        key = keys[i]
      try {
        deadline.throwIfAborted()
        groups[i] = await one(q, key, page, deadline)
        if (withCovers && key === 'NC') await completeNetEaseCovers(groups[i], deadline)
      } catch (e) {
        onFailure?.(key, serviceError(e, deadline.aborted))
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, keys.length) }, worker))
  return groups
}
// A switch probe has a short deadline shared by old resolvers, the provider
// and the additional address sources. Do not spend it all on the first layer.
const sourceCandidates = new WeakSet<Local>()
// 5sing and forum listings omit both album and duration. Never accept a title
// match alone. For a shortlisted recording, estimate the length from the
// constant-rate MP3 header and the CDN's validated full byte count.
async function measureDuration(track: Local, purpose: Purpose, signal: AbortSignal) {
  const response = await stream(track, 'bytes=0-16383', signal, 128000, purpose)
  const size = Number(response.headers.get('content-range')?.split('/')[1])
  if (response.status !== 206 || !Number.isSafeInteger(size) || size <= 0) {
    await response.body?.cancel()
    return
  }
  const data = await responseBytes(response, 16384)
  const { parseBuffer } = await import('music-metadata')
  const { format } = await parseBuffer(
    data,
    { size, mimeType: response.headers.get('content-type') || 'audio/mpeg' },
    { skipPostHeaders: true, skipCovers: true }
  )
  // Without a frame count the parser may only report the prefix duration.
  // Use the full size instead, and only when the sample has a constant rate.
  if (
    format.container === 'MPEG' &&
    format.codecProfile === 'CBR' &&
    format.bitrate &&
    Number.isFinite(format.bitrate) &&
    format.bitrate > 0
  )
    track.duration = (size * 8) / format.bitrate
  else if (format.container === 'FLAC' && format.duration && Number.isFinite(format.duration))
    track.duration = format.duration
}
// The chooser only needs a single page. Automatic playback and download
// consumers resume the generator when none of the ranked links worked.
export async function alternatives(t: Local, signal: AbortSignal, manual = false): Promise<Local[]> {
  for await (const choices of rankedAlternatives(t, signal, manual ? 'manual' : 'automatic'))
    return choices.slice(0, manual ? 12 : 5).map(({ t }) => t)
  return []
}
type SwitchMode = 'automatic' | 'manual' | 'download' | 'upgrade'
export async function* alternativeBatches(
  t: Local,
  signal: AbortSignal,
  mode: SwitchMode = 'automatic'
): AsyncGenerator<Local[], void> {
  for await (const ranked of rankedAlternatives(t, signal, mode)) {
    // Only automatic playback compares the delivered qualities of tied recordings.
    if (mode === 'manual' || mode === 'download') {
      yield ranked.map(({ t }) => t)
      continue
    }
    let start = 0
    for (let i = 1; i <= ranked.length; i++) {
      if (ranked[i]?.score === ranked[start].score) continue
      yield ranked.slice(start, i).map(({ t }) => t)
      start = i
    }
  }
}
async function* rankedAlternatives(t: Local, signal: AbortSignal, mode: SwitchMode) {
  const manual = mode === 'manual'
  if (t.video || !t.source || !t.title || (!t.artist && !manual)) return
  const targets = [...songChannels, 'ME'].filter((k) => k !== t.source)
  const tried = new Set<string>()
  const keywords = [t.title + ' ' + t.artist, mode === 'upgrade' ? '' : alternateKeywords(t)]
  for (const query of new Set(keywords)) {
    if (!query.trim()) continue
    signal.throwIfAborted()
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(4200)])
    // Matching alternate streams only needs track metadata.
    const hits = await searchPages(targets, query, 1, deadline, false)
    signal.throwIfAborted()
    const all = hits.flat()
    const shortlist = matchSources(
      t,
      all.filter((candidate) => {
        return (
          !tried.has(candidate.id) &&
          (mode !== 'upgrade' || sameRecording(t, candidate)) &&
          (!playbackRestricted(candidate) ||
            (mode !== 'download' &&
              canVerifyPlayback(candidate) &&
              (manual || sameRecording(t, candidate))))
        )
      }),
      { manual, pending: true }
    )
    const pending = shortlist
      .filter(
        (c) =>
          !c.duration &&
          c.remote?.id &&
          (c.source === 'MG' || (c.source === 'FS' && t.duration > 0 && !manual))
      )
      .slice(0, 3)
    await Promise.all(
      pending.map(async (c) => {
        if (c.source === 'FS') {
          return measureDuration(
            c,
            mode === 'download' ? 'download' : 'play',
            AbortSignal.any([signal, AbortSignal.timeout(3000)])
          ).catch(() => {})
        }
        const info = await miguInfo(
          String(c.remote!.id),
          AbortSignal.any([signal, AbortSignal.timeout(1600)])
        ).catch(() => null)
        const duration = seconds(info?.length)
        if (Number.isFinite(duration) && duration > 0) c.duration = duration
      })
    )
    signal.throwIfAborted()
    const fresh = (list: Local[]) =>
      rankSources(t, list, { manual }).filter(({ t: candidate }) => {
        if (tried.has(candidate.id)) return false
        tried.add(candidate.id)
        sourceCandidates.add(candidate)
        return true
      })
    const ranked = fresh(shortlist)
    if (ranked.length) yield ranked

    // A forum may just embed the same Kuwo/NetEase ID. Only check untried
    // recordings after the catalogue matches fail, never for downloads.
    if (mode !== 'automatic' || !(t.duration > 0)) continue
    const posts = shortlist
      .filter((c) => !c.duration && (c.source === 'HF' || c.source === 'GG'))
      .slice(0, 3)
    if (!posts.length) continue
    const known = new Set([...tried, ...all.map((c) => c.id)])
    const check = AbortSignal.any([signal, AbortSignal.timeout(2600)])
    await Promise.allSettled(
      posts.map(async (post) => {
        const info = await forum(post, check)
        if (!info.direct) {
          const target = playerTrack(post, info)
          if (!target || target.source === t.source || known.has(target.id)) return
          known.add(target.id)
        }
        await measureDuration(post, 'play', check)
      })
    )
    signal.throwIfAborted()
    const verified = fresh(posts.filter((post) => post.duration > 0))
    if (verified.length) yield verified
  }
}
export async function lyrics(t: Local, signal?: AbortSignal): Promise<SourceLyrics | undefined> {
  if (t.video) return
  const deadline = (ms = 6500) =>
    signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms)
  if (t.source === 'QI' && /^[a-z0-9_-]{1,120}$/i.test(String(t.remote?.id))) {
    const sig = deadline(),
      TSID = String(t.remote?.id)
    const response = await qiDirectory('song/info', { TSID }, sig)
    const entry = rowsOf(response.data).find((row) => String(row.TSID) === TSID)
    if (!entry || typeof entry.lyric !== 'string') return
    const url = URL.parse(entry.lyric)
    if (
      !url ||
      url.hostname !== 'static-qianqian.taihe.com' ||
      url.username ||
      url.password ||
      url.port ||
      !/^https?:$/.test(url.protocol)
    )
      return
    url.protocol = 'https:'
    const lyric = (await body(url.href, sig)).trim()
    if (lyric.length <= 4000000 && !/^\s*[<{]/.test(lyric) && /\[\d{1,3}:\d\d/.test(lyric))
      return sourceLyrics(lyric)
    return
  }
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
      return sourceLyrics(value)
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
    return info.lyrics ? sourceLyrics(info.lyrics) : undefined
  }
  if (t.source === 'QS' && /^\d{1,24}$/.test(String(t.remote?.id))) {
    const result = await request(
      'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + t.remote?.id + '&device_platform=web',
      deadline()
    )
    const text = field(result, 'lyric', 'content'),
      sub = field(result, 'lyric', 'translations', 'cn')
    if (typeof text === 'string' && text.length <= 4000000)
      return sourceLyrics(text, undefined, typeof sub === 'string' ? sub : undefined)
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
      if (typeof text === 'string' && text.length < 4000000) {
        const bytes = Buffer.from(text, 'base64')
        if (bytes.subarray(0, 4).toString('ascii') === 'krc1') return sourceLyrics(bytes, 'krc')
        return sourceLyrics(bytes)
      }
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
      .then((bytes) => sourceLyrics(bytes))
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
      return sourceLyrics(
        JSON.stringify({ lrclist: lines.map(({ time, lineLyric }) => ({ time, lineLyric })) }),
        'json'
      )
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
  const timed = r.yrc?.lyric
  const word = timed && /^\[\d+,\d+\].*\(\d+,\d+,\d+\)/m.test(timed)
  const main = word ? timed : r.lrc?.lyric?.trim() ? r.lrc.lyric : timed
  if (!main?.trim()) return
  const line = () =>
    sourceLyrics(r.lrc!.lyric!, undefined, r.tlyric?.lyric || undefined, r.romalrc?.lyric || undefined)
  if (!word && r.lrc?.lyric?.trim()) return line()
  const result = sourceLyrics(
    main,
    'yrc',
    r.ytlrc?.lyric || r.tlyric?.lyric || undefined,
    r.yromalrc?.lyric || r.romalrc?.lyric || undefined
  )
  return r.lrc?.lyric?.trim() ? result.catch(line) : result
}
type EnhancedAudio = 'Hi-Res' | 'Atmosphere' | 'Master'
const deliveredQuality = new WeakMap<Response, EnhancedAudio>()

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
  return [
    format,
    deliveredQuality.get(response),
    !t.video && t.duration > 0 && kbps > 0 && kbps < 30000 ? '≈' + kbps + ' kbps' : ''
  ]
    .filter(Boolean)
    .join(' · ')
}
async function detectMedia(response: Response, video: boolean, sniff: boolean) {
  if (!response.body) throw new NotAvailable()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  async function bufferPrefix(size: number) {
    while (bytes < size) {
      const r = await reader.read()
      if (r.done) break
      chunks.push(r.value)
      bytes += r.value.length
    }
    return Buffer.concat(chunks, Math.min(bytes, size))
  }
  try {
    const start = await bufferPrefix(12)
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
    // Some CDNs return a login document with a successful audio/video MIME.
    // Inspect the initial bytes before the player hands off its current track.
    if (!bytes || (sniff && !mime) || /^[\s\uFEFF]*(?:[<{\[]|#EXTM3U)/i.test(start.toString('utf8')))
      throw new NotAvailable()
    const headers = new Headers(response.headers)
    if (mime && (sniff || mime === 'audio/flac')) headers.set('content-type', mime)
    // Read the packed sample rate and bit depth only for a FLAC STREAMINFO block.
    const streamInfo =
      mime === 'audio/flac' && start.length >= 8 && (start[4] & 127) === 0 && start.readUIntBE(5, 3) === 34
        ? await bufferPrefix(22)
        : undefined
    const result = new Response(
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
    if (streamInfo?.length === 22) {
      const fields = streamInfo.readUInt32BE(18)
      if (isHiRes(((fields >>> 4) & 31) + 1, fields >>> 12)) deliveredQuality.set(result, 'Hi-Res')
    }
    return result
  } catch (e) {
    await reader.cancel()
    throw e
  }
}
type Link = {
  playlist?: AudioList
  url: string
  format: string
  via?: string
  backups?: string[]
  musicdl?: boolean
  enhancement?: EnhancedAudio
}
const resolvedSources = new WeakMap<Response, string>()
export const deliveredSource = (t: Local, r: Response) => resolvedSources.get(r) || t.source
async function playbackTarget(
  t: Local,
  signal: AbortSignal,
  purpose: Purpose
): Promise<{ track: Local; direct?: string }> {
  if (t.source === 'HF' || t.source === 'GG') {
    const info = await forum(t, signal, purpose === 'download')
    if (purpose === 'download' && info.forbidDownload) throw new NotAvailable()
    if (info.direct) return { track: t, direct: validatedUrl(info.direct) }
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
    return { track: target }
  }
  return { track: t }
}

async function resolveLink(
  t: Local,
  signal: AbortSignal,
  requested: MediaQuality,
  purpose: Purpose
): Promise<Link> {
  const quality = typeof requested === 'number' ? requested : 999000
  const backups: string[] = []
  let enhancement: EnhancedAudio | undefined
  let url: string,
    format = ''
  const id = String(t.remote?.id)
  if (
    t.video &&
    !['NC', 'KG', 'QQ', 'KW', 'BI', 'HK', 'FA', 'FS', 'LZ', 'QI', 'YY'].includes(t.source || '')
  )
    throw new NotAvailable()
  if (t.source === 'NC' && t.video) {
    if (!/^[\w-]{1,120}$/.test(id)) throw new NotAvailable()
    const resolution = String(quality >= 1080 ? 1080 : quality >= 720 ? 720 : quality >= 480 ? 480 : 240)
    const kind = Number(t.remote?.videoType ?? t.remote?.type)
    const mlog = t.remote?.mlogId || (kind === 2 ? id : undefined)
    if (mlog && !/^[\w-]{1,120}$/.test(String(mlog))) throw new NotAvailable()
    const videoId = mlog
      ? String((await ncWeapi('mlog/video/convert/id', { mlogId: String(mlog) }, signal)).data || '')
      : id
    if (!/^[\w-]{1,120}$/.test(videoId)) throw new NotAvailable()
    const clip = !!mlog || kind === 1 || !/^\d+$/.test(videoId)
    const reply = clip
      ? await ncWeapi('cloudvideo/playurl', { ids: "['" + videoId + "']", resolution }, signal)
      : await ncWeapi('song/enhance/play/mv/url', { id: videoId, r: resolution }, signal)
    const entry = clip
      ? rowsOf(reply.urls).find((row) => !row.id || String(row.id) === videoId) || {}
      : obj(reply.data)
    if (entry.id != null && String(entry.id) !== videoId) throw new NotAvailable()
    checkAccess(entry, purpose)
    if (entry.freeTrialInfo || entry.trialInfo || Number(entry.fee) || Number(entry.isPayPlay))
      throw new NotAvailable()
    if (entry.url) url = validatedUrl(entry.url)
    else {
      if (clip || (entry.code != null && Number(entry.code) !== 200)) throw new NotAvailable()
      const data = obj(await request('https://music.163.com/api/mv/detail?id=' + id + '&type=mp4', signal))
      checkAccess(obj(data.data), purpose)
      const links = obj(obj(data.data).brs)
      const key = Object.keys(links)
        .filter((n) => Number(n) <= quality)
        .sort((a, b) => Number(b) - Number(a))[0]
      if (!key || typeof links[key] !== 'string') throw Error('没有可用画质')
      url = validatedUrl(links[key])
    }
  } else if (t.source === 'XM' && /^\d+$/.test(id)) {
    const data = await request('https://www.ximalaya.com/revision/play/v1/audio?ptype=1&id=' + id, signal)
    const info = obj(obj(data).data)
    if (info.trackId != null && String(info.trackId) !== id) throw new NotAvailable()
    if (obj(data).ret != null && Number(obj(data).ret) !== 200) throw new NotAvailable()
    checkAccess(info, purpose)
    if (Number(info.payType) || Number(info.isPaid) || Number(info.trial) || Number(info.isFreePart))
      throw new NotAvailable()
    url = validatedUrl(info.src)
  } else if (t.source === 'ME' && !t.video) {
    return meAudio(t, quality, purpose, signal)
  } else if (t.source === 'FS' && !t.video && /^[a-z]+_\d+$/i.test(id)) {
    const [kind, key] = id.split('_')
    const reply = await fiveSingSound(kind, key, signal)
    if (reply.success === false || (reply.code != null && ![0, 200, 1000].includes(Number(reply.code))))
      throw new NotAvailable()
    checkAccess(reply, purpose)
    const data = obj(reply.data)
    checkAccess(data, purpose)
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
    const choices = fiveSingUrls(data, quality)
    const primary = choices.find(Boolean)
    if (!primary) throw new EmptyMediaLink()
    url = validatedUrl(primary)
    for (const raw of choices) {
      if (!raw || raw === primary) continue
      const mirror = URL.parse(String(raw).replace(/^http:/, 'https:'))
      if (mirror && musicdlMedia('FS', mirror) && !backups.includes(mirror.href)) backups.push(mirror.href)
    }
  } else if (
    t.source === 'FA' &&
    !t.video &&
    /^https:\/\/(?:(?:www|67373)\.)?chatcyf\.com\/[\w%./-]+\.mp3$/i.test(String(t.remote?.url))
  ) {
    url = String(t.remote?.url)
  } else if (t.source === 'NC' && /^\d+$/.test(String(t.remote?.id))) {
    const sid = String(t.remote?.id)
    const reply = await ncEapi(
      '/api/song/enhance/player/url/v1',
      { ids: "['" + sid + "']", level: netEaseLevel(requested), encodeType: 'flac', immerseType: 'c51' },
      signal
    )
    const details = obj(rowsOf(reply.data)[0])
    checkAccess(details, purpose)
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
    if (details.trialInfo || Number(details.is_pay)) throw new NotAvailable()
    if (
      item?.code === 200 &&
      !item.url &&
      !item.freeTrialInfo &&
      !Number(item.isTrial) &&
      !Number(details.fee) &&
      (item.id == null || item.id === sid)
    )
      throw new EmptyMediaLink()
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
    // Use only the level returned by the provider. It can differ from requested.
    if (details.level === 'sky') enhancement = 'Atmosphere'
    if (details.level === 'jymaster') enhancement = 'Master'
    if (details.level === 'hires' && format === 'flac') enhancement = 'Hi-Res'
    url = validatedUrl(item.url)
  } else url = await resolveMedia(t, signal, requested, purpose, backups)
  if (!format && !t.video)
    format =
      URL.parse(url)
        ?.pathname.match(/\.(mp3|m4a|flac)$/i)?.[1]
        .toLowerCase() || ''
  return { url, format, backups, enhancement }
}

// An LX or Java resolver may silently downgrade a lossless request. Keep its
// working stream until the provider has actually delivered a better one.
export async function preferLosslessStream<T extends { response: Response }>(
  initial: T,
  quality: MediaQuality,
  signal: AbortSignal,
  alternative: (probe: AbortSignal) => Promise<T>
): Promise<T> {
  const full = (value: T) => /^audio\/(?:x-)?flac\b/i.test(value.response.headers.get('content-type') || '')
  if ((typeof quality === 'number' && quality < 999000) || full(initial)) return initial
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), 3200)
  try {
    const other = await alternative(AbortSignal.any([signal, deadline.signal]))
    const useOther = full(other)
    void (useOther ? initial : other).response.body?.cancel().catch(() => {})
    return useOther ? other : initial
  } catch {
    signal.throwIfAborted()
    return initial
  } finally {
    clearTimeout(timer)
  }
}

// Reuse only between playback probes, seeks and the media element. Downloads always start fresh.
const recent = new WeakMap<
  Local,
  { link: Link; quality: MediaQuality; until: number; javaResolvers: boolean }
>()
export async function stream(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  quality: MediaQuality = 128000,
  purpose: Purpose = 'play',
  reuse = false,
  javaResolvers = false
) {
  signal.throwIfAborted()
  checkAccess(t.remote || {}, purpose)
  if (
    (t.source === 'XM' && Number(t.remote?.isPaid)) ||
    (t.source === 'ME' && purpose === 'download' && Number(t.remote?.download) === 0)
  )
    throw new NotAvailable()
  const remember = reuse && purpose === 'play'
  const cached = remember ? recent.get(t) : undefined
  if (
    cached &&
    cached.javaResolvers === javaResolvers &&
    cached.quality === quality &&
    cached.until > Date.now()
  ) {
    try {
      return await openMedia(t, range, signal, cached.link)
    } catch (e) {
      signal.throwIfAborted()
      recent.delete(t)
      if (e instanceof NotAvailable) throw e
    }
  }
  const { track, direct } = await playbackTarget(t, signal, purpose)
  const via = track === t ? undefined : track.source
  const report: JavaResolverReport = {}
  const native = async (probe: AbortSignal) => {
    const link: Link = direct
      ? { url: direct, format: '' }
      : await resolveLink(track, probe, quality, purpose)
    if (via) link.via = via
    return { link, response: await openMedia(t, range, probe, link, purpose === 'download') }
  }
  function accept({ link, response }: { link: Link; response: Response }) {
    if (remember) recent.set(t, { link, quality, javaResolvers, until: Date.now() + 60000 })
    return response
  }
  if (javaResolvers && !direct) {
    const javaBudget = sourceCandidates.has(t) && purpose === 'play' ? 950 : undefined
    for await (const url of javaLinks(track, quality, purpose, signal, report, javaBudget)) {
      const link: Link = { url, format: '', via }
      try {
        const response = await openMedia(t, range, signal, link, purpose === 'download')
        const initial = { link, response }
        return accept(
          purpose === 'play' ? await preferLosslessStream(initial, quality, signal, native) : initial
        )
      } catch (e) {
        signal.throwIfAborted()
        if (
          e instanceof NotAvailable ||
          (e instanceof Error && /HTTP (401|402|403|429|451)/.test(e.message))
        )
          throw e
      }
    }
  }
  try {
    return accept(await native(signal))
  } catch (error) {
    signal.throwIfAborted()
    // Only recover from a missing address, stale CDN or transport failure. A
    // provider refusal or a trial must not become a request to another service.
    const retryable =
      error instanceof EmptyMediaLink ||
      (!(error instanceof NotAvailable) &&
        error instanceof Error &&
        !/^(?:schema|HTTP) (?:401|402|403|405|412|429|451)$/.test(error.message) &&
        ['offline', 'network', 'timeout', 'format'].includes(serviceError(error)))
    if (retryable && !direct && !t.video && !t.path) {
      for await (const url of musicdlLinks(
        track,
        quality,
        purpose,
        signal,
        javaResolvers,
        sourceCandidates.has(t)
      )) {
        const link: Link = { url, format: '', via, musicdl: true }
        try {
          const response = await openMedia(t, range, signal, link, purpose === 'download')
          return accept({ link, response })
        } catch (failure) {
          signal.throwIfAborted()
          if (failure instanceof NotAvailable || ['limited', 'restricted'].includes(serviceError(failure)))
            throw failure
        }
      }
    }
    if (purpose === 'play' && report.vkeysCode != null && error instanceof NotAvailable)
      throw new NotAvailable(error.detail, report.vkeysCode)
    throw error
  }
}
async function openMedia(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  link: Link,
  download = false
) {
  if (link.playlist) return audioFile(link.playlist, range, signal, download)
  const urls = [link.url, ...(link.backups || [])]
  for (const [index, url] of urls.entries()) {
    signal.throwIfAborted()
    try {
      const response = await fetchMedia(
        link.via || t.source || '',
        t,
        range,
        signal,
        { ...link, url },
        download
      )
      if (link.via) resolvedSources.set(response, link.via)
      // Keep confirmed badges on subsequent byte-range seeks.
      link.enhancement ??= deliveredQuality.get(response)
      if (link.enhancement) deliveredQuality.set(response, link.enhancement)
      // Keep subsequent seeks on the working mirror for this short-lived playback link.
      if (index > 0) {
        link.url = url
        link.backups = urls.filter((candidate) => candidate !== url)
      }
      return response
    } catch (e) {
      signal.throwIfAborted()
      const retryable =
        e instanceof Error &&
        (/^HTTP (404|408|410|500|502|503|504)$/.test(e.message) ||
          /^(ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ERR_TLS_CERT_ALTNAME_INVALID|UND_ERR_(CONNECT_TIMEOUT|SOCKET|HEADERS_TIMEOUT))$/.test(
            String(obj(e.cause).code)
          ))
      if (!retryable || index === urls.length - 1) throw e
    }
  }
  throw new NotAvailable()
}
async function fetchMedia(
  provider: string,
  t: Local,
  range: string | null,
  signal: AbortSignal,
  { url, format, musicdl }: Link,
  download = false
) {
  for (let i = 0; i < 4; i++) {
    const u = new URL(url)
    const direct = i === 0 && !!t.video && directVideoHost(provider, u)
    if (!direct && !mediaHost(provider, u)) break
    if (musicdl && !musicdlMedia(provider, u)) throw new NotAvailable()
    const headers: Record<string, string> = range ? { Range: range } : {}
    if (provider === 'BI') headers.Referer = 'https://www.bilibili.com/'
    if (provider === 'LZ' && u.hostname === 'media.tinglizhi.com') {
      headers.Referer = 'https://www.lizhinb.com/'
      headers.Origin = 'https://www.lizhinb.com'
    }
    const res = await fetch(u, {
      signal,
      redirect: direct ? 'error' : 'manual',
      credentials: 'omit',
      headers
    })
    if (res.status >= 300 && res.status < 400 && res.headers.has('location')) {
      await res.body?.cancel()
      if (direct) throw new NotAvailable()
      url = new URL(res.headers.get('location')!, u).href
      continue
    }
    if (
      (res.status === 200 || res.status === 206) &&
      (t.video
        ? /^(?:video\/mp4|application\/octet-stream)(?:\s*;|$)/i
        : /^(?:audio\/(?:mpeg|mp3|flac|x-flac|mp4|aac)|application\/octet-stream)(?:\s*;|$)/i
      ).test(res.headers.get('content-type') || '')
    ) {
      // Downloads without a Range are validated by the transfer manager,
      // which records partial files as interrupted and retries from byte zero.
      if ((range || !download) && !validMediaRange(res, range)) {
        await res.body?.cancel()
        throw Error('incomplete')
      }
      if (musicdl && t.duration > 0) {
        const size = Number(
          res.status === 206
            ? res.headers.get('content-range')?.split('/')[1]
            : res.headers.get('content-length')
        )
        // A very short error jingle is still valid audio. Require a plausible
        // full-track size when the CDN reports it, even on a 1 KiB seek probe.
        if (size > 0 && size < t.duration * 3000) {
          await res.body?.cancel()
          throw Error('incomplete')
        }
      }
      const binary = /^application\/octet-stream/i.test(res.headers.get('content-type') || '')
      const fromStart = res.status === 200 || /^bytes 0-/i.test(res.headers.get('content-range') || '')
      if (fromStart && (direct || binary || !download || musicdl))
        return detectMedia(res, !!t.video, direct || binary || !!musicdl)
      if ((format || t.video) && binary) {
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
    if ([404, 408, 410, 429, 500, 502, 503, 504].includes(res.status)) throw Error('HTTP ' + res.status)
    if ([401, 402, 403, 451].includes(res.status)) {
      if (download) throw new NotAvailable()
      throw Error('HTTP ' + res.status)
    }
    break
  }
  throw Error('来源没有提供可用音频')
}
