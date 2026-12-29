import { withAccountReads } from '../integrations/accountReads'
import { cataloguePageSize } from '../../shared/catalogue'
import { sections } from '../../core/behavior'
import { replayId } from '../../shared/ximalaya'
import { programInput, validRadioId } from '../../shared/radio'
import { validUserId } from '../../shared/user'
import { programCategories } from '../search/searchApi'
import { withAlbum } from './collectionInfo'
import { albumPictures, filmPictures } from './gallery'
import { taggedPage } from './taggedPage'
import { loadTagTable } from './recommendationTags'
import { combineTagged } from './tagResults'
import { isMusicHall, isRecommendation, presetTags } from '../../shared/recommendations'
import { extendedProfile } from '../profiles/extendedProfile'
import { profile } from '../profiles/profiles'
import { subPages } from '../../shared/profiles'
import { related } from './related'
import { songVideos } from '../media/songVideos'
import { playlistTags } from './playlistTags'
import { comments } from './comments'
import { querySource } from '../providers'
import {
  browseKinds as kinds,
  type BrowseKind as Kind,
  sourcesFor,
  supports,
  pageable
} from '../../shared/catalogue'
import { type Results as Result } from './catalogue'
import { requireSource } from '../sources/registry'
import { sourceManifest } from '../../shared/sources'
export { kinds }
export type { Kind }
export { artwork } from '../search/sourceSearch'
export async function discover(
  kind: Kind,
  term: string,
  page: number,
  signal: AbortSignal,
  source = 'NC',
  forceTags = false,
  category = ''
): Promise<Result> {
  signal.throwIfAborted()
  if (source !== 'ALL' && !sourceManifest(kind === 'lzId' ? 'LZ' : source)) throw Error('source')
  if ((kind === 'radioId' || kind === 'radioDescId') && !validRadioId(source, term) &&
    !(source === 'XM' && kind === 'radioId' && replayId.test(term))) throw Error('id')
  if (kind === 'programSearch') {
    const match=programInput(term,source)
    if(match) {
      const lookup=requireSource(match.source).program
      if(!lookup)throw Error('source')
      return {items:[],songs:page===1?await withAccountReads(match.source, () => lookup(match.id,signal)):[],more:false}
    }
    if(/^https?:\/\//i.test(term.trim()))throw Error('id')
  }
  // MusicSearchReq 仅在默认节目分类包含网易云和喜马拉雅。
  if (kind === 'programSearch' && source === 'ALL' && category)
    return discover(
      kind,
      term,
      page,
      AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      'ME',
      forceTags,
      category
    )
  if (kind === 'programSearch' && source === 'ME' && (page === 1 || category)) {
    const directory = programCategories(AbortSignal.any([signal, AbortSignal.timeout(3500)]))
    const ids = await directory.catch(() => new Map<string, string>())
    signal.throwIfAborted()
    if (category && !ids.has(category)) throw Error('schema category')
    const songs = await querySource(source, term, page, signal, ids.get(category))
    return { items: [], songs, more: songs.length >= 30, categories: [...ids.keys()] }
  }
  // 重置直接使用 Java 空关键词模块，无需等待标签目录。酷狗新 MV 默认只按时间列出 MV。
  if (!term && source !== 'ALL' && isRecommendation(kind) && !(kind === 'mvTop' && source === 'KG')) {
    const params = presetTags(source, kind)['']
    if (params) {
      const base = () => plainPage(kind, term, page, signal, source)
      const filtered = taggedPage({ kind, term, page, signal, source }, params, base)
      // 部分默认项还有首页、榜单或编辑推荐流。
      if (
        (source === 'KG' && ['recommended', 'hot', 'hotSongs', 'newAlbum'].includes(kind)) ||
        (source === 'QQ' && kind === 'recommended') ||
        (source === 'ME' && kind === 'recommended') ||
        (source === 'DB' && kind === 'hotRadio') ||
        (source === 'NC' && kind === 'singers') ||
        (source === 'KW' && kind === 'singers' && page === 1)
      )
        return combineTagged([base(), filtered], signal)
      return filtered
    }
  }
  if (term && isRecommendation(kind)) {
    if (!supports(source, kind)) throw Error('source')
    const budget = source === 'ALL' ? AbortSignal.timeout(15000) : undefined
    // 固定内容流独立于标签目录，即使目录不可用也能加载。
    const feeds = (source === 'ALL' ? sourcesFor(kind) : [source]).filter(
      site => presetTags(site, kind)[term]?.CATALOGUE_FEED
    )
    if (feeds.length) {
      const read = (site: string, task: AbortSignal) =>
        taggedPage({ kind, term, page, signal: task, source: site }, presetTags(site, kind)[term], () =>
          plainPage(kind, term, page, task, site)
        )
      return source === 'ALL' ? aggregate(kind, feeds, signal, read, budget) : read(source, signal)
    }
    const { table, failed } = await loadTagTable(kind, source, forceTags)
    signal.throwIfAborted()
    const match = (site: string) =>
      table.get(site)?.get(site === 'XM' && kind === 'hotRadio' ? term.replace(/^分类 - /, '') : term)
    const one = async (site: string, task: AbortSignal) => {
      const params = match(site)
      if (!params) throw Error('schema unavailable tag')
      const result = await taggedPage({ kind, term, page, signal: task, source: site }, params, () =>
        plainPage(kind, term, page, task, site)
      )
      if (site === 'XM') {
        const tags = await import('./radioGroups')
        result.categories = [...(await tags.radioGroups(task)).keys()]
      }
      return result
    }
    if (source !== 'ALL') return one(source, signal)
    const keys = sourcesFor(kind).filter((site) => match(site))
    if (!keys.length) return { items: [], songs: [], failed, more: false }
    return aggregate(kind, keys, signal, one, budget)
  }
  return plainPage(kind, term, page, signal, source)
}
export async function plainPage(
  kind: Kind,
  term: string,
  page: number,
  signal: AbortSignal,
  source: string,
  combined = false
): Promise<Result> {
  if (kind === 'lzId') source = 'LZ'
  const read = () => readPage(kind, term, page, signal, source, combined)
  const episodeDetail = source === 'XM' && ['xmHost', 'xmRelated', 'xmContext', 'xmWindow', 'xmFeed'].includes(kind)
  const detail = kind.endsWith('Id') || kind === 'related' || kind === 'qqLists' || episodeDetail
  return detail ? withAccountReads(source, read) : read()
}
async function readPage(
  kind: Kind, term: string, page: number, signal: AbortSignal, source: string, combined: boolean
): Promise<Result> {
  if (kind.endsWith('Id') && !kind.startsWith('user') && !/^[a-zA-Z0-9_-]{1,120}$/.test(term)) throw Error('id')
  if (!supports(source, kind)) throw Error('source')
  if (source === 'DT' && kind === 'albumId') return albumPictures(term, page, signal)
  if (source === 'DB' && (kind === 'radioId' || kind === 'radioPostersId'))
    return filmPictures(term, page, kind === 'radioPostersId', signal)
  if (kind.startsWith('user') && kind.endsWith('Id') && !validUserId(source, term)) throw Error('id')

  if (source !== 'ALL') {
    const handler = requireSource(source)
    if (handler.directBrowse?.includes(kind)) return handler.browse({ source, term, page, signal, kind })
  }
  if (kind === 'songVideosId') return songVideos(source, term, page, signal)
  const extra = extendedProfile(source, kind, term, page, signal)
  if (extra) return extra
  if (subPages.some((k) => kind === k) || (kind === 'userId' && ['DB', 'DT', 'QQ'].includes(source)))
    return profile(source, kind, term, page, signal)
  if (kind === 'related') return related(source, term, signal)
  if (kind === 'comments') return comments(source, term, page, signal)
  if (source === 'ALL') {
    if (kind.endsWith('Id')) throw Error('source')
    const keys = sourcesFor(kind).filter((k) => page === 1 || pageable(k, kind))
    return aggregate(kind, keys, signal, (site, task) =>
      kind === 'rank' ? plainPage(kind, term, page, task, site, true) : discover(kind, term, page, task, site))
  }

  const adapter = requireSource(source)
  const hotChart = sourceManifest(source)?.hotChart
  if (kind === 'hotSongs' && hotChart) return discover('rankId', hotChart, page, signal, source)
  if (kind === 'programSearch') {
    const songs = await querySource(source, term, page, signal)
    return { items: [], songs, more: songs.length >= cataloguePageSize(source, kind) }
  }
  if (kind === 'tags' || kind === 'byTag') return playlistTags(source, kind, term, page, signal)
  if (kind === 'suggest' || kind === 'trends') {
    if (!adapter.hints) throw Error('source')
    const notes = [...new Set((await adapter.hints(kind, term, signal)).filter(Boolean))]
    return { items: [], songs: [], notes: kind === 'trends' ? notes : notes.slice(0, 12) }
  }
  const request = adapter.browse({ source, kind, term, page, signal, aggregate: combined })
  if (kind !== 'albumId' || page !== 1 || !adapter.albumFields) return request
  // 这些站点分别提供歌曲列表和描述信息。
  const details = adapter
    .albumFields(term, AbortSignal.any([signal, AbortSignal.timeout(3500)]))
    .catch(() => undefined)
  const [result, fields] = await Promise.all([request, details])
  signal.throwIfAborted()
  return withAlbum(result, source, term, fields || { name: undefined })
}
// 部分目录任务需等待共享缓存。取消时仅停止本页等待，保留其他页面需要的请求。
function timelyResult(signal: AbortSignal, read: () => Promise<Result>): Promise<Result> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted()
        return read()
      })
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop))
  })
}
async function aggregate(
  kind: Kind,
  keys: string[],
  signal: AbortSignal,
  one: (source: string, task: AbortSignal) => Promise<Result>,
  hallBudget?: AbortSignal
): Promise<Result> {
  // MultiCommonResultCallableExecutor.search 整批共用截止时间，仅调用者取消才丢弃已完成的站点。须在搜索面板 6.5 秒 IPC 时限前返回已取得的榜单。
  const budget = kind === 'trends' || sections.includes(kind)
    ? AbortSignal.timeout(6000)
    : isMusicHall(kind)
      ? hallBudget || AbortSignal.timeout(15000)
      : undefined
  const deadline = budget && AbortSignal.any([signal, budget])
  const batches: Result[] = [],
    failed: string[] = []
  let next = 0
  async function worker() {
    while (next < keys.length) {
      const index = next++,
        key = keys[index]
      signal.throwIfAborted()
      try {
        const task = deadline || AbortSignal.any([signal, AbortSignal.timeout(8000)])
        task.throwIfAborted()
        const value = await timelyResult(task, () => one(key, task))
        task.throwIfAborted()
        batches[index] = value
      } catch {
        failed.push(key)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(keys.length, 6) }, worker))
  signal.throwIfAborted()
  // 轮流取项让小目录也能显示，保留较长的列表。
  const mixed = <T>(rows: T[][]) => {
    const result: T[] = []
    for (let n = 0; n < Math.max(0, ...rows.map((group) => group.length)); n++)
      for (const group of rows) if (n < group.length) result.push(group[n])
    return result
  }
  const ok = batches.filter(Boolean)
  return {
    ...(kind === 'programSearch' && { categories: [...new Set(ok.flatMap((x) => x.categories || []))] }),
    items: mixed(ok.map((x) => x.items)),
    songs: mixed(ok.map((x) => x.songs)),
    ...(kind === 'lyricSearch' && {
      lyricHits: Object.assign({}, ...ok.map((x) => x.lyricHits))
    }),
    notes: [
      ...new Set(
        kind === 'suggest' || kind === 'trends'
          ? mixed(ok.map((x) => x.notes || []))
          : ok.flatMap((x) => x.notes || [])
      )
    ],
    failed,
    more: keys.some(
      (key, i) =>
        (pageable(key, kind) || isRecommendation(kind)) &&
        !!batches[i] &&
        batches[i].more !== false &&
        (batches[i].items.length > 0 || batches[i].songs.length > 0 || batches[i].more === true)
    )
  }
}
