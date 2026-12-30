import { mediaSize, qualityLabel, prefixDuration } from './mediaInspection'
import { downloadResolvers, resolverFile, resolverStream, type ResolverFile } from './resolverStream'
import { selectAudioStream } from './audioFallback'
import type { Local } from '../../shared/model'
import { sourceAdapter } from '../sources/registry'
import { sourceManifest } from '../../shared/sources'
import { withAccountReads } from '../integrations/accountReads'
import { serviceError } from './streamErrors'
import { type Purpose, NotAvailable, checkCatalogue, EmptyMediaLink } from './mediaPolicy'
import { responseBytes } from './remote'
import { deniesDownload, hasPlaybackBlock } from '../../shared/access'
import {
  type MediaQuality,
  belowHqTarget,
  compareAudio,
  qualityTiming,
  qualityWaitMs,
  deliveredLevel,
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
  purpose: Purpose,
  attempted?: Set<AudioLevel>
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
  const resolve = adapter.link
  const custom = resolve && await withAccountReads(t.source, () => resolve({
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
  }))
  const link: Link = custom ?? {
    url: await resolveMedia(t, signal, requested, purpose, backups, confirmRecording, confirmChecksum, attempted),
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
  const label = (value: T) =>
    (track && qualityLabel(track, value.response)) || (full(value) ? 'FLAC' : undefined)
  const target = quality as AudioLevel
  const wanted = audioLevels.indexOf(target)
  const original = label(initial)
  const first = deliveredLevel(original)
  if (wanted <= 0 || first === target ||
      (typeof quality === 'number' && first !== undefined && audioLevels.indexOf(first) >= wanted) ||
      (wanted < 3 && first === undefined)) return initial
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), qualityWaitMs(original, target, 3200))
  try {
    const other = await alternative(AbortSignal.any([signal, deadline.signal]))
    if (signal.aborted || deadline.signal.aborted) {
      void other.response.body?.cancel().catch(() => {})
      signal.throwIfAborted()
      return initial
    }
    const useOther = compareAudio(label(other), original, target) > 0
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
  Map<MediaQuality, { link: Link; bytes: number; until: number; javaResolvers: boolean; actual?: AudioLevel; request?: MediaQuality }>
>()
// 跳转或续传时重放选中的档位。只记录请求参数，登录音源仍按当前会话逐次核验地址。
const chosenAudio = new WeakMap<
  object,
  { id: string; quality: MediaQuality; request: MediaQuality; account?: AbortSignal; javaResolvers: boolean }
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
  reuse: boolean | 'probe' = false,
  javaResolvers = false,
  ifRange?: string,
  transfer?: object,
  upgradeFrom?: object,
  resumeFile?: ResolverFile
) {
  signal.throwIfAborted()
  const adapter = sourceAdapter(t.source)
  if (!adapter) throw new NotAvailable()
  const owner = purpose === 'download' ? transfer : reuse === true ? t : undefined
  const viewer = listener(t.source)
  if (viewer) {
    signal = AbortSignal.any([signal, viewer.client.signal])
    signal.throwIfAborted()
    javaResolvers = false
    if (adapter.account?.revalidate && !t.path)
      t = await adapter.account.revalidate({ ...viewer.client, signal }, t, purpose)
  }
  checkCatalogue(t, purpose)
  const remember = !viewer && reuse === true && purpose === 'play'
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
  const fromStart = !range || /^bytes=0-/.test(range)
  const continuing = !fromStart && !viewer && purpose === 'download' && !t.video ? resumeFile : undefined
  const previous = !fromStart && remember && !t.video && cached?.javaResolvers === javaResolvers ? cached : undefined
  const sameLength = (response: Response) => {
    if (previous?.bytes && mediaSize(response) !== previous.bytes) {
      void response.body?.cancel().catch(() => {})
      throw Error('incomplete')
    }
    return response
  }
  const embedded = t.source === 'HF' || t.source === 'GG'
  // 复用链接前重读帖子，作者可能在播放开始后更换了内嵌歌曲。
  const binding =
    purpose === 'download' && embedded ? await adapter.playbackTarget?.(t, signal, purpose) : undefined
  const target = binding?.track || t
  const proof = cached?.link.recording
  const sameFile = purpose === 'download' && !binding?.direct && sameDownloadFile(target, proof)

  if (
    cached &&
    !continuing &&
    cached.javaResolvers === javaResolvers &&
    cached.until > Date.now() &&
    // 播放时曾降档的地址只供本次播放跳转，不能让独立下载跳过更好的候选。
    (purpose !== 'download' || !cached.actual ||
      audioLevels.indexOf(cached.actual) >= audioLevels.indexOf(quality as AudioLevel)) &&
    (remember || sameFile || (fileId && cached.link.netEaseFileId === fileId && !cached.link.via))
  ) {
    try {
      const response = sameLength(await open(cached.link))
      if (purpose === 'download' && !t.video && cached.request === undefined)
        downloadResolvers.set(response, resolverFile(cached.link, mediaSize(response)))
      return response
    } catch (e) {
      signal.throwIfAborted()
      if (recent.get(t)?.get(quality) === cached) {
        // 短暂故障只作废地址。解码器重试当前范围时仍须知道首段由哪条线路、哪个档位交付。
        if (previous || (remember && !t.video && e instanceof PlaybackHttpError && e.retryable))
          cached.until = 0
        else recent.get(t)?.delete(quality)
      }
      if (t.source === 'YY' && range && !/^bytes=0-/.test(range)) throw e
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
  const opened = new Set<string>()
  let postFile: ReturnType<typeof ggRecording> | undefined
  const openLevel = async (level: MediaQuality, probe: AbortSignal, attempted?: Set<AudioLevel>) => {
    ensureSession()
    const link: Link = direct
      ? { url: direct, format: '' }
      : await resolveLink(track, probe, level, purpose, attempted).catch(async (error) => {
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
          throw error
        })
    ensureSession()
    if (purpose === 'download' && embedded && via === 'KW' && !link.recording)
      await checkEmbeddedRecording(track, probe)
    const fromPost = !previous || (previous.link.alternateEncoding &&
      !previous.link.alternateEncoding.includes(previous.link.url))
    if (t.source === 'GG' && via === 'KW' && link.recording && fromPost) {
      const preferred = await (postFile ??= ggRecording(t, link.recording.id, probe))
      if (preferred && preferred !== link.url && !opened.has(preferred)) {
        // 帖子可能始终返回同一低码率文件。保留该次实际获准的酷我版本，并只核验一次帖子地址。
        link.alternateEncoding = [link.url]
        link.backups = [link.url, ...(link.backups || [])]
        link.url = preferred
      }
    }
    if (via) link.via = via
    // 续播时只允许重新申请首段已选中的编码。备选列表中还可能有不同长度的普通档。
    if (track.source === 'FS' && previous?.link.alternateEncoding?.includes(previous.link.url)) {
      const [url, ...backups] = link.alternateEncoding ?? []
      if (!url) throw Error('incomplete')
      Object.assign(link, { url, backups })
    }
    // 多个档位可能指向同一实际文件。只在本轮比较中去重，不能影响跳转、断点或下一次授权。
    if (attempted && opened.has(link.url)) throw new EmptyMediaLink()
    const response = await open(link, probe).catch(async (error) => {
      probe.throwIfAborted()
      if (
        track.source !== 'YY' ||
        !track.video ||
        !fromStart ||
        ifRange ||
        cached ||
        !['offline', 'certificate'].includes(serviceError(error))
      )
        throw error
      // 旧地址失效时只重新读一次相同视频详情。新响应仍需完整校验，不重试相同的坏地址。
      const identity =
        serviceError(error) === 'certificate' ? (url: string) => new URL(url).origin : (url: string) => url
      const expired = new Set([link.url, ...(link.backups ?? [])].map(identity))
      const fresh = await resolveLink(track, probe, level, purpose)
      probe.throwIfAborted()
      const [url, ...backups] = [fresh.url, ...(fresh.backups ?? [])].filter(
        (url) => !expired.has(identity(url))
      )
      if (!url) throw error
      Object.assign(link, fresh, { url, backups })
      return open(link, probe)
    })
    if (attempted) opened.add(link.url)
    let selected = { link, response }
    if (fromStart && link.alternateEncoding && !link.alternateEncoding.includes(link.url) &&
        reuse !== 'probe' && (via === 'KW' || belowHqTarget(qualityLabel(track, response), 320000))) {
      const [url, ...backups] = link.alternateEncoding
      const alternate = { ...link, url, backups }
      selected = await preferLosslessStream(selected, level, probe,
        async attempt => {
          opened.add(url)
          return { link: alternate, response: await open(alternate, attempt) }
        }, track, purpose === 'download')
    }
    if (!via && !direct) rememberFile(selected.link, selected.response)
    const request = attempted?.size ? [...attempted].at(-1) ?? level : level
    return { ...selected, request }
  }
  // 不同档位的探测会交错完成。即使短期地址已过期，也要按该档首段胜出的原站请求续播，
  // 避免第三方较低码率文件的同一字节偏移被接到当前解码器。重新从头播放时重新比较。
  if ((track === t || (via && previous?.link.via === via)) &&
      previous?.request !== undefined && (javaResolvers || previous.request !== quality || via)) {
    return sameLength((await openLevel(previous.request, signal)).response)
  }
  const pinned = owner && !fromStart ? chosenAudio.get(owner) : undefined
  if (!continuing && pinned && pinned.id === track.id && pinned.quality === quality &&
      pinned.account === viewer?.client.signal && pinned.javaResolvers === javaResolvers) {
    return (await openLevel(pinned.request, signal)).response
  }
  // 选档菜单分别探测各档，非零范围沿用原文件。汽水复用一次响应的清单逐档核验实际交付。
  const native = (probe: AbortSignal) =>
    !direct && !track.video && !track.path && reuse !== 'probe' && fromStart &&
    ['NC', 'QQ', 'KG', 'KW', 'MG', 'QI', 'QS'].includes(track.source || '') &&
    (typeof quality === 'string' || quality === 999000 ||
        ((track.source === 'NC' || track.source === 'QS') && (quality === 320000 || quality === 192000)))
      ? selectAudioStream(track, quality, probe, openLevel)
      : openLevel(quality, probe)
  function accept({ link, response, request }: { link: Link; response: Response; request?: MediaQuality }) {
    if (owner && fromStart) {
      if (request !== undefined && (request !== quality || (purpose === 'download' && javaResolvers && !t.video)))
        chosenAudio.set(owner, { id: track.id, quality, request, account: viewer?.client.signal, javaResolvers })
      else chosenAudio.delete(owner)
    }
    if (purpose === 'download' && !t.video && request === undefined)
      downloadResolvers.set(response, resolverFile(link, mediaSize(response)))
    if (remember) {
      const links = recent.get(t) ?? new Map()
      const actual = t.video ? undefined : deliveredLevel(qualityLabel(t, response))
      links.set(quality, { link, bytes: mediaSize(response), javaResolvers, actual, request, until: Date.now() + 60000 })
      recent.set(t, links)
    }
    return response
  }
  const pinnedResolver = previous && previous.request === undefined
    ? resolverFile(previous.link, previous.bytes)
    : !direct && (javaResolvers || continuing?.musicdl) ? continuing : undefined
  const fallbackStream = () => {
    const file: Pick<Link, 'fileChecksum'> = {}
    return resolverStream(
      t, quality, signal, fromStart, pinnedResolver,
      query => musicdlLinks(track, quality, purpose, query, javaResolvers, sourceCandidates.has(t), file),
      url => ({ url, format: '', via, musicdl: true, fileChecksum: file.fileChecksum }),
      open
    )
  }
  if (pinnedResolver?.musicdl) {
    const renewed = await fallbackStream()
    if (!renewed) throw Error('incomplete')
    return accept(renewed)
  }
  if (javaResolvers && !direct) {
    const javaBudget = typeof quality === 'string' || quality >= 320000
      ? qualityTiming.lookup
      : sourceCandidates.has(t) && purpose === 'play' ? 950 : undefined
    const initial = await resolverStream(
      t, quality, signal, fromStart, pinnedResolver,
      query => javaLinks(track, quality, purpose, query, report, javaBudget),
      url => ({ url, format: '', via, netEaseFileId: report.netEaseFileId }),
      open,
      first => preferLosslessStream(first, quality, signal, native, t, purpose === 'download')
    )
    if (initial) return accept(initial)
  }
  try {
    const resolved = await native(signal)
    sameLength(resolved.response)
    return accept(resolved)
  } catch (error) {
    signal.throwIfAborted()
    // 仅在地址缺失、CDN 失效或传输失败时恢复，来源拒绝或仅试听时禁止转向其他服务。
    const retryable =
      error instanceof EmptyMediaLink ||
      (!(error instanceof NotAvailable) &&
        error instanceof Error &&
        !/^(?:schema|HTTP) (?:401|402|403|405|412|429|451)$/.test(error.message) &&
        ['offline', 'network', 'timeout', 'format'].includes(serviceError(error)))
    if (!viewer && !previous && retryable && !direct && !t.video && !t.path) {
      const fallback = await fallbackStream()
      if (fallback) return accept(fallback)
    }
    if (purpose === 'play' && report.vkeysCode != null && error instanceof NotAvailable)
      throw new NotAvailable(error.detail, report.vkeysCode)
    throw error
  }
}
