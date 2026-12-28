import { setTimeout as delay } from 'node:timers/promises'
import { bindFiveSing, takeFiveSing } from './media/fiveSingUpgrade'
import { sameDownloadFile } from './media/downloadAccess'
import {
  checkCatalogue,
  checkMediaPath,
  mediaHost,
  NotAvailable,
  EmptyMediaLink,
  directVideoHost,
  type Purpose
} from './media/mediaPolicy'
import { miguInfo } from './catalogue/miguInfo'
import { seconds } from './catalogue/catalogue'
import type { Link } from './sources/contract'
import { detectMedia, prefixDuration, qualityLabel, rememberDelivery } from './media/mediaInspection'
import { sourceAdapter } from './sources/registry'
import { listener } from './integrations/sourceAccount'
import { checkEmbeddedRecording, ggRecording } from './sources/forumPlayback'
import { programOnly, sourceManifest, songChannels } from '../shared/sources'
import { isXmLive } from '../shared/ximalaya'
import { downloadMirror, PlaybackHttpError, renditionChecksums, strongTag, validMediaRange } from './media/mediaResponse'
import { playbackRestricted, deniesDownload, hasPlaybackBlock } from '../shared/access'
import { musicdlLinks, musicdlMedia } from './integrations/musicdl'
import { javaLinks, netEaseFileId, type JavaResolverReport } from './integrations/javaResolvers'
import { audioFile } from './media/meAudio'
import {
  audioLevels,
  qualityMarks,
  streamTier,
  type AudioLevel,
  type MediaQuality
} from '../shared/quality'
import { forum, playerTrack } from './catalogue/forum'
import { type SourceLyrics } from './lyrics/sourceLyrics'
import { responseBytes } from './media/remote'
import { resolveMedia } from './media/mediaSources'
import {
  alternateKeywords,
  matchSources,
  rankSources,
  sameRecording,
  sameRecordingCredits
} from '../core/match'
import { querySource, obj } from './providers'
import { z } from 'zod'
import { type Local } from '../shared/model'

export { qualityLabel }

export function decodeSongs(source: string, raw: unknown): Local[] {
  const decode = sourceAdapter(source)?.decode
  if (!decode) throw Error('source')
  return decode(raw)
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
  if (message === 'HF maintenance') return 'hfMaintenance'
  if (/HTTP (401|402|403|412|451)|restricted|schema (-352|-412|22001)/.test(message)) return 'restricted'
  if (/HTTP 429|schema 2001/.test(message)) return 'limited'
  if (/HTTP 4(04|10)/.test(message)) return 'offline'
  if (e instanceof SyntaxError || e instanceof z.ZodError || /^schema/.test(message)) return 'format'
  return 'network'
}
export function catalogueIssue(source: string, error: unknown, timedOut = false) {
  if (source === 'YY' && !timedOut && error instanceof Error) {
    if (error.message === 'YY website') return 'yyWebsite'
    if (error.message === 'restricted YY 1102') return 'yyProtocol'
    if ((error.cause as NodeJS.ErrnoException)?.code === 'ENOTFOUND') return 'yyDns'
  }
  return serviceError(error, timedOut)
}
export function mediaIssue(e: unknown, en: boolean, timedOut = false) {
  if (e instanceof NotAvailable) {
    if (e.detail === 'preview')
      return en ? 'The source only provided a preview. Full playback and download are unavailable.'
        : '音源仅提供试听片段，无法完整播放或下载'
    if (e.vkeysCode != null)
      return en
        ? 'Vkeys returned ' + e.vkeysCode + '. QQ Music did not provide the full track.'
        : 'Vkeys 返回 ' + e.vkeysCode + '，QQ 音乐也未提供完整音频'
    if (e.detail === 'region')
      return en ? 'Kuwo restricts this track in the current region' : '酷我限制了当前地区对该曲目的访问'
    if (e.detail === 'qq-address')
      return en ? 'QQ Music did not issue a track URL (104003)' : 'QQ 音乐未提供该录音的地址（104003）'
    if (e.detail === 'migu-member')
      return en
        ? 'Migu requires a membership for the full recording.'
        : '咪咕音乐要求会员权限，当前无法获取完整歌曲'
    if (e.detail === 'migu-segment')
      return en ? 'A Migu MV segment is missing. Please retry later.' : '咪咕 MV 分段暂时缺失，请稍后重试'
    if (e.detail === 'migu-login')
      return en ? 'Migu requires sign-in for this quality.' : '咪咕音乐要求登录后才能获取此档音质或画质'
    if (e.detail === 'yy-quality')
      return en
        ? 'YinYueTai has no full video within the selected resolution limit.'
        : '音悦台没有符合当前画质上限的完整视频'
    if (e.detail === 'yy-missing')
      return en ? 'YinYueTai returned no video for this ID.' : '音悦台未返回这个编号的视频详情'
    if (e.detail === 'video-address')
      return en ? 'The source returned no MP4 address for this video' : '来源未返回该 MV 的 MP4 地址'
    if (e.detail === 'audio-download')
      return en ? 'This source does not offer a full download' : '当前来源未开放完整歌曲下载'
    if (e.detail === 'nc-mv-play-only')
      return en
        ? 'NetEase Music allows playback only for this MV in the current session.'
        : '网易云音乐当前仅允许播放此 MV，未开放下载'
    if (e.detail === 'video-download')
      return en ? 'The source does not allow this video to be downloaded.' : '来源未开放该视频的下载权限'
    if (e.detail === 'login')
      return en
        ? 'Sign in on the Li Zhi website to watch this video. Playback unchanged.'
        : '该视频需在李志官网登录后观看，原播放状态已保留'
    if (e.detail === 'programme-access')
      return en
        ? 'This episode requires authorization. Check access on the source site.'
        : '本期节目需要授权，请到原站确认收听权限'
    if (e.detail === 'podcast')
      return en
        ? 'This episode is missing from the public podcast feed. Listen on Ximalaya.'
        : '公开订阅中没有该期完整音频，请到喜马拉雅收听'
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
  if (issue === 'hfMaintenance')
    return en ? 'HiFiTi is under maintenance. Try again later.' : 'HiFiTi 正在维护，请稍后重试'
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
  // 沿用 Java 客户端 ListUtil.joinAll 的来源注册顺序交错合并。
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
        groups[i] = await querySource(key, q, page, deadline)
        if (withCovers) await sourceAdapter(key)?.enrich?.(groups[i], deadline)
      } catch (e) {
        onFailure?.(key, catalogueIssue(key, e, deadline.aborted))
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, keys.length) }, worker))
  return groups
}
// 切换探测时限较短，旧解析器、来源及其他地址服务共享预算，避免首层耗尽时间。
const sourceCandidates = new WeakSet<Local>()
// 5sing 和论坛列表缺少专辑及时长，不能只按标题匹配。入围录音按恒定码率 MP3 文件头和 CDN 核验的完整字节数估算时长。
async function measureDuration(track: Local, purpose: Purpose, signal: AbortSignal) {
  const response = await stream(track, 'bytes=0-16383', signal, 128000, purpose)
  const size = Number(response.headers.get('content-range')?.split('/')[1])
  if (track.duration > 0 || response.status !== 206 || !Number.isSafeInteger(size) || size <= 0) {
    await response.body?.cancel()
    return
  }
  const data = await responseBytes(response, 16384)
  const length = await prefixDuration(data, size, response.headers.get('content-type') || 'audio/mpeg')
  if (length) track.duration = length
}
// 选择器只需一页，自动播放和下载在已排序链接均失败后再继续迭代。
export async function alternatives(t: Local, signal: AbortSignal, manual = false): Promise<Local[]> {
  for await (const choices of rankedAlternatives(t, signal, manual ? 'manual' : 'automatic')) {
    if (choices.length) return choices.slice(0, manual ? 12 : 5).map(({ t }) => t)
  }
  return []
}
type SwitchMode = 'automatic' | 'manual' | 'download' | 'upgrade'
export async function* alternativeBatches(
  t: Local,
  signal: AbortSignal,
  mode: SwitchMode = 'automatic'
): AsyncGenerator<Local[], void> {
  for await (const ranked of rankedAlternatives(t, signal, mode)) {
    // 下载在传输管理器内比较符合资格的录音。
    if (mode === 'manual' || mode === 'download') {
      yield ranked.map(({ t }) => t)
      continue
    }
    // 时间戳取整可造成微小分差，同一录音的已确认副本均须按实际交付效果比较。
    const exact: Local[] = []
    const remaining: typeof ranked = []
    for (const row of ranked) {
      if (sameRecording(t, row.t)) exact.push(row.t)
      else remaining.push(row)
    }
    if (exact.length) yield exact
    let start = 0
    for (let i = 1; i <= remaining.length; i++) {
      if (remaining[i]?.score === remaining[start].score) continue
      yield remaining.slice(start, i).map(({ t }) => t)
      start = i
    }
  }
}
async function* rankedAlternatives(t: Local, signal: AbortSignal, mode: SwitchMode) {
  const manual = mode === 'manual'
  if (t.video || !t.source || !t.title || (!t.artist && !manual) || (mode === 'automatic' && isXmLive(t))) return
  const fallback = mode === 'automatic' || mode === 'download'
  // 节目也可能是歌曲，仅当可独立验证发行版本和时长时才搜索歌曲目录。
  const episode = fallback && sourceManifest(t.source)?.group === 'program'
  const catalogues = episode ? [...programOnly] : [...songChannels, 'ME']
  if (episode && t.album?.trim() && t.duration > 0) {
    if (mode === 'download') catalogues.push(...songChannels)
    else catalogues.unshift(...songChannels)
  }
  const targets = catalogues.filter((k) => k !== t.source && sourceManifest(k))
  const tried = new Set<string>()
  const keywords = [t.title + ' ' + t.artist, mode === 'upgrade' ? '' : alternateKeywords(t)]
  // 部分目录按标题能精确命中，追加艺人反而无结果。首批失败后才补查，艺人与版本检查不变。
  if (fallback && t.duration > 0 && t.title.trim().length >= 2) keywords.push(t.title)
  for (const query of new Set(keywords)) {
    if (!query.trim()) continue
    signal.throwIfAborted()
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(4200)])
    // 匹配备选流只需曲目元数据。
    const hits = await searchPages(targets, query, 1, deadline, false)
    signal.throwIfAborted()
    const all = hits.flat()
    const shortlist = matchSources(
      t,
      all.filter((candidate) => {
        return (
          !tried.has(candidate.id) &&
          (mode !== 'upgrade' ||
            sameRecording(t, candidate) ||
            (!candidate.duration &&
              (candidate.source === 'MG' || candidate.source === 'FS') &&
              sameRecordingCredits(t, candidate))) &&
          !playbackRestricted(candidate)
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
        if (info?.copyrightId) sourceAdapter(c.source)?.completeTrack?.(c, info)
        else {
          const duration = seconds(info?.length)
          if (Number.isFinite(duration) && duration > 0) c.remote!.duration = c.duration = duration
        }
      })
    )
    signal.throwIfAborted()
    const fresh = (list: Local[]) =>
      rankSources(t, list, { manual }).filter(({ t: candidate }) => {
        if (tried.has(candidate.id)) return false
        if (
          episode && mode === 'automatic' &&
          sourceManifest(candidate.source)?.group !== 'program' && !sameRecording(t, candidate)
        )
          return false
        tried.add(candidate.id)
        sourceCandidates.add(candidate)
        return true
      })
    const ranked = fresh(mode === 'upgrade' ? shortlist.filter((c) => sameRecording(t, c)) : shortlist)
    if (ranked.length) yield ranked

    // 论坛可能只是嵌入同一酷我或网易云 ID，仅在目录匹配失败后检查未尝试的录音，下载禁用。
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

  // 汽水两次标题搜索都可能漏掉匹配的千千录音，均失败后才查发行信息。文件被拒时禁止再查，也不能放宽身份核验。
  if (!fallback || t.source !== 'QI' || !t.album?.trim() || !t.duration) return
  const soda = sourceAdapter('QS')
  if (!soda?.searchCandidates) return
  const budget = AbortSignal.any([signal, AbortSignal.timeout(6000)])
  const eligible = (item: Local) => (mode !== 'download' || !item.noDownload) && !playbackRestricted(item)
  for (const q of new Set([t.title + ' ' + t.album, t.artist + ' ' + t.album])) {
    signal.throwIfAborted()
    if (keywords.includes(q) || q.length > 120 || budget.aborted) continue
    const page = await soda.searchCandidates(q, budget).catch(() => undefined)
    signal.throwIfAborted()
    if (!page || budget.aborted) return
    const candidates = matchSources(t, page)
      .filter((item) => item.source === 'QS' && eligible(item) && !tried.has(item.id))
      .slice(0, 3)
    if (!candidates.length) continue
    await soda.enrich?.(candidates, budget).catch(() => undefined)
    signal.throwIfAborted()
    const exact = rankSources(
      t,
      candidates.filter((item) => sameRecording(t, item) && eligible(item))
    )
    if (exact.length) {
      for (const row of exact) sourceCandidates.add(row.t)
      if (process.env.LIGHTMUSIC_TAG_TEST === '1') console.error('LM_CHECK qi.album')
      yield exact
      return
    }
  }
}
export async function lyrics(t: Local, signal?: AbortSignal): Promise<SourceLyrics | undefined> {
  if (t.video) return

  const adapter = sourceAdapter(t.source)
  const resolve = adapter?.lyrics
  if (!resolve) return
  const timeout = AbortSignal.timeout(adapter.lyricTimeout ?? 6500)
  return resolve(t, signal ? AbortSignal.any([signal, timeout]) : timeout)
}
const resolvedSources = new WeakMap<Response, string>()
const biliDeliveries = new WeakMap<Response, NonNullable<Link['biliDelivery']>>()
export const biliDelivery = (r: Response) => biliDeliveries.get(r)
export const deliveredSource = (t: Local, r: Response) => resolvedSources.get(r) || t.source
async function resolveLink(
  t: Local,
  signal: AbortSignal,
  requested: MediaQuality,
  purpose: Purpose
): Promise<Link> {
  const quality = typeof requested === 'number' ? requested : 999000
  const backups: string[] = []

  const adapter = sourceAdapter(t.source)
  if (!adapter || (t.video && !sourceManifest(t.source)?.video)) throw new NotAvailable()
  let fileChecksum: string | undefined
  const confirmChecksum = (value: unknown) => {
    if (purpose === 'download' && typeof value === 'string' && /^[a-f0-9]{32}$/i.test(value))
      fileChecksum = value.toLowerCase()
  }
  let recording: Link['recording']
  const confirmRecording = (seconds: number, ...decisions: Record<string, unknown>[]) => {
    if (
      !t.source ||
      !t.remote?.id ||
      t.video ||
      t.path ||
      t.restricted ||
      t.remote.suggestion ||
      !Number.isFinite(seconds) ||
      seconds <= 0 ||
      (t.duration > 0 && Math.abs(t.duration - seconds) > 3) ||
      decisions.some(
        (d) =>
          deniesDownload(d) ||
          hasPlaybackBlock(d) ||
          d.freeTrialInfo ||
          d.trialInfo ||
          Number(d.is_pay) ||
          Number(d.pay_type) ||
          Number(d.is_free_part)
      )
    )
      return
    recording = { source: t.source, id: String(t.remote.id), seconds }
  }
  const custom = await adapter.link?.({
    song: t,
    id: String(t.remote?.id),
    signal,
    requested,
    quality,
    enhanced: typeof requested === 'string',
    purpose,
    backups,
    confirmRecording,
    confirmChecksum
  })
  const link: Link = custom ?? {
    url: await resolveMedia(t, signal, requested, purpose, backups, confirmRecording, confirmChecksum),
    format: '',
    backups
  }
  if (recording) link.recording = recording
  if (fileChecksum) link.fileChecksum = fileChecksum
  if (!link.format && !t.video)
    link.format =
      URL.parse(link.url)
        ?.pathname.match(/.(mp3|m4a|flac)$/i)?.[1]
        .toLowerCase() || ''
  return link
}

// LX 或 Java 解析器可能静默降低无损请求的音质，来源实际交付更好版本前保留可用流。
export async function preferLosslessStream<T extends { response: Response }>(
  initial: T,
  quality: MediaQuality,
  signal: AbortSignal,
  alternative: (probe: AbortSignal) => Promise<T>,
  track?: Local,
  download = false
): Promise<T> {
  const full = (value: T) => /^audio\/(?:x-)?flac\b/i.test(value.response.headers.get('content-type') || '')
  const rank = (value: T) => {
    const tier = track && streamTier(qualityLabel(track, value.response))
    return tier ? qualityMarks.indexOf(tier) : full(value) ? 3 : -1
  }
  const wanted = audioLevels.indexOf(quality as AudioLevel)
  const initialRank = rank(initial)
  if (wanted <= 0 || initialRank >= wanted || (wanted < 3 && initialRank < 0)) return initial
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), 3200)
  try {
    const other = await alternative(AbortSignal.any([signal, deadline.signal]))
    if (signal.aborted || deadline.signal.aborted) {
      void other.response.body?.cancel().catch(() => {})
      signal.throwIfAborted()
      return initial
    }
    const useOther = rank(other) > initialRank && (initialRank >= 0 || full(other))
    void (useOther ? initial : other).response.body?.cancel().catch(() => {})
    return useOther ? other : initial
  } catch (error) {
    if (signal.aborted || (download && error instanceof NotAvailable && error.detail !== 'unavailable')) {
      void initial.response.body?.cancel().catch(() => {})
      signal.throwIfAborted()
      throw error
    }
    return initial
  } finally {
    clearTimeout(timer)
  }
}

// 下载可针对同一曲目和档位的已验证音频链接另开请求，禁止共享响应体、范围和读取器。
const recent = new WeakMap<
  Local,
  Map<MediaQuality, { link: Link; until: number; javaResolvers: boolean }>
>()
// 短暂停后延续已授权下载的 HTTP 传输，地址禁止与播放、其他任务或档位共用。
const activeFiles = new WeakMap<
  object,
  { id: string; quality: MediaQuality; tag: string; until: number; url: string }
>()
export async function stream(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  quality: MediaQuality = 128000,
  purpose: Purpose = 'play',
  reuse = false,
  javaResolvers = false,
  ifRange?: string,
  transfer?: object,
  upgradeFrom?: object
) {
  signal.throwIfAborted()
  const adapter = sourceAdapter(t.source)
  if (!adapter) throw new NotAvailable()
  const viewer = listener(t.source)
  if (viewer) {
    signal = AbortSignal.any([signal, viewer.client.signal])
    signal.throwIfAborted()
    javaResolvers = false
    if (adapter.account?.revalidate && !t.path)
      t = await adapter.account.revalidate({ ...viewer.client, signal }, t, purpose)
  }
  checkCatalogue(t, purpose)
  const remember = !viewer && reuse && purpose === 'play'
  const open = (link: Link, probe = signal) =>
    openMedia(t, range, probe, link, purpose === 'download', ifRange)
  const session =
    transfer && purpose === 'download' && t.source === 'FS' && !t.video && !t.path ? transfer : undefined
  const rememberFile = (link: Link, response: Response) => {
    if (!session || range || response.status !== 200) return
    bindFiveSing(link, session)
    const tag = response.headers.get('etag')
    if (tag && strongTag(tag) && !response.headers.has('content-encoding')) {
      const file = { id: String(t.remote?.id), quality, tag, until: Date.now() + 30000, url: link.url }
      activeFiles.set(session, file)
      setTimeout(() => {
        if (activeFiles.get(session) === file) activeFiles.delete(session)
      }, 30000).unref()
    }
  }
  if (session) {
    const active = activeFiles.get(session)
    activeFiles.delete(session)
    if (!range && upgradeFrom && upgradeFrom !== session && quality === 'master') {
      const offer = takeFiveSing(upgradeFrom, String(t.remote?.id))
      if (offer) {
        try {
          const file = await open(offer)
          rememberFile(offer, file)
          if (process.env.LIGHTMUSIC_TAG_TEST === '1') console.error('LM_CHECK fs.offer')
          return file
        } catch (error) {
          signal.throwIfAborted()
          if (!(error instanceof Error && /^HTTP (404|410)$/.test(error.message))) throw error
        }
      }
    }
    if (
      active &&
      range &&
      active.tag === ifRange &&
      active.id === String(t.remote?.id) &&
      active.quality === quality &&
      active.until > Date.now()
    ) {
      try {
        const part = await open({ url: active.url, format: '' })
        if (part.status === 206 && part.headers.get('etag') === active.tag) activeFiles.set(session, active)
        return part
      } catch (error) {
        signal.throwIfAborted()
        // 仅地址失效或缺失时重新解析，拒绝、试听或响应异常时禁止在此重试。
        if (!(error instanceof Error && /^HTTP (404|410)$/.test(error.message))) throw error
      }
    }
  }
  const fileId = purpose === 'download' && javaResolvers ? netEaseFileId(t) : undefined
  const cached = viewer ? undefined : recent.get(t)?.get(quality)
  const embedded = t.source === 'HF' || t.source === 'GG'
  // 复用链接前重读帖子，作者可能在播放开始后更换了内嵌歌曲。
  const binding =
    purpose === 'download' && embedded ? await adapter.playbackTarget?.(t, signal, purpose) : undefined
  const target = binding?.track || t
  const proof = cached?.link.recording
  const sameFile = purpose === 'download' && !binding?.direct && sameDownloadFile(target, proof)

  if (
    cached &&
    cached.javaResolvers === javaResolvers &&
    cached.until > Date.now() &&
    (remember || sameFile || (fileId && cached.link.netEaseFileId === fileId && !cached.link.via))
  ) {
    try {
      return await open(cached.link)
    } catch (e) {
      signal.throwIfAborted()
      if (recent.get(t)?.get(quality) === cached) recent.get(t)?.delete(quality)
      // 过期链接需重新解析，临时失败共用解码器的一次重试机会，缓存链接也一样。
      if (purpose === 'play' && (e instanceof NotAvailable || e instanceof PlaybackHttpError)) throw e
    }
  }
  const { track, direct } =
    binding ??
    (adapter.playbackTarget
      ? await adapter.playbackTarget(t, signal, purpose)
      : { track: t, direct: undefined })
  if (!sourceAdapter(track.source)) throw new NotAvailable()
  const via = track === t ? undefined : track.source
  const report: JavaResolverReport = {}
  const ensureSession = () => {
    if (listener(t.source) !== viewer || (via && listener(via))) throw new NotAvailable()
  }
  const native = async (probe: AbortSignal) => {
    ensureSession()
    const link: Link = direct
      ? { url: direct, format: '' }
      : await resolveLink(track, probe, quality, purpose).catch(async (error) => {
          // 5sing 首次查询或单独升级都可能返回空结果，只为同一歌曲及档位重新取授权，任何一次明确拒绝都须停止。
          if (
            purpose === 'download' &&
            track.source === 'FS' &&
            !track.video &&
            error instanceof EmptyMediaLink
          ) {
            await delay(range ? 850 : 1800, undefined, { signal: probe })
            return resolveLink(track, probe, quality, purpose)
          }
          // 网易云成功但为空的结果可能只影响当前档位，拒绝、试听或 ID 不同时禁止重试。
          if (
            purpose === 'download' &&
            !track.video &&
            track.source === 'NC' &&
            quality !== 128000 &&
            error instanceof EmptyMediaLink
          ) {
            probe.throwIfAborted()
            return resolveLink(track, probe, 128000, purpose)
          }
          throw error
        })
    ensureSession()
    if (purpose === 'download' && embedded && via === 'KW' && !link.recording)
      await checkEmbeddedRecording(track, probe)
    if (t.source === 'GG' && via === 'KW' && link.recording) {
      const preferred = await ggRecording(t, link.recording.id, probe)
      if (preferred && preferred !== link.url) {
        link.backups = [link.url, ...(link.backups || [])]
        link.url = preferred
      }
    }
    if (via) link.via = via
    const response = await open(link, probe)
    if (!via && !direct) rememberFile(link, response)
    return { link, response }
  }
  function accept({ link, response }: { link: Link; response: Response }) {
    if (remember) {
      const links = recent.get(t) ?? new Map()
      links.set(quality, { link, javaResolvers, until: Date.now() + 60000 })
      recent.set(t, links)
    }
    return response
  }
  if (javaResolvers && !direct) {
    const javaBudget = sourceCandidates.has(t) && purpose === 'play' ? 950 : undefined
    for await (const url of javaLinks(track, quality, purpose, signal, report, javaBudget)) {
      const link: Link = { url, format: '', via, netEaseFileId: report.netEaseFileId }
      try {
        const response = await open(link)
        const initial = { link, response }
        return accept(
          track.video || (range && !/^bytes=0-/.test(range))
            ? initial
            : await preferLosslessStream(initial, quality, signal, native, t, purpose === 'download')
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
    // 仅在地址缺失、CDN 失效或传输失败时恢复，来源拒绝或仅试听时禁止转向其他服务。
    const retryable =
      error instanceof EmptyMediaLink ||
      (!(error instanceof NotAvailable) &&
        error instanceof Error &&
        !/^(?:schema|HTTP) (?:401|402|403|405|412|429|451)$/.test(error.message) &&
        ['offline', 'network', 'timeout', 'format'].includes(serviceError(error)))
    if (!viewer && retryable && !direct && !t.video && !t.path) {
      const file: Pick<Link, 'fileChecksum'> = {}
      for await (const url of musicdlLinks(
        track,
        quality,
        purpose,
        signal,
        javaResolvers,
        sourceCandidates.has(t),
        file
      )) {
        const link: Link = { url, format: '', via, musicdl: true, fileChecksum: file.fileChecksum }
        try {
          const response = await open(link)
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
// 仅对本次下载选定的版本续取限长响应，队列、断点和渲染状态均不得保存签名地址。
const continuations = new WeakMap<Response, (range: string) => Promise<Response>>()
const verifiedFiles = new WeakMap<Response, number>()
export const expectedDuration = (response: Response) => verifiedFiles.get(response)
export function continueDownload(first: Response, range: string) {
  const read = continuations.get(first)
  if (!read) throw Error('incomplete')
  return read(range)
}

async function openMedia(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  link: Link,
  download = false,
  ifRange?: string
) {
  if (link.playlist) return audioFile(link.playlist, range, signal, download)
  const urls = [link.url, ...(link.backups || [])]
  const provider = link.via || t.source || ''
  const fetchUrl = (url: string, requestSignal: AbortSignal) =>
    fetchMedia(provider, t, range, requestSignal, { ...link, url }, download, ifRange)
  for (const [index, candidate] of urls.entries()) {
    signal.throwIfAborted()
    try {
      const first = { url: candidate, response: await fetchUrl(candidate, signal) }
      const { url, response } =
        download && ((t.video && provider === 'BI') || (range && provider === 'QS' && link.recording))
          ? await downloadMirror(
              first,
              urls.slice(index + 1),
              signal,
              range,
              ifRange,
              fetchUrl,
              link.fileChecksum
            )
          : first
      const delivered = t.video
        ? response
        : rememberDelivery(response, download ? {} : link, link.enhancement)
      if (link.via) resolvedSources.set(delivered, link.via)
      if (!download && link.biliDelivery) biliDeliveries.set(delivered, link.biliDelivery)
      if (download && link.fileChecksum) renditionChecksums.set(delivered, link.fileChecksum)
      if (download && (link.netEaseFileId || link.recording))
        verifiedFiles.set(delivered, link.recording?.seconds ?? t.duration)
      if (download && response.status === 206)
        continuations.set(response, (range) =>
          fetchMedia(link.via || t.source || '', t, range, signal, { ...link, url }, true)
        )
      // 同一短期播放链接后续跳转继续使用已验证可用的镜像。
      if (url !== link.url) {
        link.url = url
        link.backups = urls.filter((candidate) => candidate !== url)
      }
      return delivered
    } catch (e) {
      signal.throwIfAborted()
      const retryable =
        e instanceof Error &&
        ((!!link.recording && e.message === 'incomplete') ||
          /^HTTP (404|408|410|500|502|503|504)$/.test(e.message) ||
          /^(ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ERR_TLS_CERT_ALTNAME_INVALID|UND_ERR_(CONNECT_TIMEOUT|SOCKET|HEADERS_TIMEOUT))$/.test(
            String(obj(e.cause).code)
          ))
      if (!retryable || index === urls.length - 1 || (e instanceof PlaybackHttpError && !e.retryable)) throw e
    }
  }
  throw new NotAvailable()
}
async function fetchMedia(
  provider: string,
  t: Local,
  range: string | null,
  signal: AbortSignal,
  { url, format, musicdl, netEaseFileId, recording }: Link,
  download = false,
  ifRange?: string
) {
  for (let i = 0; i < 4; i++) {
    const u = new URL(url)
    const direct = i === 0 && !!t.video && directVideoHost(provider, u)
    if (!direct && !mediaHost(provider, u)) break
    if (musicdl && !musicdlMedia(provider, u)) throw new NotAvailable()
    const headers: Record<string, string> = range ? { Range: range } : {}
    if (download && range && ifRange) headers['If-Range'] = ifRange
    // 咪咕可能向播放器标示完整大小却对普通 GET 限长，显式从字节零请求。
    if (download && provider === 'MG' && recording && !range) headers.Range = 'bytes=0-'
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
      const next = URL.parse(res.headers.get('location')!, u)
      if (download && provider === 'QS' && recording) {
        // 同一 CDN 的 HTTP 重定向与初始镜像地址按相同规则规范化，仅访问获授权的 HTTPS 主机。
        if (!next) throw Error('incomplete')
        if (next.protocol === 'http:') next.protocol = 'https:'
        checkMediaPath(next)
        if (/login|passport|denied|forbidden|paywall/i.test(next.hostname + next.pathname))
          throw new NotAvailable()
        if (!mediaHost(provider, next) || next.href === u.href || i === 3) throw Error('incomplete')
      }
      if (!next) throw new NotAvailable()
      url = next.href
      continue
    }
    // 已确认的汽水音频可能来自 MP4 视频缓存，下载完成后还需核验文件轨道列表。
    const audioMp4 =
      download &&
      !t.video &&
      provider === 'QS' &&
      !!recording &&
      /^(?:(?:video|application)\/mp4|audio\/x-mp4)(?:\s*;|$)/i.test(res.headers.get('content-type') || '')
    if (
      (res.status === 200 || res.status === 206) &&
      (audioMp4 ||
        (t.video
          ? /^(?:video\/mp4|application\/octet-stream)(?:\s*;|$)/i
          : /^(?:audio\/(?:mpeg|mp3|flac|x-flac|mp4|x-m4a|m4a|aac|ogg|wav|x-wav)|application\/octet-stream)(?:\s*;|$)/i
        ).test(res.headers.get('content-type') || ''))
    ) {
      // 无 Range 下载由传输管理器校验，将不完整文件记录为中断并从头重试。
      if ((range || !download) && !validMediaRange(res, range)) {
        await res.body?.cancel()
        throw Error('incomplete')
      }
      if (recording || (musicdl && t.duration > 0)) {
        const size = Number(
          res.status === 206
            ? res.headers.get('content-range')?.split('/')[1]
            : res.headers.get('content-length')
        )
        // 短错误提示音也是有效音频。即使只探测 1 KiB，也要在 CDN 给出总大小时确认符合整曲规模。
        if (size > 0 && size < (recording?.seconds ?? t.duration) * 3000) {
          await res.body?.cancel()
          throw Error('incomplete')
        }
      }
      const binary = /^application\/octet-stream/i.test(res.headers.get('content-type') || '')
      const fromStart = res.status === 200 || /^bytes 0-/i.test(res.headers.get('content-range') || '')
      if (
        fromStart &&
        (!t.video || direct || binary || !download || musicdl || netEaseFileId || recording)
      ) {
        const post = !download && (t.source === 'HF' || t.source === 'GG') ? t : undefined
        return detectMedia(
          res,
          !!t.video,
          direct || binary || !!musicdl || !!post || !!netEaseFileId || !!recording,
          download || t.video ? undefined : t,
          (range) =>
            fetch(u, {
              signal: AbortSignal.any([signal, AbortSignal.timeout(2400)]),
              redirect: 'error',
              credentials: 'omit',
              headers: { ...headers, Range: range }
            })
        )
      }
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
    // 镜像在首次 GET 也可能省略媒体类型，丢弃响应体且仅尝试同版本已授权的备选地址。禁止重解释文档、拒绝响应或未知载荷。
    if (download && provider === 'QS' && recording && (res.status === 200 || res.status === 206)) {
      const mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
      if (
        !mime ||
        /^(?:binary\/octet-stream|application\/(?:binary|download|force-download|x-download))$/.test(mime)
      )
        throw Error('incomplete')
    }
    if (range && res.status === 416) throw Error('HTTP 416')
    if ([404, 408, 410, 429, 500, 502, 503, 504].includes(res.status)) {
      if (!download && !t.video && ![404, 410].includes(res.status)) throw new PlaybackHttpError(res)
      throw Error('HTTP ' + res.status)
    }
    if ([401, 402, 403, 451].includes(res.status)) {
      if (download) throw new NotAvailable()
      throw Error('HTTP ' + res.status)
    }
    break
  }
  throw Error('来源没有提供可用音频')
}
