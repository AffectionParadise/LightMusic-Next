import { qualityLabel, prefixDuration } from './media/mediaInspection'
import type { Local } from '../shared/model'
import { sourceAdapter } from './sources/registry'
import { songChannels, sourceManifest, programOnly } from '../shared/sources'
import { querySource } from './providers'
import { catalogueIssue, serviceError } from './media/streamErrors'
import { type Purpose, NotAvailable, checkCatalogue, EmptyMediaLink } from './media/mediaPolicy'
import { responseBytes } from './media/remote'
import {
  sameRecording,
  alternateKeywords,
  matchSources,
  sameRecordingCredits,
  rankSources
} from '../core/match'
import { isXmLive } from '../shared/ximalaya'
import { playbackRestricted, deniesDownload, hasPlaybackBlock } from '../shared/access'
import { miguInfo } from './catalogue/miguInfo'
import { seconds } from './catalogue/catalogue'
import { forum, playerTrack } from './catalogue/forum'
import type { SourceLyrics } from './lyrics/sourceLyrics'
import {
  type MediaQuality,
  streamTier,
  qualityMarks,
  audioLevels,
  type AudioLevel
} from '../shared/quality'
import type { Link } from './sources/contract'
import { resolveMedia } from './media/mediaSources'
import { listener } from './integrations/sourceAccount'
import { openMedia } from './media/responseStream'
import { bindFiveSing, takeFiveSing } from './media/fiveSingUpgrade'
import { strongTag, PlaybackHttpError } from './media/mediaResponse'
import { netEaseFileId, type JavaResolverReport, javaLinks } from './integrations/javaResolvers'
import { sameDownloadFile } from './media/downloadAccess'
import { setTimeout as delay } from 'node:timers/promises'
import { checkEmbeddedRecording, ggRecording } from './sources/forumPlayback'
import { musicdlLinks } from './integrations/musicdl'

export { serviceError, catalogueIssue, mediaIssue } from './media/streamErrors'
export { biliDelivery, deliveredSource, expectedDuration, continueDownload } from './media/responseStream'

export { qualityLabel }

export function decodeSongs(source: string, raw: unknown): Local[] {
  const decode = sourceAdapter(source)?.decode
  if (!decode) throw Error('source')
  return decode(raw)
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
