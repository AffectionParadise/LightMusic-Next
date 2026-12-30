import type { Local } from '../../shared/model'
import { createHash } from 'node:crypto'
import { audioLevels, compareAudio, deliveredLevel, qualityWaitMs, type AudioLevel, type MediaQuality } from '../../shared/quality'
import type { Link } from '../sources/contract'
import { mediaSize, qualityLabel } from './mediaInspection'
import { NotAvailable } from './mediaPolicy'
import { serviceError } from './streamErrors'

type Opened = { link: Link; response: Response; request?: MediaQuality }
// 仅用路径摘要筛选重新获准的候选。断点不保存地址、签名或可重放的访问凭据。
export type ResolverFile = { pathHash: string; musicdl: boolean; bytes: number }
export const downloadResolvers = new WeakMap<Response, ResolverFile>()
const pathHash = (url: string) => createHash('sha256').update(new URL(url).pathname).digest('hex')
export function resolverFile(link: Link, bytes: number): ResolverFile {
  return { pathHash: pathHash(link.url), musicdl: !!link.musicdl, bytes }
}
const discard = (item?: Opened) => void item?.response.body?.cancel().catch(() => {})

// 解析服务可为同一录音返回不同文件。只在首段比较实测音质，后续范围不得接入其他文件。
export async function resolverStream(
  track: Local,
  quality: MediaQuality,
  signal: AbortSignal,
  fromStart: boolean,
  previous: ResolverFile | undefined,
  urls: (query: AbortSignal) => AsyncIterable<string>,
  describe: (url: string) => Link,
  open: (link: Link, probe: AbortSignal) => Promise<Response>,
  compareNative?: (item: Opened) => Promise<Opened>
) {
  const target = quality as AudioLevel
  const rank = audioLevels.indexOf(target)
  const compare = fromStart && !track.video && rank > 0
  const seen = new Set<string>()
  const stop = new AbortController()
  const query = AbortSignal.any([signal, stop.signal])
  let pending: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let best: Opened | undefined
  let selected: string | undefined
  try {
    for await (const url of urls(query)) {
      if (query.aborted) break
      if (seen.has(url)) continue
      seen.add(url)
      // 续签允许更换主机和签名参数。路径或完整长度改变时不能拿旧偏移读取新文件。
      if (previous && pathHash(url) !== previous.pathHash) continue
      const link = describe(url)
      pending = new AbortController()
      let response: Response
      try {
        response = await open(link, AbortSignal.any([signal, pending.signal]))
      } catch (error) {
        if (query.aborted) break
        if (error instanceof NotAvailable || ['limited', 'restricted'].includes(serviceError(error)))
          throw error
        continue
      } finally {
        pending = undefined
      }
      let item: Opened = { link, response }
      if (query.aborted || (previous?.bytes && mediaSize(response) !== previous.bytes)) {
        discard(item)
        continue
      }
      if (!compare) return item
      // 首个候选未达标时优先核验原站，原站只查一次。下载拒绝由同一校验路径上抛。
      if (!best && compareNative) item = await compareNative(item)
      const label = qualityLabel(track, item.response)
      if (!best || compareAudio(label, selected, target) > 0) {
        discard(best)
        best = item
        selected = label
      } else discard(item)
      const actual = deliveredLevel(selected)
      if (actual === undefined || actual === target ||
          (typeof target === 'number' && audioLevels.indexOf(actual) > rank))
        break
      // 只给额外比较留短时间。超时只能终止查询和当前候选，不能中断已胜出的响应正文。
      timer ??= setTimeout(() => {
        stop.abort()
        pending?.abort()
      }, qualityWaitMs(selected, target, 1200))
    }
    signal.throwIfAborted()
    if (previous && !best) throw Error('incomplete')
    return best
  } catch (error) {
    if (stop.signal.aborted && !signal.aborted) return best
    discard(best)
    signal.throwIfAborted()
    throw error
  } finally {
    clearTimeout(timer)
  }
}
