import { appendPage, restoredPage } from '../../../../core/appendPage'
import { pageable } from '../../../../shared/catalogue'
import { entityKey, type Bridge } from '../../../../shared/model'
import type { SearchPage } from '../../../../shared/lookup'
import { appendCatalogue } from './appendCatalogue'
import type { Result } from './catalogueResult'

type CatalogueApi = Pick<Bridge, 'lookup' | 'discover'>
type Page = Awaited<ReturnType<Bridge['discover']>>

function isCollectionDirectory(result: Result) {
  return result.source === 'BI' && result.kind === 'userCollectionsId'
}

// 目录排序变化可能让相邻两页部分重叠。保留已返回的卡片，按原页码手动补查。
export function reconcileCollectionDirectory(
  result: Result,
  { overlap, retry, response = result }: { overlap?: boolean; retry?: number; response?: Pick<Page, 'bili'> } = {}
): Result {
  if (!isCollectionDirectory(result)) return result
  const { source, total, page } = result
  // 这里只核对一个来源。整页更新会把其他来源的同页缺口也视为已恢复。
  const pending = { ...result.pending }
  const pages = new Set(pending[source])
  const complete = total != null && result.items.length >= total
  if (complete) pages.clear()
  else if (overlap) {
    pages.add(page - 1)
    pages.add(page)
  } else if (response.bili?.partial === 'directoryPreview') {
    // 只看本次响应，上一页的空间首页标记不能让正常的下一页也进入重试队列。
    pages.add(retry ?? page)
  } else if (total != null && result.more === false) {
    // 末页仍有缺口时，优先补查重叠页，将补过的页移到队尾。
    if (retry != null || !pages.size) pages.add(retry ?? page)
  } else if (!pages.size && result.bili?.partial !== 'directoryPreview') return result
  if (pages.size) pending[source] = [...pages]
  else delete pending[source]
  const bili = pages.size ? { ...result.bili, partial: 'directoryPreview' as const }
    : result.bili?.partial === 'directoryPreview' ? undefined : result.bili
  return { ...result, bili, more: complete ? false : result.more, failed: Object.keys(pending), pending }
}

// 补页只修复指定来源的指定缺口，旧页的回复不能改变当前页已经确定的末页状态。
export function restoreCataloguePage(
  current: Result,
  site: string,
  page: number,
  data: Page,
  y: number
): Result {
  if (data.failed?.includes(site)) throw Error('unavailable')
  const pending = restoredPage(current.pending, site, page)
  const issues = current.issues && { ...current.issues }
  if (issues && !pending[site]) delete issues[site]
  const latest = page === current.page
  const canContinue =
    pageable(site, current.kind) &&
    data.more !== false &&
    !!(data.songs.length || data.items.length || data.more)
  let ended = current.ended
  if (latest && ended) {
    ended = canContinue ? ended.filter((key) => key !== site) : Array.from(new Set([...ended, site]))
  }
  const result: Result = {
    ...current,
    ended,
    issues,
    responded: (current.responded ?? 0) + (page === 1 ? 1 : 0),
    categories: data.categories?.length ? data.categories : current.categories,
    items: appendPage(current.items, data.items, entityKey),
    songs: appendPage(current.songs, data.songs, (t) => t.id),
    notes: Array.from(new Set([...(current.notes || []), ...(data.notes || [])])),
    failed: Object.keys(pending),
    pending,
    more: current.more || (latest && canContinue),
    y
  }
  if (site === current.source && isCollectionDirectory(current)) {
    if (latest) {
      result.total = data.total ?? current.total
      result.more = canContinue
    }
    return reconcileCollectionDirectory(result, { retry: page, response: data })
  }
  return result
}

// 首屏、翻页与补页共用访问序号。返回同一资源时也必须使先前的请求失效。
export class CataloguePaging {
  private serial = 0
  private pending?: Result
  private retryDirectory?: Result
  constructor(private readonly api: CatalogueApi) {}

  begin() {
    this.pending = undefined
    this.retryDirectory = undefined
    return ++this.serial
  }

  current(key: number) {
    return key === this.serial
  }

  private async read(result: Result, page: number, fromPlayer?: boolean, site?: string) {
    const { kind, term, originalOrder, programCategory: category } = result
    const source = site ?? result.source
    let lookup: SearchPage | undefined
    if (result.ended) {
      lookup = await this.api.lookup({
        ...(result.querySnapshot && { querySnapshot: result.querySnapshot }),
        kind,
        term,
        page,
        source,
        category,
        originalOrder,
        ...(site ? { retry: true } : { ended: result.ended })
      })
    }
    const response: Page =
      lookup ?? (await this.api.discover(kind, term, page, source, !!site, { category, fromPlayer }))
    return { response, lookup }
  }

  async append(result: Result, batches: number | undefined, top: () => number, fromPlayer?: boolean) {
    if (this.pending === result) return
    const retrySite = this.retryDirectory === result ? result.source : undefined
    const key = this.begin()
    this.pending = result
    try {
      const { response, lookup } = await this.read(result, result.page + 1, fromPlayer, retrySite)
      if (!this.current(key)) return
      const next = appendCatalogue(result, response, lookup, batches, top())
      if (next && isCollectionDirectory(result)) {
        const added = next.items.length - result.items.length
        const missing = next.total != null ? next.items.length < next.total : response.items.length > 0
        // 没有新增卡片时保留原页和滚动位置，仅在手动重试时跳过缓存。
        if (!next.more && !added && missing) throw Error('unavailable')
        const overlap = added > 0 && added < response.items.length
        return { key, next: reconcileCollectionDirectory(next, { overlap, response }) }
      }
      // 来源换榜期或游标类型发生变化，只有仍属于本次访问的任务可请求从首页重载。
      return { key, next }
    } catch (error) {
      if (!this.current(key)) return
      // 手动刷新失败时原缓存仍可能是那张重复页，下一次重试仍需重新读取。
      if (isCollectionDirectory(result)) this.retryDirectory = result
      throw error
    } finally {
      if (this.current(key)) this.pending = undefined
    }
  }

  async retry(key: number, result: Result, site: string, top: () => number, fromPlayer?: boolean) {
    const page = result.pending?.[site]?.[0] ?? result.page
    const { response } = await this.read(result, page, fromPlayer, site)
    if (!this.current(key)) return
    const next = restoreCataloguePage(result, site, page, response, top())
    const empty = !response.items.length && !response.songs.length && !response.notes?.length
    return { next, empty }
  }
}
