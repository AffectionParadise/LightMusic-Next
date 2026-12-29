import { qualityLabel, prefixDuration } from './mediaInspection'
import type { Local } from '../../shared/model'
import { sourceAdapter } from '../sources/registry'
import { sourceManifest } from '../../shared/sources'
import { serviceError } from './streamErrors'
import { type Purpose, NotAvailable, checkCatalogue, EmptyMediaLink } from './mediaPolicy'
import { responseBytes } from './remote'
import { deniesDownload, hasPlaybackBlock } from '../../shared/access'
import {
  type MediaQuality,
  streamTier,
  qualityMarks,
  audioLevels,
  type AudioLevel
} from '../../shared/quality'
import type { Link } from '../sources/contract'
import { resolveMedia } from './mediaSources'
import { listener } from '../integrations/sourceAccount'
import { openMedia } from './responseStream'
import { bindFiveSing, takeFiveSing } from './fiveSingUpgrade'
import { strongTag, PlaybackHttpError } from './mediaResponse'
import { netEaseFileId, type JavaResolverReport, javaLinks } from '../integrations/javaResolvers'
import { sameDownloadFile } from './downloadAccess'
import { setTimeout as delay } from 'node:timers/promises'
import { checkEmbeddedRecording, ggRecording } from '../sources/forumPlayback'
import { musicdlLinks } from '../integrations/musicdl'

// 切换探测时限较短，旧解析器、来源及其他地址服务共享预算，避免首层耗尽时间。
const sourceCandidates = new WeakSet<Local>()
export function markSourceCandidate(track: Local) {
  sourceCandidates.add(track)
}
// 5sing 和论坛列表缺少专辑及时长，不能只按标题匹配。入围录音按恒定码率 MP3 文件头和 CDN 核验的完整字节数估算时长。
export async function measureDuration(track: Local, purpose: Purpose, signal: AbortSignal) {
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
  Map<MediaQuality, { link: Link; until: number; javaResolvers: boolean; request?: MediaQuality }>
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
      if (recent.get(t)?.get(quality) === cached) {
        // 短暂故障只作废地址。解码器重试当前范围时仍须知道首段由哪条线路、哪个档位交付。
        if (remember && !t.video && cached.request !== undefined && e instanceof PlaybackHttpError && e.retryable)
          cached.until = 0
        else recent.get(t)?.delete(quality)
      }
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
    return { link, response, request: quality }
  }
  function accept({ link, response, request }: { link: Link; response: Response; request?: MediaQuality }) {
    if (remember) {
      const links = recent.get(t) ?? new Map()
      links.set(quality, { link, javaResolvers, request, until: Date.now() + 60000 })
      recent.set(t, links)
    }
    return response
  }
  const fromStart = !range || /^bytes=0-/.test(range)
  // 不同档位的探测会交错完成。即使短期地址已过期，也要按该档首段胜出的原站请求续播，
  // 避免第三方较低码率文件的同一字节偏移被接到当前解码器。重新从头播放时重新比较。
  if (!fromStart && remember && !t.video && track === t && cached?.javaResolvers === javaResolvers &&
      cached.request !== undefined && javaResolvers) {
    return (await native(signal)).response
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
