import type { Local } from '../shared/model'
import { sourceAdapter } from './sources/registry'
import { songChannels, sourceManifest, programOnly } from '../shared/sources'
import { querySource } from './providers'
import { withAccountReads } from './integrations/accountReads'
import { catalogueIssue } from './media/streamErrors'
import {
  sameRecording,
  alternateKeywords,
  matchSources,
  sameRecordingCredits,
  rankSources
} from '../core/match'
import { isXmLive } from '../shared/ximalaya'
import { playbackRestricted } from '../shared/access'
import { miguInfo } from './catalogue/miguInfo'
import { seconds } from './catalogue/catalogue'
import { qqReference } from './catalogue/qqTracks'
import { forum, playerTrack } from './catalogue/forum'
import type { SourceLyrics } from './lyrics/sourceLyrics'
import { measureDuration, markSourceCandidate } from './media/onlineStream'
export { preferLosslessStream, stream } from './media/onlineStream'

export { serviceError, catalogueIssue, mediaIssue } from './media/streamErrors'
export { biliDelivery, deliveredSource, expectedDuration, continueDownload } from './media/responseStream'

export { qualityLabel } from './media/mediaInspection'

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
  onFailure?: (key: string, reason: string) => void,
  excluded = ''
) {
  const skip = excluded.split(',')
  const keys = source === 'ALL' ? songChannels.filter(key => !skip.includes(key)) : [source]
  if (!keys.length) return []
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
        if (withCovers) await withAccountReads(key, async () => sourceAdapter(key)?.enrich?.(groups[i], deadline))
      } catch (e) {
        onFailure?.(key, catalogueIssue(key, e, deadline.aborted))
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, keys.length) }, worker))
  return groups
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
  if (mode === 'automatic' && t.source === 'QQ') t = await qqReference(t, signal)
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
  if ((fallback || mode === 'upgrade') && t.duration > 0 && t.title.trim().length >= 2) keywords.push(t.title)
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
        markSourceCandidate(candidate)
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
      for (const row of exact) markSourceCandidate(row.t)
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
