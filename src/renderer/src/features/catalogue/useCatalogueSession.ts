import { restoreResultFocus, captureResultFocus } from './resultFocus'
import { sectionNames } from './sectionNames'
import { restoredBatches, useBrowsePosition } from '../../ui/useBrowsePosition'
import { recall, remember as saveView, useRecord } from '../../ui/browseMemory'
import { viewId } from '../../../../core/browseMemory'
import { detailOffset, detailRank } from './DetailNavigation'
import { compareSections, sectionTerm, sourceSectionOwner } from '../../../../shared/sourceSections'
import { isRecommendation } from '../../../../shared/recommendations'
import { batchWindow } from '../../../../core/batches'
import { missedPages } from '../../../../core/appendPage'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { currentEntity, profileTabs } from '../../../../shared/profiles'
import { supports, sourceName, pageable } from '../../../../shared/catalogue'
import { entityKey, type Bridge } from '../../../../shared/model'
import type { CommentAuthor } from '../../../../shared/comments'
import { api } from '../../audio/audio'
import type { CatalogueRequest } from './SearchPanel'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { useArtworkMotion } from '../../lib/entityMotion'
import { useCatalogueHeader } from './useCatalogueHeader'
import { isLookup } from '../../../../shared/lookup'
import { artistSection, filterChoices, profileIdentity, type Result, type StationProps } from './catalogueResult'
import { useCatalogueTracks } from './useCatalogueTracks'
import { CataloguePaging, reconcileCollectionDirectory } from './cataloguePaging'
import { catalogueError, emptyCatalogue, emptyNotice, finishPreview, kugouFilters, lookupNotice } from './catalogueResponse'

export type CatalogueSession = ReturnType<typeof useCatalogueSession>

export function useCatalogueSession(props: StationProps) {
  const {
    s, en, source, request, entryMotion, saved, back, memoryScope, initialSection, onSection
  } = props
  const cn = (a: string, b: string) => (en ? b : a)
  const inDiscover = !request && !saved
  const kinds = sectionNames(source, en)
  const available = Object.entries(kinds).filter(([key]) => supports(source, key)).sort(compareSections)
  const [filterOpen, toggleFilter] = useState(false)
  const [filter, filterBy] = useState('')
  const filterInput = useRef<HTMLInputElement>(null)
  const tabs = useRef(new Map<string, { current: Result; trail: Result[] }>())
  const scope = 'online.' + (memoryScope ?? 'other') + '.' + source
  const [startSection] = useState(() => {
    const preferred = initialSection ?? (memoryScope && recall('tab', scope))
    return available.find(([key]) => key === preferred)?.[0] ?? available[0][0]
  })
  function rootTerm(id: string) {
    const value = memoryScope && recall('filter', scope + '.' + id)
    if (value && value.length <= 160 && !/[\\/?#@]|:\/\//.test(value)) return value
    return sectionTerm(source, id)
  }
  const tab = useRef(saved ? 'saved' : startSection)
  const episodePicker = useRef<HTMLSelectElement>(null)
  function position(result: Result): Result {
    if (result.source === 'XM') result = { ...result, episodeId: episodePicker.current?.value }
    const selection = selected.map((index) => ({ index, id: ids[index] }))
    // 离开时短批次可能仍在补齐。恢复时按可见尾部续载，避免重发中断请求。
    const deferFill = !saved && !history.current.length && (!request || !!result.ended)
    result = { ...result, selection, rangeStart: anchor.current, deferFill }
    return { ...result, filter, ...captureResultFocus(view.current) }
  }
  const restoring = useRef<Result | undefined>(undefined)
  function restorePage(page: Result) {
    restoring.current = page
    filterBy(page.filter || '')
    toggleFilter(!!page.filter)
    show(page)
  }
  function remember() {
    // 待完成筛选只是占位，切换标签后请求失效，不能缓存为空页。
    if (result?.pendingView || msg) {
      tabs.current.delete(tab.current)
      return
    }
    if (result)
      tabs.current.set(tab.current, {
        current: position(result),
        trail: history.current
      })
  }
  function choose(id: string) {
    // 刷新有独立按钮，重复点击不重置游标、取消筛选或重载首页。
    if (id === tab.current && !history.current.length) return
    resumeDetail.current = undefined
    if (memoryScope) saveView('tab', scope, id)
    onSection?.(id)
    remember()
    tab.current = id
    const page = tabs.current.get(id)
    if (!page) {
      history.current = []
      show(undefined)
      filterBy('')
      toggleFilter(false)
      void load(id, rootTerm(id))
      return
    }
    pages.begin()
    status('')
    wait(false)
    error('')
    history.current = page.trail
    restorePage({ ...page.current })
  }
  const [retryStatus, status] = useState('')
  const [result, show] = useState<Result>(),
    [msg, error] = useState(''),
    [fetching, wait] = useState(false)
  const [pages] = useState(() => new CataloguePaging(api))
  const history = useRef<Result[]>([]),
    view = useRef<HTMLDivElement>(null)
  const loading = fetching || result?.loadingKey != null
  const rootView = !!memoryScope && !history.current.length && result?.kind === tab.current && !result?.pendingView
  const sectionKey = scope + '.' + tab.current
  useRecord('text', sectionKey, filter, rootView && !msg)
  const resumeDetail = useRef(!!memoryScope && s.prefs.rememberDetails ? recall('detail', sectionKey) : undefined)
  useLayoutEffect(() => {
    if (!memoryScope || !result || result.pendingView || msg) return
    const target = resumeDetail.current
    resumeDetail.current = undefined
    if (target && rootView && tab.current === startSection) {
      const item = result.items.find((entry) => viewId(entityKey(entry)) === target)
      if (item && ['album','artist','playlist','radio','rank'].includes(item.kind) &&
          supports(item.source || source, item.kind + 'Id')) {
        void load(item.kind + 'Id', item.id, 1, item.name, true, item.source || source)
        return
      }
    }
    if (rootView) saveView('detail', sectionKey, '')
    else if (history.current.length === 1) {
      const item = history.current[0].items.find((entry) =>
        currentEntity(result, entry.source || source, entry.kind, entry.id))
      if (item) saveView('detail', sectionKey, viewId(entityKey(item)))
    }
  }, [result, msg])
  const { collections } = useMotion(s.prefs)
  usePaneMotion(view, tab.current, collections)
  const localMotion = useArtworkMotion(collections)
  const covers = entryMotion ?? localMotion
  const captureCover = covers.capture
  const returning = useRef<Result | null>(null)
  // 测量目标前恢复滚动和焦点，避免快速重开时延迟回调移动其他结果。
  useLayoutEffect(() => {
    const node = view.current
    const previous = returning.current
    returning.current = null
    if (!node || !result) return
    node.scrollTop = result.y
    if (previous === result) restoreResultFocus(node, result)
  }, [result])
  const positionKey = (kind: string, term: string, text: string) =>
    scope + '.' + kind + '.' + viewId(term + '\n' + text)
  // 同级视图从可见卡片或吸顶标签下首行开始，返回操作另行恢复精确行。
  const scrollKey = result && !result.pendingView && !result.detailCard && (result.items.length || result.songs.length)
    ? rootView ? positionKey(result.kind, result.term, filter)
      : result.kind === 'saved' ? 'favorites.' + saved?.kind
      : !request && memoryScope ? sectionKey + '.detail.' + viewId(result.source + ':' + result.kind + ':' + result.term) : ''
    : ''
  const itemCount = Math.max(result?.items.length ?? 0, result?.songs.length ?? 0)
  const portions = batchWindow(s.prefs.pageSize, result?.batches ?? 1, itemCount)
  const batched =
    !!result && !result.xm?.latestByAlbum && !filter && result.kind !== 'saved' && !result.kind.endsWith('Id') && result.kind !== 'tags'
  // 主动打开卡片从页头开始，返回时沿用本次访问的精确位置。两者仍记录后续滚动，供重启恢复。
  const resumeScroll = !result?.fromCover && restoring.current !== result
  useBrowsePosition(view, scrollKey, rootView && batched ? { visible: Math.min(itemCount, portions.limit) } : undefined,
    undefined, resumeScroll)
  useLayoutEffect(() => {
    if (result) covers.arrive(view.current, { pending: result.pendingView })
  }, [result, covers])
  const section = result?.kind ?? tab.current
  const station = result?.source ?? source
  const [tagRefresh, reloadTags] = useState(0)
  const canPage =
    !!result && (pageable(result.source, result.kind) || !!(result.term && isRecommendation(result.kind)))
  const appended = useRef<Result | undefined>(undefined)
  const tracks = useCatalogueTracks({
    s, saved, send: props.send, playingPage: props.playingPage, result, filter, appended, restoring,
    limit: batched ? portions.limit : undefined
  })
  const { selected, anchor, ids, canPlay } = tracks
  const { count, header } = useCatalogueHeader(props, section, result, history.current)
  const { views, profileTerm, rankId, preview, rememberCount, detailCounts, detail } = header
  async function moreResults(current: Result) {
    if (batched && portions.pending) {
      const next = { ...current, batches: portions.next, y: view.current?.scrollTop || 0 }
      appended.current = next
      show(next)
      return
    }
    const page = await pages.append(
      current, batched ? portions.next : current.batches, () => view.current?.scrollTop || 0, request?.fromPlayer
    )
    if (!page || !pages.current(page.key)) return
    if (!page.next) {
      await load(current.kind, current.term, 1, current.name, false, current.source, true, current.programCategory)
      return
    }
    appended.current = page.next
    show(page.next)
  }
  const [attempt, setAttempt] = useState<() => void>()
  const [inspectEmpty, setInspectEmpty] = useState<() => void>()
  async function retrySite(site: string) {
    if (!result || loading || !result.failed?.includes(site)) return
    const key = pages.begin()
    wait(true)
    status('')
    try {
      const page = await pages.retry(key, result, site, () => view.current?.scrollTop || 0, request?.fromPlayer)
      if (!page || !pages.current(key)) return
      appended.current = page.next
      show(page.next)
      if (page.empty)
        status(sourceName(site) + cn(' 没有匹配结果', ' returned no matches'))
    } catch {
      if (pages.current(key))
        status(sourceName(site) + cn(' 仍不可用，可再次重试', ' remains unavailable. Try again.'))
    } finally {
      if (pages.current(key)) wait(false)
    }
  }
  function settlePreview(key: number, data?: import('../../../../shared/lookup').SearchPage) {
    history.current = history.current.map((entry) => finishPreview(entry, key, data))
    const y = view.current?.scrollTop || 0
    show((entry) => entry && finishPreview(entry, key, data, y))
  }
  async function load(
    kind: string,
    term: string = sectionTerm(source, kind),
    page = 1,
    name = kinds[kind],
    intent: boolean | 'replace' | 'cover' = false,
    target = source,
    force = false,
    programCategory = '',
    author?: CommentAuthor,
    originalOrder=result?.originalOrder??false
  ) {
    const fromCover = intent === 'cover'
    const push = fromCover ? true : intent
    if (!force && page === 1 && !msg && !request && !saved &&
        kind === tab.current && result?.kind === kind && result.source === target && result.term === term &&
        !history.current.length && push !== true) return
    if (push === true && kind.endsWith('Id') && currentEntity(result, target, kind.slice(0, -2), term)) return
    // 请求前先提交用户最终选择。被打断的请求不会渲染结果，详情编号也不能用作筛选。
    const atRoot = memoryScope && page === 1 && push !== true && !history.current.length &&
      kind === tab.current && target === source
    const changingFilter = atRoot && result?.kind === kind && result.term !== term
    if (changingFilter && !force) {
      resumeDetail.current = undefined
      saveView('filter', sectionKey, term)
      saveView('detail', sectionKey, '')
    }
    const sameDetail = push === 'replace' && result?.source === target && (
      (views.includes(artistSection(kind)) && profileIdentity(kind, term).id === profileTerm) ||
      (rankId && rankId === detailRank(target, kind, term))
    )
    const detailCard = sameDetail && result
      ? result.detailCard ?? { info: result.album, preview, count }
      : undefined
    if (detailCard && result) {
      name = result.name
      author = result.author
    }
    const startY = detailCard ? detailOffset(view.current) : 0
    const choices = push === 'replace' || (force && result?.kind === kind && result.term === term)
      ? filterChoices(result, kind, term)
      : {}
    const key = pages.begin()
    if (force && isRecommendation(kind)) reloadTags((n) => n + 1)
    status('')
    wait(true)
    // 请求完成前目标页即占满面板，加载、重试和离线时都能返回。
    const root = !push && kind === tab.current && result?.kind !== kind &&
      (sourceSectionOwner(kind) === target || (atRoot && isRecommendation(kind)))
    const filtering = changingFilter && isRecommendation(kind)
    if (page === 1 && (push || root || filtering || (!result && (kind.endsWith('Id') || request?.name)))) {
      if (push === true && result && !(loading && result.pendingView)) {
        history.current = [...history.current.slice(-23), position(result)]
      }
      filterBy('')
      // 占位页收到列表前可能再度导航。
      show({
        ...(filtering ? { categories: result?.categories } : choices),
        items: [], songs: [], kind, term, name, page, source: target, detailCard, y: startY,
        more: false, author, pendingView: true, pendingActions: push === 'replace' && (result?.pendingActions || canPlay)
      })
      toggleFilter(false)
    }
    if (author?.local) {
      wait(false)
      error('')
      return
    }
    setInspectEmpty(undefined)
    setAttempt(() => () => void load(kind, term, page, name, detailCard ? 'replace' : false, target, true, programCategory, author, originalOrder))
    error('')
    let previewed = false
    const interactive = !push && !request?.fromPlayer && !request?.name && request?.kind === kind && isLookup(kind)
    try {
      const data = interactive ? await api.lookup({
        kind, term, page, source: target, category: programCategory, retry: force, originalOrder
      }, partial => {
        if (!pages.current(key)) return
        previewed = true
        filterBy('')
        show({ ...partial, loadingKey: key, kind, term, page, name, source: target,
          programCategory, originalOrder, fromCover, y: 0, more: false })
      }) : undefined
      if (data && previewed && !pages.current(key)) return settlePreview(key, data)
      const response: Awaited<ReturnType<Bridge['discover']>> =
        kind === 'saved'
          ? { items: s.favorites, songs: [] }
          : data ?? await api.discover(kind, term, page, target, force, {
              category: programCategory,
              fromPlayer: request?.fromPlayer
            }, (rows) => {
              if (!pages.current(key)) return
              previewed = true
              filterBy('')
              show({ items: [], songs: rows, kind, term, page, name, source: target, author, detailCard, y: detailCard ? view.current?.scrollTop || 0 : 0, more: false })
            })
      if (!pages.current(key)) return
      const { items, songs, notes, failed, more, total, photos, categories, album, ncGap, bili, kg, xm } = response
      const firstId = !!request?.byId && !history.current.length && request.kind === kind &&
        request.term === term && request.source === target && page === 1 && !push && !previewed && !data
      // 详情和分页用正式 MID，首次请求的重试闭包仍须持有输入的数字编号。
      const artistMid = kind === 'artistId' && target === 'QQ' ? response.artistMid : undefined
      const identity = { term: artistMid ?? term, name: artistMid && name === term ? artistMid : name }
      if (!detailCard && emptyCatalogue(response, kind, term, target, firstId, data)) {
        if (firstId) {
          if (failed?.length) error(cn('音源未能返回数据', 'The source did not respond'))
          else if (profileTabs(target, kind, term).length > 1) {
            // 首个分类没有公开条目并不意味着整个资料页为空，仍允许访问其他分类。
            setInspectEmpty(() => () => show({ items: [], songs: [], kind, ...identity, page, source: target, more: false, y: 0 }))
          }
          return
        }
        if (!data) error(emptyNotice(cn, target, term, failed))
        if (page === 1 && (data || isRecommendation(kind) || categories?.length))
          show({
            ended: data?.ended,
            responded: data?.responded,
            querySnapshot: data?.querySnapshot,
            sourcesExcluded: data?.sourcesExcluded,
            issues: data?.issues,
            originalOrder,
            items: [],
            songs: [],
            kind,
            term,
            name,
            page,
            source: target,
            y: 0,
            more: false,
            failed,
            pending: missedPages(undefined, page, failed),
            categories: choices.categories?.length ? choices.categories : categories,
            programCategory
          })
        return
      }
      if (kind !== 'saved') for (const item of items) detailCounts.current.delete(entityKey(item))
      if (album) rememberCount(album)
      const text = atRoot ? recall('text', scope + '.' + kind) ?? '' : ''
      if (!previewed) {
        filterBy(text)
        toggleFilter(!!text)
      }
      const next:Result={
        fromCover,
        batches: atRoot && !text
          ? restoredBatches(positionKey(kind, term, text), Math.max(items.length, songs.length), s.prefs.pageSize)
          : undefined,
        ended:data?.ended, responded:data?.responded, issues:data?.issues, originalOrder, querySnapshot: data?.querySnapshot,
        items,
        songs,
        ncGap,
        album,
        kg: kugouFilters(kg, choices),
        xm,
        bili,
        notes,
        failed,
        pending: missedPages(undefined, page, failed),
        more,
        total,
        photos,
        categories: choices.categories?.length ? choices.categories : categories,
        programCategory,
        author,
        kind,
        ...identity,
        page,
        source: target,
        detailCard,
        y: previewed || detailCard ? view.current?.scrollTop || 0 : 0
      }
      if (previewed) next.settledKey = key
      if (data && !items.length && !songs.length && data.failed.length)
        status(lookupNotice(cn, data))
      show(reconcileCollectionDirectory(next))
    } catch (e) {
      if (previewed) settlePreview(key)
      if (pages.current(key)) {
        if (page === 1 && isRecommendation(kind))
          show({ items: [], songs: [], kind, term, name, page, source: target, y: 0, more: false })
        const reason = /catalog-(\w+)/.exec(String(e))?.[1]
        if (target === 'DB' && page === 1 && kind === 'radioId' && reason === 'restricted') {
          const film = history.current.at(-1)?.items.find(
            (t) => t.source === 'DB' && t.kind === 'radio' && t.id === term
          )
          if (film?.image) {
            show({ items: [], songs: [], kind, term, name, page, source: target, detailCard, y: startY, more: false,
              photos: [{ src: 'light://art/tile-' + entityKey(film), title: film.name }] })
            status(cn('图集受限，仅显示搜索海报', 'Gallery restricted. Showing the search poster.'))
            return
          }
        }
        error(catalogueError(cn, reason, { target, kind, term }))
      }
    } finally {
      if (interactive && page === 1) props.onLookupSettled?.(request.id)
      if (pages.current(key)) wait(false)
    }
  }
  function openKugou(kind: string, id: string, label: string) {
    const parent = history.current.at(-1)
    if (result?.kind === 'kgBookSearch' && kind === 'kgBooksId' && parent?.kind === kind)
      return pop()
    const sample = kind === 'kgSheetsId' && /^pick_\d+_[1-9]\d*$/.test(id)
    if (!sample && kind === 'kgSheetsId' && parent?.kind === kind) {
      // 合集样例列表属于详情，跨分区离开时也须清除合集保存的父页。
      if (parent.term === id) return pop()
      history.current.pop()
    }
    const child = sample || (kind === 'kgBookSearch' && result?.kind !== kind)
    const name = result && artistSection(kind).startsWith('artist') ? result.name : label
    void load(kind, id, 1, name, child ? true : 'replace', 'KG')
  }
  function pop() {
    pages.begin()
    status('')
    wait(false)
    error('')
    captureCover(view.current?.querySelector<HTMLImageElement>('.playlist-cover'))
    const r = history.current.pop()
    if (r) {
      returning.current = r
      restorePage(r)
    } else back()
  }
  useEffect(() => {
    if (request?.coverOrigin) captureCover(request.coverOrigin)
    if (saved) void load('saved')
    else if (request)
      void load(
        request.kind,
        request.term,
        1,
        request.name || request.term,
        false,
        request.source,
        false,
        '',
        request.author
      )
    else {
      onSection?.(startSection)
      void load(startSection, rootTerm(startSection))
    }
    return () => {
      pages.begin()
      if (request && isLookup(request.kind) && !request.fromPlayer && !request.name)
        api.cancelLookup(request.kind)
    }
  }, [])

  function openFilter() {
    toggleFilter(true)
    requestAnimationFrame(() => filterInput.current?.focus())
  }

  function visit(target: Pick<CatalogueRequest, 'kind' | 'term' | 'name' | 'source'>) {
    void load(target.kind, target.term, 1, target.name, true, target.source)
  }

  const active = tab.current
  const sourceRoot = !detail && sourceSectionOwner(active) === source
  const sheetSection = sourceRoot && active === 'kgSheetsId'
  return {
    result, loading, attempt, msg, retryStatus, canPage, batched, portions,
    view, episodePicker, captureCover, load, pop, retrySite, moreResults, visit, openKugou, tracks,
    nav: { section, station, active, kinds, sourceRoot, sheetSection, inDiscover, available, choose, tagRefresh, reloadTags },
    search: { filter, filterBy, filterOpen, toggleFilter, filterInput, openFilter },
    header: { ...header, inspectEmpty }
  }
}
