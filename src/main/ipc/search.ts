import { ipcMain } from 'electron'
import { z } from 'zod'
import { missedPages, restoredPage } from '../../core/appendPage'
import { rememberSearch, searchHistoryTicket } from '../../core/browseMemory'
import { search } from '../../services/online'
import { lookup as searchLookup, lookupSchema } from '../../services/search/lookup'
import type { Entity, Local, State } from '../../shared/model'
import { programInput, programLink } from '../../shared/radio'
import { installedSources, songChannels } from '../../shared/sources'
import { SearchPolicy } from './searchPolicy'
import { publicInfo } from '../library/library'
import type { MainWindowFor } from './mainWindow'

export function connectSearch(windowFor: MainWindowFor, s: State, publish: {
  catalogueCard: (item: Entity) => Entity
  putSongs: (songs: Local[]) => void
  refresh: () => void
}) {
  const { catalogueCard, putSongs, refresh } = publish
  const policies = new WeakMap<object, SearchPolicy>()
  function policyFor(main: object) {
    let policy = policies.get(main)
    if (!policy) policies.set(main, policy = new SearchPolicy())
    return policy
  }
  let activeLookup: { id: number; task: AbortController } | undefined
  let query: AbortController | undefined

  ipcMain.on('cancel-lookup',(e,id)=>{
    if(windowFor(e)&&activeLookup && id===activeLookup.id)activeLookup.task.abort()
  })
  ipcMain.handle('lookup',async(e,rawId,input,rawPreview)=>{
    const main = windowFor(e)
    if (!main) throw Error('window')
    const id=z.number().int().positive().safe().parse(rawId)
    const request=lookupSchema.parse(input)
    const wantsPreview=z.boolean().optional().parse(rawPreview)
    const {kind,source,page}=request
    const episode=kind==='programSearch'?programInput(request.term,source):undefined
    if(episode){request.term=programLink(episode);request.source=z.enum(installedSources).parse(episode.source)}
    const {term}=request
    const { excluded, querySnapshot, assistance } = policyFor(main).lookup(request, s.prefs)
    const ticket = searchHistoryTicket(s)
    activeLookup?.task.abort()
    const task=new AbortController()
    activeLookup={id,task}
    // 预览由定时器先行发布。旧窗口失效时中止请求，不在定时器里抛出未捕获异常。
    function current() {
      if (task.signal.aborted) return false
      if (windowFor(e) === main) return true
      task.abort()
      return false
    }
    try{
      const data=await searchLookup(request,task.signal,{
        item: item => current() ? catalogueCard(item) : item,
        songs: tracks => {
          if (!current()) return []
          putSongs(tracks)
          return tracks.map(publicInfo)
        }
      },wantsPreview ? partial=>{
        if (current()) {
          e.sender.send('lookup-ready',{id,page:querySnapshot ? { ...partial, querySnapshot } : partial})
          refresh()
        }
      } : undefined, undefined, {
        excluded,
        legacy:process.env.LIGHTMUSIC_SEARCH_RANKING==='legacy',
        legacyPreview:process.env.LIGHTMUSIC_SEARCH_PREVIEW==='legacy',
        diversity:process.env.LIGHTMUSIC_SEARCH_DIVERSITY!=='0',
        fuzzy:assistance !== 'off' && process.env.LIGHTMUSIC_SEARCH_SPELLING!=='0',
        pinyin:assistance === 'pinyin' && process.env.LIGHTMUSIC_SEARCH_PINYIN!=='0'
      })
      task.signal.throwIfAborted()
      if (!current()) throw Error('window')
      if(page===1&&!request.retry&&data.responded&&(episode||!/^https?:/i.test(term))){
        rememberSearch(s, kind, source, term, ticket)
      }
      if(kind==='music'){
        s.partialPages=request.retry?(data.failed.length?s.partialPages??{}:restoredPage(s.partialPages,source,page)):missedPages(page===1?undefined:s.partialPages,page,data.failed)
        s.partial=Object.keys(s.partialPages)
      }
      refresh()
      return querySnapshot ? { ...data, querySnapshot } : data
    }finally{if(activeLookup?.task===task)activeLookup=undefined}
  })
  ipcMain.handle('search', async (e, q, source, page, retry = false) => {
    const main = windowFor(e)
    if (!main) return []
    const term = z.string().trim().min(1).max(200).parse(q)
    const request = {
      term, kind: 'music', retry: retry === true,
      source: z.enum(['ALL', ...installedSources]).parse(source),
      page: z.number().int().min(1).max(500).parse(page)
    }
    const { excluded } = policyFor(main).lookup(request, s.prefs, true)
    const ticket = searchHistoryTicket(s)
    query?.abort()
    const task = (query = new AbortController())
    const partial: string[] = []
    let cause = ''
    const rows = await search(
      term,
      request.source, request.page,
      task.signal,
      (key, reason) => {
        cause = reason
        partial.push(key)
      }, excluded
    ).catch((e) => {
      if (!task.signal.aborted && cause && source !== 'ALL') throw Error('search-' + cause)
      throw e
    })
    if (task.signal.aborted || windowFor(e) !== main) return []
    if (retry === true) {
      s.partialPages = restoredPage(s.partialPages, source, page)
    } else {
      s.partialPages = missedPages(page === 1 ? undefined : s.partialPages, page, partial)
      if (page === 1 && (source !== 'ALL' || songChannels.some(id => !excluded.split(',').includes(id))))
        rememberSearch(s, 'music', source, term, ticket)
    }
    s.partial = Object.keys(s.partialPages)
    putSongs(rows)
    refresh()
    return rows.map(publicInfo)
  })
  return () => {
    query?.abort()
    activeLookup?.task.abort()
  }
}
