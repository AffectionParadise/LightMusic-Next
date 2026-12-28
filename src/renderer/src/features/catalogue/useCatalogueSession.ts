import { sectionNames } from './sectionNames'
import { restoredBatches, useBrowsePosition } from '../../ui/useBrowsePosition'
import { recall, remember as saveView, useRecord } from '../../ui/browseMemory'
import { viewId } from '../../../../core/browseMemory'
import { detailOffset, detailRank } from './DetailNavigation'
import { compareSections, sectionTerm, sourceSectionOwner } from '../../../../shared/sourceSections'
import { favoritePlaylistTag, favoriteVideoTag, localVideoFeed, isRecommendation } from '../../../../shared/recommendations'
import { batchWindow } from '../../../../core/batches'
import { appendPage, missedPages, restoredPage } from '../../../../core/appendPage'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PlaylistInfo } from '../../../../shared/playlist'
import type { Entity } from '../../../../shared/model'
import { currentEntity, profileTabs } from '../../../../shared/profiles'
import { supports, sourceName, pageable } from '../../../../shared/catalogue'
import { entityKey } from '../../../../shared/model'
import type { CommentAuthor } from '../../../../shared/comments'
import { api } from '../../audio/audio'
import type { CatalogueRequest } from './SearchPanel'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { useArtworkMotion } from '../../lib/entityMotion'
import { entityPageTitle } from './PlaylistHeader'
import { anotherPage, isLookup, repeatedSites } from '../../../../shared/lookup'
import { artistSection, filterChoices, profileIdentity, type Result, type StationProps } from './catalogueResult'
import { useCatalogueTracks } from './useCatalogueTracks'

const focusTargets = 'button:not(:disabled),[tabindex="0"],a[href]'
function restoreResultFocus(node: HTMLDivElement, r: Result) {
  const point = r.focused
  const row = point && node.querySelector<HTMLElement>('[data-result-id="' + CSS.escape(point.key) + '"]')
  if (point && row) {
    node.scrollTop += row.getBoundingClientRect().top - node.getBoundingClientRect().top - point.offset
    const target = row.querySelectorAll<HTMLElement>(focusTargets)[point.part] ?? row
    target.focus({ preventScroll: true })
    return
  }
  if (point && r.kind === 'saved') {
    const entries = node.querySelectorAll<HTMLElement>('[data-favorite-key]')
    const neighbor = entries[Math.min(point.index, entries.length - 1)]
    const fallback =
      neighbor?.querySelector<HTMLElement>(focusTargets) ??
      document.querySelector<HTMLElement>('.favorite-tabs [aria-current]')
    fallback?.focus({ preventScroll: true })
    fallback?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    return
  }
  if (r.focusAt != null && r.focusAt >= 0)
    node.querySelectorAll<HTMLElement>(focusTargets)[r.focusAt]?.focus({ preventScroll: true })
}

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
  // 返回和切换标签时直接恢复已序列化卡片。保留快照中的详情数量，直到新结果替换。
  const detailCounts = useRef(new Map<string, number>())
  const rememberCount = useCallback((info: PlaylistInfo) => {
    const count = info.plays ?? info.item.plays
    if (info.partial || count == null) return
    const key = entityKey(info.item)
    const counts = detailCounts.current
    counts.delete(key)
    if (counts.size >= 96) counts.delete(counts.keys().next().value!)
    counts.set(key, count)
  }, [])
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
    const active = document.activeElement
    const row = active?.closest<HTMLElement>('[data-result-id]')
    const y = view.current?.scrollTop || 0
    const focusAt = Array.from(view.current?.querySelectorAll(focusTargets) ?? []).findIndex(el => el === active)
    if (!row || !view.current?.contains(row)) return { ...result, filter, y, focusAt, focused: undefined }
    return { ...result, filter, y, focusAt, focused: {
      key: row.dataset.resultId!,
      index: Array.from(view.current.querySelectorAll('[data-result-id]')).indexOf(row),
      part: Array.from(row.querySelectorAll(focusTargets)).findIndex(el => el === active),
      offset: row.getBoundingClientRect().top - view.current.getBoundingClientRect().top
    }}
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
    token.current++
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
  const history = useRef<Result[]>([]),
    token = useRef(0),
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
  const { profile: profileKind, id: profileTerm } = profileIdentity(section, result?.term ?? '')
  const views = result && !result.author?.local ? profileTabs(result.source, profileKind, profileTerm) : []
  const rankId = result && detailRank(result.source, result.kind, result.term)
  const artistView = !!views.length && profileKind.startsWith('artist')
  const detail = !!(history.current.length || request)
  const entityPage = !!(
    (history.current.length && result?.kind !== 'byTag') ||
    request?.name ||
    request?.kind.endsWith('Id')
  )
  const matchesDetail = (item: Entity) =>
    currentEntity(result, item.source || 'NC', item.kind, item.id)
  const cardPreview = result?.kind.endsWith('Id')
    ? history.current.at(-1)?.items.find(matchesDetail) ?? s.favorites.find(matchesDetail)
    : undefined
  const previewCount = cardPreview && detailCounts.current.get(entityKey(cardPreview))
  const preview = result?.detailCard?.preview ??
    (cardPreview && previewCount != null ? { ...cardPreview, plays: previewCount } : cardPreview)
  const galleryDetail = result?.source === 'DB' && /^(artist|radio).*Id$/.test(result.kind)
  const photoCount = result?.photos?.length
  const loaded = photoCount ?? result?.songs.length
  const count =
    result && (result.total != null || loaded)
      ? { value: result.total ?? loaded ?? 0, loaded: result.total == null, photos: photoCount != null }
      : undefined
  const cardCount = result?.detailCard ? result.detailCard.count : count
  const detailId = rankId || profileTerm
  const pageTitle =
    result?.kind.endsWith('Id') && (!result.name || result.name === detailId)
      ? entityPageTitle(rankId ? 'rankId' : profileKind, result.source, detailId, en)
      : ''
  async function moreResults(current: Result) {
    if (batched && portions.pending) {
      const next = { ...current, batches: portions.next, y: view.current?.scrollTop || 0 }
      appended.current = next
      show(next)
      return
    }
    const key = ++token.current
    const { kind, term, source } = current
    const page = current.page + 1
    const data = current.ended
      ? await api.lookup({
          kind,
          term,
          page,
          source,
          ended: current.ended,
          category: current.programCategory,
          originalOrder: current.originalOrder
        })
      : undefined
    const ended = data ? repeatedSites([...current.items, ...current.songs], data) : undefined
    const r = data
      ? { ...data, photos: undefined, ncGap: undefined, kg: undefined, xm: undefined }
      : await api.discover(kind, term, page, source, false, {
          category: current.programCategory,
          fromPlayer: request?.fromPlayer
        })
    if (key !== token.current) return
    if (r.failed?.length && !r.items.length && !r.songs.length && !r.photos?.length && !r.notes?.length)
      throw Error('unavailable')
    // 音源在跨页间恢复时不能混用两套游标。
    if (kind === 'xmLatest' && !!current.xm?.latestByAlbum !== !!r.xm?.latestByAlbum) {
      await load(kind, term, 1, current.name, false, source, true)
      return
    }
    const previousPeriod = current.songs[0]?.chart?.period
    const period = r.songs[0]?.chart?.period
    if (previousPeriod && period && previousPeriod !== period) {
      await load(kind, term, 1, current.name, false, source, true)
      return
    }
    const items = appendPage(current.items, r.items, entityKey)
    // 歌单有序，相邻页相同编号可能对应不同位置。
    const songs =
      (kind === 'albumId' || kind === 'playlistId') &&
      r.songs.length &&
      (r.total != null || current.total != null || (kind === 'playlistId' && source === 'YY'))
        ? [...current.songs, ...r.songs]
        : appendPage(current.songs, r.songs, (t) => t.id)
    const photos = r.photos ? appendPage(current.photos || [], r.photos, (t) => t.src) : current.photos
    const notes = r.notes ? appendPage(current.notes || [], r.notes, (t) => t) : current.notes
    const subjects = r.xm?.subjects && appendPage(current.xm?.subjects || [], r.xm.subjects, t => t.id)
    const added =
      (subjects?.length || 0) > (current.xm?.subjects?.length || 0) ||
      !!r.kg?.unavailable ||
      items !== current.items ||
      songs !== current.songs ||
      (photos?.length || 0) > (current.photos?.length || 0) ||
      (notes?.length || 0) > (current.notes?.length || 0)
    const pending = missedPages(current.pending, page, r.failed)
    const merged: Result = {
      ...current,
      xm: subjects ? { ...current.xm, subjects } : current.xm?.latestByAlbum
        ? { ...current.xm, missingUpdates: (current.xm.missingUpdates || 0) + (r.xm?.missingUpdates || 0) }
        : current.xm,
      kg: r.kg?.unavailable
        ? {
            ...current.kg,
            unavailable: (current.kg?.unavailable || 0) + r.kg.unavailable,
            unavailablePositions: [
              ...(current.kg?.unavailablePositions || []),
              ...(r.kg.unavailablePositions || [])
            ]
          }
        : current.kg,
      bili: 'bili' in r && r.bili ? r.bili : current.bili,
      ncGap: r.ncGap ? {
        positions: [...(current.ncGap?.positions || []), ...r.ncGap.positions],
        unlisted: r.ncGap.unlisted
      } : current.ncGap,
      issues: data ? { ...current.issues, ...data.issues } : current.issues,
      ended,
      batches: batched ? portions.next : current.batches,
      deferFill: false,
      items,
      songs,
      photos,
      notes,
      emptyPages: added ? 0 : (current.emptyPages || 0) + 1,
      more:
        (data && ended ? anotherPage(data,ended) : r.more !== false) &&
        (added ||
          (source === 'YY' && localVideoFeed(term) && r.more === true) ||
          !!(
            r.more &&
            !current.emptyPages &&
            !r.items.length &&
            !r.songs.length &&
            !r.photos?.length &&
            !r.notes?.length
          )),
      total: r.total ?? current.total,
      pending,
      failed: Object.keys(pending),
      categories: r.categories?.length ? r.categories : current.categories,
      page,
      y: view.current?.scrollTop || 0
    }
    appended.current = merged
    show(merged)
  }
  const [attempt, setAttempt] = useState<() => void>()
  async function retrySite(site: string) {
    if (!result || loading || !result.failed?.includes(site)) return
    const key = ++token.current
    wait(true)
    status('')
    try {
      const page = result.pending?.[site]?.[0] ?? result.page
      const data = result.ended ? await api.lookup({kind:result.kind,term:result.term,page,source:site,retry:true,category:result.programCategory}) : await api.discover(result.kind, result.term, page, site, true, {
        fromPlayer: request?.fromPlayer,
        category: result.programCategory
      })
      if (token.current !== key) return
      if (data.failed?.includes(site)) throw Error('unavailable')
      const pending = restoredPage(result.pending, site, page)
      const updated={
        ...result,
        ended: page===result.page&&data.more?result.ended?.filter(key=>key!==site):result.ended,
        responded: (result.responded??0)+(page===1?1:0),
        categories: data.categories?.length ? data.categories : result.categories,
        items: appendPage(result.items, data.items, entityKey),
        songs: appendPage(result.songs, data.songs, (t) => t.id),
        notes: Array.from(new Set([...(result.notes || []), ...(data.notes || [])])),
        failed: Object.keys(pending),
        pending,
        more:
          result.more ||
          (page === result.page &&
            pageable(site, result.kind) &&
            data.more !== false &&
            !!(data.songs.length || data.items.length)),
        y: view.current?.scrollTop || 0
      }
      appended.current=updated
      show(updated)
      if (!data.items.length && !data.songs.length && !data.notes?.length)
        status(sourceName(site) + cn(' 没有匹配结果', ' returned no matches'))
    } catch {
      if (token.current === key)
        status(sourceName(site) + cn(' 仍不可用，可再次重试', ' remains unavailable. Try again.'))
    } finally {
      if (token.current === key) wait(false)
    }
  }
  // 详情停留超过预览请求时保留保存位置，提前返回时保留实时滚动位置。
  function settlePreview(key: number, data?: import('../../../../shared/lookup').SearchPage) {
    const complete = (entry: Result): Result => ({
      ...entry, ...data, loadingKey: undefined, settledKey: key, incomplete: !data,
      pending: data ? missedPages(undefined, entry.page, data.failed) : entry.pending
    })
    history.current = history.current.map((entry) => entry.loadingKey === key ? complete(entry) : entry)
    const y = view.current?.scrollTop || 0
    show((entry) => entry?.loadingKey === key ? { ...complete(entry), y } : entry)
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
    const key = ++token.current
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
    setAttempt(() => () => void load(kind, term, page, name, detailCard ? 'replace' : false, target, true, programCategory, author))
    error('')
    let previewed = false
    try {
      const interactive=!push&&!request?.fromPlayer&&!request?.name&&request?.kind===kind&&isLookup(kind)
      const data=interactive?await api.lookup({kind,term,page,source:target,category:programCategory,retry:force,originalOrder},partial=>{
        if (key !== token.current) return
        previewed=true
        filterBy('')
        show({...partial,loadingKey:key,kind,term,page,name,source:target,programCategory,originalOrder,fromCover,y:0,more:false})
      }):undefined
      if (data && previewed && key !== token.current) return settlePreview(key, data)
      const { items, songs, notes, failed, more, total, photos, categories, album, ncGap, bili, kg, xm } =
        kind === 'saved'
          ? {
              items: s.favorites,
              bili:undefined,
              ncGap: undefined,
              album: undefined,
              songs: [],
              notes: undefined,
              failed: undefined,
              photos: undefined,
              kg: undefined,
              xm: undefined,
              categories: undefined,
              more: undefined,
              total: undefined
            }
          : data?{...data,photos:undefined,album:undefined,ncGap:undefined,bili:undefined,kg:undefined,xm:undefined}:await api.discover(kind, term, page, target, force, {
              category: programCategory,
              fromPlayer: request?.fromPlayer
            }, (rows) => {
              if (key !== token.current) return
              previewed = true
              filterBy('')
              show({ items: [], songs: rows, kind, term, page, name, source: target, author, detailCard, y: detailCard ? view.current?.scrollTop || 0 : 0, more: false })
            })
      if (key !== token.current) return
      if (
        !data?.failed.length &&
        !songs.length &&
        !items.length &&
        !notes?.length &&
        !photos?.length &&
        !bili &&
        !kg && !xm &&
        !album && !ncGap &&
        kind !== 'saved' &&
        !(more && (kind.endsWith('Id') || (target === 'KG' && kind === 'mvTop') ||
          (target === 'YY' && localVideoFeed(term)))) &&
        !(target === 'QQ' && ['related', 'programSearch', 'qqLists'].includes(kind)) &&
        !detailCard && !profileTabs(target, kind, term).length
      ) {
        if (!data) error(
          failed?.length
            ? cn('未能加载 ', 'Unavailable ') + failed.map(sourceName).join(' · ')
            : term === favoritePlaylistTag && target === 'YY'
              ? cn('暂无更多作品。可先在精选悦单中收藏音悦台悦单。', 'No more videos. Save a YinYueTai playlist first.')
            : term === favoriteVideoTag && target === 'YY'
              ? cn('暂无更多作品。可先收藏带艺人信息的音悦台 MV。', 'No more videos. Save a YinYueTai MV with artist credits first.')
              : cn('没有可用内容', 'No results')
        )
        if (page === 1 && (data || isRecommendation(kind) || categories?.length))
          show({
            ended: data?.ended,
            responded: data?.responded,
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
        ended:data?.ended, responded:data?.responded, issues:data?.issues, originalOrder,
        items,
        songs,
        ncGap,
        album,
        kg: choices.kg ? {
          ...kg,
          tags: kg?.tags?.length ? kg.tags : choices.kg.tags,
          bookRanks: choices.kg.bookRanks?.length ? choices.kg.bookRanks : kg?.bookRanks,
          periods: kg?.periods?.length ? kg.periods : choices.kg.periods,
          chartIssues: kg?.chartIssues?.length ? kg.chartIssues : choices.kg.chartIssues,
          chartIssue: kg?.chartIssue ?? choices.kg.chartIssue
        } : kg,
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
        term,
        page,
        name,
        source: target,
        detailCard,
        y: previewed || detailCard ? view.current?.scrollTop || 0 : 0
      }
      if (previewed) next.settledKey = key
      if(data&&!items.length&&!songs.length&&data.failed.length){
        const issue=Object.values(data.issues)[0]
        status(data.responded?cn('已有来源返回，暂无匹配','No matches from responding sources'):
          issue==='hfMaintenance'?cn('HiFiTi 正在维护，请稍后重试。','HiFiTi is under maintenance. Try again later.'):
          issue==='yyDns'?cn('音悦台搜索域名解析失败，可粘贴公开 MV 链接。','Search DNS lookup failed. Paste a public YinYueTai MV link.'):
          issue==='yyProtocol'?cn('音悦台要求官网请求信息（1102）','YinYueTai requires website request information (1102)'):
          issue==='timeout'?cn('请求超时','Request timed out'):issue==='restricted'?cn('来源限制访问','Access restricted'):cn('暂时无法访问音源','Sources unavailable'))
      }
      show(next)
    } catch (e) {
      if (previewed) settlePreview(key)
      if (key === token.current) {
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
        error(
          (
            {
              hfMaintenance: cn('HiFiTi 正在维护，请稍后重试。', 'HiFiTi is under maintenance. Try again later.'),
              yyWebsite: cn('官网频道加载失败，可切回默认分类查看精选悦单。', 'Website channel unavailable. Choose Default for selected playlists.'),
              yyProtocol: cn('音悦台要求官网请求信息（1102），请在官网查看。', 'YinYueTai requires website request information (1102). Open the website.'),
              yyDns: cn('无法解析音悦台服务域名，可尝试公开 MV 或悦单链接。', 'YinYueTai service name could not be resolved. Try a public MV or playlist link.'),
              certificate: cn('来源证书验证失败，连接已停止', 'Source certificate validation failed'),
              restricted: target === 'HK' && kind === 'mv'
                ? cn('好看视频搜索受限，可粘贴公开视频链接或输入 vid: 加视频编号。', 'Haokan search is restricted. Paste a public video link or enter vid: followed by the video ID.')
                : target === 'XM' && /^radio(Desc)?Id$/.test(kind) && /^\d+$/.test(term)
                ? cn('喜马拉雅限制了此专辑的节目列表', 'Ximalaya restricts the episode list for this album')
                : cn('来源限制访问', 'Access restricted'),
              limited: cn('请求过于频繁', 'Rate limited'),
              timeout: cn('请求超时', 'Request timed out'),
              offline: cn('来源地址失效', 'Endpoint unavailable'),
              format: cn('无法解析来源数据', 'Unexpected response')
            } as Record<string, string>
          )[reason || ''] || cn('暂时无法加载，请重试', 'Unavailable. Try again.')
        )
      }
    } finally {
      if (key === token.current) wait(false)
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
    token.current++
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
      token.current++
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
    header: {
      detail, entityPage, artistView, profileKind, profileTerm, views, rankId, pageTitle,
      galleryDetail, preview, cardCount, rememberCount, detailCounts
    }
  }
}
