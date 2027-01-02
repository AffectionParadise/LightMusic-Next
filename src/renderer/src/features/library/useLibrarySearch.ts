import type { launchPage } from '../../../../core/browseMemory'
import { choice, recall, useRecord, useText } from '../../ui/browseMemory'
import { batchWindow } from '../../../../core/batches'
import { appendPage } from '../../../../core/appendPage'
import { useRef, useState, useEffect, useLayoutEffect, useMemo } from 'react'
import { searchTerms } from '../../ui/searchHighlight'
import { programInput, programLink } from '../../../../shared/radio'
import { sourceChoice } from '../../../../shared/sources'
import { validTarget } from '../catalogue/searchTarget'
import type { Track } from '../../../../shared/model'
import { anotherPage, isLookup, repeatedSites, type SearchPage } from '../../../../shared/lookup'
import { sourceMode, searchSources, type CatalogueRequest } from '../catalogue/SearchPanel'
import { api } from '../../audio/audio'
import type { Shared } from '../../lib/appContract'

type SearchOptions = Pick<Shared, 's' | 'en' | 'send'> & {
  page: string
  start: ReturnType<typeof launchPage>
  input: React.RefObject<HTMLInputElement | null>
  scroll: React.RefObject<HTMLDivElement | null>
  filter: string
  find: (text: string) => void
  resetSelection: () => void
  beginSearch: () => void
}

export type LibrarySearch = ReturnType<typeof useLibrarySearch>

export function useLibrarySearch({
  s, en, send, page, start, input, scroll, filter, find, resetSelection, beginSearch
}: SearchOptions) {
  const cn = (a: string, b: string) => (en ? b : a)
  const p = s.prefs
  const initialSource = sourceChoice(p.rememberSources && s.sourceMemory.music) ?? sourceChoice(p.defaultSource) ?? 'ALL'
  const [kind, setKind] = useState(() => {
    if (start.page === 'find-user') return 'user'
    const saved = choice<string>('tab', 'search.kind', [
      'music','programSearch','artist','album','playlist','lyricSearch','mv','radio','user',
      'playlistId','rankId','albumId','artistId','radioId','userId'
    ], sourceMode(initialSource))
    return searchSources(saved).some((id) => id !== 'ALL') ? saved : sourceMode(initialSource)
  }),
    [catalogue, setCatalogue] = useState<CatalogueRequest>(),
    [catalogSource, pickCatalog] = useState(() => {
      const sites = searchSources(kind)
      const selected = (s.prefs.rememberSources && s.sourceMemory[kind]) || initialSource
      return sites.includes(selected) ? selected : sites[0] ?? 'ALL'
    })
  const [q, query] = useText('search.draft', 'search'),
    [source, pick] = useState(sourceMode(initialSource) === 'music' ? initialSource : 'ALL'),
    [num, setPage] = useState(1),
    [hasMore, setMore] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [originalOrder,keepOrder]=useState(() => recall('sort', 'search.order') === 'source')
  useRecord('tab', 'search.kind', kind, page === 'search')
  useRecord('sort', 'search.order', originalOrder ? 'source' : '')
  const [report,summary]=useState<SearchPage>()
  const submitted=useRef('')
  const pending = useRef<number | null>(null)
  const term = kind === 'music' ? submitted.current : catalogue?.term
  const keywords = useMemo(() =>
    p.highlightSearchResults && isLookup(kind) && q.trim() === term && !/^(?:https?:\/\/|id:)/i.test(term)
      ? searchTerms(term) : [], [p.highlightSearchResults, kind, q, term])
  const keywordMode = useRef<{ kind: string; source: string; draft: string } | null>(null)
  const scrollMark = useRef(0)
  const [condensed, condense] = useState(false)
  function rememberKeyword() {
    if (!kind.endsWith('Id'))
      keywordMode.current = { kind, source: kind === 'music' ? source : catalogSource, draft: q }
  }
  function restoreKeyword() {
    const previous = keywordMode.current
    clearResults()
    const mode = previous?.kind || 'music'
    setKind(mode)
    if (mode === 'music') pick(previous?.source || source)
    else pickCatalog(previous!.source)
    query(previous?.draft ?? '')
    input.current?.focus()
  }
  const ended=useRef<string[]>([])
  useEffect(()=>()=>api.cancelLookup(),[])
  const [results, rows] = useState<Track[]>([]),
    [message, hint] = useState('')
  const newSearch = useRef(false),
    returnTo = useRef<{ y: number; index: number; id: string; credit: number; compact: boolean } | null>(null),
    request = useRef(0)
  const [batches, setBatches] = useState(1)
  const batch = batchWindow(p.pageSize, batches, results.length)
  const searchDefaults = useRef([p.defaultSource, p.rememberSources])
  useEffect(() => {
    if (searchDefaults.current[0] === p.defaultSource && searchDefaults.current[1] === p.rememberSources) return
    searchDefaults.current = [p.defaultSource, p.rememberSources]
    const nextKind = sourceMode(initialSource)
    const typed = nextKind !== 'music'
    if (!typed) pick(initialSource)
    if (kind !== 'music' && kind !== 'programSearch') return
    if (nextKind === kind && initialSource === (typed ? catalogSource : source)) return
    if (typed) pickCatalog(initialSource)
    setKind(nextKind)
    // 默认音源可能在其他页面更改，后台结果失效时不能重置当前列表的筛选和选区。
    clearResults(page === 'search')
  }, [p.defaultSource, p.rememberSources])
  function clearResults(resetList = true) {
    pending.current = null
    newSearch.current = false
    scrollMark.current = 0
    if (resetList) {
      find('')
      resetSelection()
    }
    condense(false)
    returnTo.current = null
    setRetrying(false)
    request.current++
    api.cancelLookup()
    submitted.current=''
    ended.current=[]
    summary(undefined)
    rows([])
    setCatalogue(undefined)
    setPage(1)
    setMore(false)
    hint('')
  }
  // 已完成的列表保留到下一次提交。改写草稿时只撤掉尚未完成的首屏，避免慢响应重新占据页面。
  function cancelPending() {
    if (pending.current === request.current) clearResults()
  }
  function settleLookup(id: number) {
    if (pending.current === id) pending.current = null
  }
  function edit(text: string) {
    if (text.trim() !== q.trim()) cancelPending()
    query(text)
  }
  const focusOnReturn = useRef(false)
  useLayoutEffect(() => {
    if (catalogue || !focusOnReturn.current) return
    focusOnReturn.current = false
    // 详情卸载后搜索栏才解除隐藏，提前聚焦会落到文档根节点。
    if (page === 'search') input.current?.focus({ preventScroll: true })
  }, [catalogue, input, page])
  function backToSearch() {
    focusOnReturn.current = !!catalogue
    clearResults()
    scroll.current?.scrollTo(0, 0)
    if (!catalogue) input.current?.focus()
  }
  function focusAfterChoice() {
    const field = input.current
    if (page !== 'search' || !field) return
    const picker = document.activeElement?.closest('.lookup-chrome select')
    if (!picker) return field.focus()
    // 原生下拉框在 change 之后才把焦点从 option 还给 select。用户已经移走焦点时不再接管。
    requestAnimationFrame(() => {
      if (input.current === field && document.activeElement === picker && !picker.matches(':open'))
        field.focus({ preventScroll: true })
    })
  }
  function changeKind(key: string, quick = false) {
    if (key === kind) {
      if (quick) focusAfterChoice()
      return
    }
    if (key.endsWith('Id')) rememberKeyword()
    const options = searchSources(key)
    const remembered = p.rememberSources && s.sourceMemory[key]
    const prior = kind === 'music' ? source : catalogSource
    const preferred = key === 'music' ? source : remembered
    const next =
      (!quick || prior !== 'ALL' && remembered) && preferred && options.includes(preferred)
        ? preferred
        : options.includes(prior)
          ? prior
          : options[0]
    if (key === 'music') pick(next)
    else pickCatalog(next)
    clearResults()
    setKind(key)
    focusAfterChoice()
    if (quick && options.includes(prior) && !kind.endsWith('Id') && !key.endsWith('Id') && q.trim() && (catalogue || results.length || message) && !/^https?:/i.test(q.trim())) void search(q.trim(), 1, next, key)
    // 只有切换分类导致原音源不可用时才提示，不干扰主动选源或恢复分类偏好。
    if (!options.includes(prior)) return next
  }
  function changeSource(key: string) {
    const mode = kind === 'music' ? sourceMode(key) : kind
    clearResults()
    setKind(mode)
    focusAfterChoice()
    if (mode === 'music') pick(key)
    else pickCatalog(key)
    if (p.rememberSources) send({ type: 'rememberSource', id: mode, name: key })
    if ((!mode.endsWith('Id') && q.trim() && !/^https?:/i.test(q.trim())) || (mode === 'music' && ['LZ', 'FA'].includes(key))) void search(q.trim(), 1, key, mode)
  }
  async function retrySite(site: string) {
    if (!site || source !== 'ALL' || !s.partial.includes(site) || retrying) return
    const token = ++request.current
    setRetrying(true)
    hint('')
    try {
      const page = s.partialPages?.[site]?.[0] ?? num
      const retry=await api.lookup({kind:'music',term:submitted.current,source:site,page,retry:true,
        ...(report?.querySnapshot && { querySnapshot: report.querySnapshot, originalOrder }) })
      if(retry.failed.length)throw Error('unavailable')
      const restored = retry.songs
      if (token !== request.current) return
      summary(old=>old&&({...old,responded:old.responded+(page===1?1:0),failed:old.failed.filter(k=>k!==site)}))
      rows((current) => appendPage(current, restored, (t) => t.id))
      if (restored.length && page === num && retry.more) {
        ended.current=ended.current.filter(key=>key!==site)
        setMore(true)
      }
      hint(restored.length ? '' : site + cn(' 没有匹配结果', ' returned no matches'))
    } catch {
      if (token === request.current)
        hint(site + cn(' 仍不可用，可再次重试', ' remains unavailable. Try again.'))
    } finally {
      if (token === request.current) setRetrying(false)
    }
  }
  async function moreSongs() {
    if (!filter && batch.pending) {
      setBatches(batch.next)
      return
    }
    const token = ++request.current
    const next = num + 1
    const data=await api.lookup({kind:'music',term:submitted.current,source,page:next,ended:ended.current,originalOrder,
      ...(report?.querySnapshot && { querySnapshot: report.querySnapshot }) })
    if(token!==request.current)return
    if(!data.responded&&data.failed.length)throw Error('unavailable')
    const items=data.songs
    summary(old=>old&&({...old,issues:{...old.issues,...data.issues}}))
    ended.current=repeatedSites(results,data)
    setMore(anotherPage(data,ended.current))
    if (token !== request.current) return
    const merged = appendPage(results, items, (t) => t.id)
    if (merged === results) {
      setMore(false)
      return
    }
    setBatches(batch.next)
    rows(merged)
    setPage(next)
  }
  async function search(term: string, n = 1, src = kind === 'music' ? source : catalogSource, mode = kind, order = originalOrder) {
    if (n === 1) find('')
    if (mode === 'music' && n === 1) beginSearch()
    scrollMark.current = 0
    condense(false)
    setRetrying(false)
    if (mode !== 'music') {
      api.cancelLookup()
      if (term.trim()) {
        const byId = mode.endsWith('Id')
        const original = term
        if (byId) {
          const match = validTarget(mode, term, src)
          if (!match) return
          term = match.id
          src = match.source
          pickCatalog(src)
        }
        if (mode === 'programSearch') {
          const direct = programInput(term, src)
          if (direct) {
            term = programLink(direct)
            src = direct.source
            pickCatalog(src)
          } else if (/^https?:\/\//i.test(term.trim())) return
        }
        // 保留显式输入的链接和前缀供返回编辑，目录请求只带规范编号。
        query(byId ? original : term)
        const id = ++request.current
        pending.current = isLookup(mode) ? id : null
        setCatalogue({ kind: mode, term, source: src, id, byId })
      }
      return
    }
    if (!term.trim() && !['LZ', 'FA'].includes(src)) return
    returnTo.current = null
    setCatalogue(undefined)
    const token = ++request.current
    pending.current = token
    setRetrying(true)
    setMore(false)
    rows([])
    submitted.current=term||src
    ended.current=[]
    summary(undefined)
    hint(cn('搜索中…', 'Searching…'))
    query(term)
    resetSelection()
    try {
      let previewed=false
      const data=await api.lookup({kind:'music',term:submitted.current,source:src,page:n,originalOrder:order},partial=>{
        if(token!==request.current||!partial.songs.length)return
        previewed=true
        newSearch.current=true
        setBatches(1)
        rows(partial.songs)
        summary(partial)
        hint('')
      })
      if(token!==request.current)return
      summary(data)
      if(!data.responded&&data.failed.length)throw Error('search-'+Object.values(data.issues)[0])
      ended.current=data.ended
      const items = data.songs
      if (token !== request.current) return
      if (!items.length) {
        if (n === 1) rows([])
        hint(data.failed.length?cn('部分来源未响应，可重试','Some sources failed. Retry.'):cn('没有找到「' + submitted.current + '」，试试缩短关键词或切换音源。','No matches for “' + submitted.current + '”. Shorten your query or change sources.'))
        return
      }
      hint('')
      newSearch.current = n === 1 && !previewed
      setBatches(1)
      rows(items)
      setPage(n)
      setMore(data.more)
    } catch (e) {
      if (token !== request.current) return
      if (n === 1) rows([])
      const messages: Record<string, string> = {
        timeout: cn('请求超时，请重试', 'Request timed out'),
        restricted: cn('平台限制访问，请在原站查看', 'Access restricted. Check the original site.'),
        certificate: cn('来源证书验证失败，连接已停止', 'Source certificate validation failed'),
        limited: cn('请求过于频繁，请稍后重试', 'Rate limited. Try later.'),
        offline: cn('平台接口已下线或地址失效', 'Endpoint unavailable'),
        hfMaintenance: cn('HiFiTi 正在维护，请稍后重试', 'HiFiTi is under maintenance. Try again later.'),
        format: cn('暂时无法解析平台响应', 'Unexpected response format')
      }
      hint(
        messages[/search-(\w+)/.exec(String(e))?.[1] || ''] ||
          cn('音源暂时无法访问，请重试', 'Source unavailable. Try again.')
      )
    } finally {
      settleLookup(token)
      if (token === request.current) setRetrying(false)
    }
  }

  function open(mode: string, src: string, id: string) {
    if (mode==='biliInfoId') {
      rememberKeyword()
      void window.light.openBiliDetails(id, cn('哔哩哔哩详情', 'Bilibili details'))
      return
    }
    if(mode.endsWith('Id')) rememberKeyword()
    clearResults()
    setKind(mode)
    pickCatalog(src)
    void search(mode==='programSearch'?'id:'+id:id,1,src,mode)
  }
  function startQuery(next: string, selectedSite?: string, term?: string) {
    const choices=searchSources(next)
    const remembered=p.rememberSources && s.sourceMemory[next]
    const site = selectedSite && choices.includes(selectedSite) ? selectedSite
      : next === 'music' ? source
      : remembered && choices.includes(remembered) ? remembered
      : choices.includes(catalogSource) ? catalogSource : choices[0]
    changeKind(next)
    if (next !== 'music') pickCatalog(site)
    else pick(site)
    setCatalogue(undefined)
    if (term) void search(term, 1, site, next)
    condense(false)
  }
  function onScroll(node: HTMLElement) {
    if (page !== 'search' || !node.matches('.search-page > .scroll:not(.search-start)') ||
        node.parentElement?.querySelector(':scope > .entity-detail')) return
    const y = node.scrollTop
    const delta = y - scrollMark.current
    if (Math.abs(delta) < 18 && y > 28) return
    scrollMark.current = y
    if (y <= 28 || delta < -18) condense(false)
    else if (delta > 0 && y > 104 && node.scrollHeight - node.clientHeight - y > 80)
      condense(true)
  }
  function openHistory(term: string) {
    setKind('music')
    pick('ALL')
    query(term)
    void search(term, 1, 'ALL', 'music')
  }
  // 歌手、专辑跳转有独立序号，保留返回前仍在补齐的搜索结果。
  const detailSequence = useRef(0)
  function openCredit(target: Omit<CatalogueRequest, 'id'>) {
    setCatalogue({ ...target, id: ++detailSequence.current })
    setRetrying(false)
  }
  function openRelated(target: Omit<CatalogueRequest, 'id'>) {
    request.current++
    openCredit(target)
  }
  return {
    catalogue, setCatalogue, results, report, message, retrying, setRetrying, keywords, settleLookup,
    num, hasMore, batches, batch, moreSongs, retrySite, originalOrder, keepOrder,
    kind, source, q, search, query, changeKind, backToSearch, startQuery, openHistory, openCredit, openRelated,
    scrollMark, returnTo, newSearch, submitted, condensed, condense, onScroll,
    panel: {
      s, en, send, input, kind, q,
      source: kind === 'music' ? source : catalogSource,
      hasResults: !!(catalogue || report || results.length || message),
      changeKind, restore: restoreKeyword, changeSource, open,
      edit, cancelPending, submit: (text: string) => void search(text)
    }
  }
}
