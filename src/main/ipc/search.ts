import { ipcMain } from 'electron'
import { z } from 'zod'
import { missedPages, restoredPage } from '../../core/appendPage'
import { browsePaused } from '../../core/browseMemory'
import { search } from '../../services/online'
import { lookup as searchLookup, lookupSchema } from '../../services/search/lookup'
import type { Entity, Local, State } from '../../shared/model'
import { programInput, programLink } from '../../shared/radio'
import { installedSources } from '../../shared/sources'
import { publicInfo } from '../library/library'
import type { MainWindowFor } from './mainWindow'

export function connectSearch(windowFor: MainWindowFor, s: State, publish: {
  catalogueCard: (item: Entity) => Entity
  putSongs: (songs: Local[]) => void
  refresh: () => void
}) {
  const { catalogueCard, putSongs, refresh } = publish
  let activeLookup: { id: number; task: AbortController } | undefined
  let query: AbortController | undefined

  function remember(kind: string, source: string, term: string) {
    if (s.prefs.rememberSources && !browsePaused(s)) s.sourceMemory[kind] = source
    const music = kind === 'music'
    const history = music ? s.searches : s.catalogSearches[kind] || []
    const next = [term, ...history.filter(x => x !== term)].slice(0, s.prefs.searchLimit)
    if (music) s.searches = next
    else s.catalogSearches[kind] = next
  }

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
          e.sender.send('lookup-ready',{id,page:partial})
          refresh()
        }
      } : undefined, undefined, {
        legacy:process.env.LIGHTMUSIC_SEARCH_RANKING==='legacy',
        legacyPreview:process.env.LIGHTMUSIC_SEARCH_PREVIEW==='legacy',
        diversity:process.env.LIGHTMUSIC_SEARCH_DIVERSITY!=='0',
        fuzzy:process.env.LIGHTMUSIC_SEARCH_SPELLING!=='0',
        pinyin:process.env.LIGHTMUSIC_SEARCH_PINYIN!=='0'
      })
      task.signal.throwIfAborted()
      if (!current()) throw Error('window')
      if(page===1&&!request.retry&&data.responded&&(episode||!/^https?:/i.test(term))){
        remember(kind, source, term)
      }
      if(kind==='music'){
        s.partialPages=request.retry?(data.failed.length?s.partialPages??{}:restoredPage(s.partialPages,source,page)):missedPages(page===1?undefined:s.partialPages,page,data.failed)
        s.partial=Object.keys(s.partialPages)
      }
      refresh()
      return data
    }finally{if(activeLookup?.task===task)activeLookup=undefined}
  })
  ipcMain.handle('search', async (e, q, source, page, retry = false) => {
    const main = windowFor(e)
    if (!main) return []
    const term = z.string().trim().min(1).max(200).parse(q)
    query?.abort()
    const task = (query = new AbortController())
    const partial: string[] = []
    let cause = ''
    const rows = await search(
      term,
      z.enum(['ALL', ...installedSources]).parse(source),
      z.number().int().min(1).max(500).parse(page),
      task.signal,
      (key, reason) => {
        cause = reason
        partial.push(key)
      }
    ).catch((e) => {
      if (!task.signal.aborted && cause && source !== 'ALL') throw Error('search-' + cause)
      throw e
    })
    if (task.signal.aborted || windowFor(e) !== main) return []
    if (retry === true) {
      s.partialPages = restoredPage(s.partialPages, source, page)
    } else {
      s.partialPages = missedPages(page === 1 ? undefined : s.partialPages, page, partial)
      if (page === 1) remember('music', source, term)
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
