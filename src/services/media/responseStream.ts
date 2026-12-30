import type { Link } from '../sources/contract'
import type { Local } from '../../shared/model'
import { audioFile } from './meAudio'
import { downloadMirror, renditionChecksums, PlaybackHttpError, validMediaRange } from './mediaResponse'
import { rememberDelivery, detectMedia } from './mediaInspection'
import { obj } from '../providers'
import { NotAvailable, directVideoHost, mediaHost, checkMediaPath } from './mediaPolicy'
import { musicdlMedia } from '../integrations/musicdl'
import { commonsMedia } from './commonsTransport'

const resolvedSources = new WeakMap<Response, string>()
const biliDeliveries = new WeakMap<Response, NonNullable<Link['biliDelivery']>>()
export const biliDelivery = (r: Response) => biliDeliveries.get(r)
export const deliveredSource = (t: Local, r: Response) => resolvedSources.get(r) || t.source
// 仅对本次下载选定的版本续取限长响应，队列、断点和渲染状态均不得保存签名地址。
const continuations = new WeakMap<Response, (range: string) => Promise<Response>>()
const verifiedFiles = new WeakMap<Response, number>()
export const expectedDuration = (response: Response) => verifiedFiles.get(response)
export function continueDownload(first: Response, range: string) {
  const read = continuations.get(first)
  if (!read) throw Error('incomplete')
  return read(range)
}

export async function openMedia(
  t: Local,
  range: string | null,
  signal: AbortSignal,
  link: Link,
  download = false,
  ifRange?: string
) {
  if (link.playlist) return audioFile(link.playlist, range, signal, download)
  const provider = link.via || t.source || ''
  // 多种清晰度或编码可能共用一组备用地址。定位和断点只能读取首段选中的文件。
  const pinned = (provider === 'YY' || provider === 'FS' || link.alternateEncoding) &&
    (ifRange || (range && !/^bytes=0-/.test(range)))
  const urls = pinned ? [link.url] : [link.url, ...(link.backups || [])]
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
      // QQ 的备用解析没有整文件校验值，需对落盘文件再验时长。酷狗续传沿用平台的版本哈希校验。
      const verifyGuestFile = ((link.musicdl && provider === 'QQ') || provider === 'WM') && t.duration > 0
      if (download && (link.netEaseFileId || link.recording || verifyGuestFile))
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
    // 二跳仍可能落到试听或加密资源，初始链接通过校验不能代替对最终文件的检查。
    if ((musicdl || (!t.video && provider === 'QQ')) && !musicdlMedia(provider, u))
      throw new NotAvailable()
    const headers: Record<string, string> = range ? { Range: range } : {}
    if (download && range && ifRange) headers['If-Range'] = ifRange
    // 咪咕可能向播放器标示完整大小却对普通 GET 限长，显式从字节零请求。
    if (download && provider === 'MG' && recording && !range) headers.Range = 'bytes=0-'
    if (provider === 'BI') headers.Referer = 'https://www.bilibili.com/'
    if (provider === 'LZ' && u.hostname === 'media.tinglizhi.com') {
      headers.Referer = 'https://www.lizhinb.com/'
      headers.Origin = 'https://www.lizhinb.com'
    }
    let res =
      provider === 'WM'
        ? await commonsMedia(u, new Headers(headers), signal, Number(t.remote?.fileSize))
        : await fetch(u, {
            signal,
            redirect: direct ? 'error' : 'manual',
            credentials: 'omit',
            headers
          })
    if (res.status >= 300 && res.status < 400 && res.headers.has('location')) {
      await res.body?.cancel()
      // 共享资源的许可只对应查询到的原文件，不能接受重定向到另一录音。
      if (direct || provider === 'WM') throw new NotAvailable()
      const next = URL.parse(res.headers.get('location')!, u)
      if (provider === 'QS' && recording) {
        // 已核对录音的播放与下载采用同一重定向规则。站外跳转仅重试该版本的官方备用地址。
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
      // 咪咕有时给完整的 200 响应附加范围头。仅允许从零覆盖整个文件且与实体长度完全一致的情况。
      if (provider === 'MG' && !download && !t.video && (!range || range === 'bytes=0-') && res.status === 200) {
        const size = Number(res.headers.get('content-length'))
        if (
          Number.isSafeInteger(size) &&
          size > 0 &&
          !res.headers.has('content-encoding') &&
          res.headers.get('content-range') === 'bytes 0-' + (size - 1) + '/' + size
        ) {
          const full = new Headers(res.headers)
          full.delete('content-range')
          res = new Response(res.body, { headers: full })
        }
      }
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
        const detected = await detectMedia(
          res,
          !!t.video,
          direct || binary || provider === 'WM' || !!musicdl || !!post || !!netEaseFileId || !!recording,
          // 下载也要核对 FLAC 的采样时长，但不能由一次下载探测改写曲库时长。
          t.video || (download && !(t.duration > 0)) ? undefined : t,
          (range) =>
            fetch(u, {
              signal: AbortSignal.any([signal, AbortSignal.timeout(2400)]),
              redirect: 'error',
              credentials: 'omit',
              headers: { ...headers, Range: range }
            })
        )
        if (provider === 'WM' && detected.headers.get('content-type') !== 'audio/flac') {
          await detected.body?.cancel()
          throw new NotAvailable()
        }
        return detected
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
