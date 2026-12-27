import { randomUUID } from 'node:crypto'
import { sameRecording } from '../../core/match'
import { entityKey, type Command, type Entity, type Local } from '../../shared/model'
import { playlistOrigin, type PlaylistOrigin } from '../../shared/playlist'
import { firstParty, sourceManifest } from '../../shared/sources'
import { sourceName } from '../../shared/catalogue'
import type { Results } from '../../services/catalogue/catalogue'
import type { Library } from './library'
import type { ask } from '../decision'

type Request = Extract<Command,{type:'playlistSync'}>
type ReadPage = (origin:PlaylistOrigin,page:number,signal:AbortSignal)=>Promise<Results>
type Lib = Pick<Library,'s'|'data'|'save'>
const keyOf = (item:PlaylistOrigin) => entityKey({...item,kind:'playlist'})
const maxSongs = 10000

// Restrict conversion to records the user already has. An album, artist and duration
// must agree and the result must be unique. A title alone never confers access.
function destination(lib:Lib, origin:PlaylistOrigin) {
  if (origin.target === origin.source) return (song:Local) => song
  const bins = new Map<number, Local[]>()
  const ids = new Set<string>()
  for (const list of lib.s.lists) for (const id of list.ids) {
    if (ids.has(id)) continue
    ids.add(id)
    const t=lib.data[id]
    if (!t || t.video || t.missing || t.restricted || !(t.duration>0)) continue
    if (origin.target==='local' ? !t.path : t.source!==origin.target || t.path) continue
    const n=Math.floor(t.duration)
    const group=bins.get(n) ?? []
    bins.set(n,group)
    group.push(t)
  }
  let budget = 250000
  return (song:Local) => {
    if (!(song.duration>0) || !Number.isFinite(song.duration) || song.video) return
    const n=Math.floor(song.duration)
    let result: Local | undefined
    for (const offset of [-1,0,1]) for(const t of bins.get(n+offset)??[]) {
      if (--budget < 0) throw Error('matching-limit')
      if (!sameRecording(song,t)) continue
      if (result) return
      result=t
    }
    return result
  }
}

async function collect(read: ReadPage,origin: PlaylistOrigin, signal: AbortSignal) {
  const tracks = new Map<string,Local>()
  let seen=0, dropped=0, duplicates=0, total:number|undefined
  for(let page=1;page<=500;page++) {
    signal.throwIfAborted()
    const batch = await read(origin,page,AbortSignal.any([signal,AbortSignal.timeout(15000)]))
    signal.throwIfAborted()
    if (batch.failed?.length || !Array.isArray(batch.songs)) throw Error('partial')
    const count=batch.songs.length
    if (batch.total!=null && Number.isSafeInteger(batch.total) && batch.total>=0) {
      if (total!=null && total!==batch.total) throw Error('changed')
      total=batch.total
    }
    const before=tracks.size
    const gaps=batch.ncGap?.positions.length ?? 0
    const unlisted=batch.ncGap?.unlisted ?? 0
    if (!Number.isSafeInteger(unlisted)||unlisted<0) throw Error('identity')
    if (!Number.isSafeInteger(gaps) || gaps<0 || (seen+=count+gaps)>maxSongs ||
        (total!=null && total>maxSongs)) throw Error('limit')
    dropped+=gaps
    for(const t of batch.songs) {
      if(!t || !t.id || typeof t.id!=='string' || t.id.length>512 || t.path ||
         t.source!==origin.source || !Object.hasOwn(t,'title') || typeof t.title!=='string' ||
         Object.hasOwn(Object.prototype,t.id)) throw Error('identity')
      if(tracks.has(t.id)) duplicates++
      else tracks.set(t.id,t)
    }
    // A declared total counts positions, including repeated recordings.
    const more = batch.more ?? (total!=null && seen<total)
    if (!more || (total!=null && seen>=total && total>0)) {
      if (total!=null && total>seen) dropped+=total-seen
      return { tracks, duplicates, dropped:dropped+unlisted }
    }
    if (!count && !gaps || total==null && page>1 && before===tracks.size) throw Error('stalled')
  }
  throw Error('limit')
}

export class PlaylistSync {
  private job?:AbortController
  constructor(private read:ReadPage,private decide:typeof ask) {}
  cancel() { this.job?.abort() }
  async run(command:Request,lib:Lib,entity:(key:string)=>Entity|undefined,add:(rows:Local[])=>void,refresh:()=>void) {
    const {s}=lib
    const tr=(a:string,b:string)=>s.prefs.language==='en'?b:a
    const changed=tr('来源或歌单已变化，请重新预览。','Source or playlist changed. Preview again.')
    const {key, action}=command
    if (action==='cancel') {
      if (s.playlistSync && [s.playlistSync.key,s.playlistSync.list].includes(key)) this.cancel()
      return ''
    }
    if(this.job) return tr('已有歌单正在读取，请稍后再试。','Another playlist is loading.')
    const item=action==='copy'?entity(key):undefined
    const list=action==='copy'?undefined:s.lists.find(row=>row.id===key)
    if (action==='copy' && (item?.kind!=='playlist'||entityKey(item)!==key)) return changed
    const origin=playlistOrigin(command.action==='copy' ?
      {source:item?.source || 'NC',id:item?.id,target:command.target}:list?.origin)
    if (!origin || (list && (list.kind!=='local' || ['local','liked','scratchpad','later','history'].includes(list.id)))) return changed
    const title=(list?.title||item?.name||'').trim().slice(0,100)
    if (!title) return changed
    const original=list?.ids.slice(), link=list?.origin, data=lib.data
    const stale=()=>lib.s!==s || lib.data!==data || (list && (!s.lists.includes(list) ||
      link!==list.origin || list.title!==title || list.ids.length!==original!.length ||
      original!.some((id,i)=>id!==list.ids[i])))
    const job=this.job=new AbortController()
    const signal=job.signal
    try {
      if(action==='detach' && list) {
        if(await this.decide({kind:'playlist',title:tr('停止从原歌单刷新？','Stop following the original playlist?'),
          description:tr('仅移除来源关联，保留全部本地条目。','Keep all entries and remove the source link only.'),
          items:[{title}],confirm:tr('解除关联','Unlink')},signal)!=='confirm') return ''
        if(signal.aborted||stale())return changed
        delete list.origin
        try{ lib.save() }catch{list.origin=link;return tr('保存失败，已保留关联。','Save failed. Link retained.')}
        return tr('已解除来源关联','Source unlinked')
      }
      if (!sourceManifest(origin.source) || (origin.target!==origin.source && origin.target!=='local' &&
          !firstParty.includes(origin.target))) return tr('音源不可用，原歌单未变。','Source unavailable. Playlist unchanged.')
      const linked=()=>s.lists.some(row=>row.origin && keyOf(row.origin)===keyOf(origin) && row.origin.target===origin.target)
      if (!list && linked())return tr('已有同来源的转存歌单，请在该歌单中刷新。','Already copied. Refresh from the local playlist.')
      s.playlistSync={key:keyOf(origin), list:list?.id}
      refresh()
      const result=await collect(this.read,origin,AbortSignal.any([signal,AbortSignal.timeout(90000)]))
      if (stale()) return changed
      const choose=destination(lib,origin)
      const have=new Set(original)
      const additions:Local[]=[], misses:string[]=[]
      let skipped=result.dropped, duplicates=result.duplicates
      for(const track of result.tracks.values()) {
        const selected=choose(track)
        const old=selected && data[selected.id]
        if (!selected || old && old!==selected && (old.source!==selected.source || old.path)) {
          skipped++
          if (misses.length<8) misses.push(track.title.slice(0,120))
        } else if (have.has(selected.id)) duplicates++
        else { have.add(selected.id); additions.push(selected) }
      }
      const count=additions.length
      const target=origin.target==='local'?tr('本地文件','Local files'):sourceName(origin.target)
      const incoming=additions.filter(t=>!Object.hasOwn(data,t.id))
      const known=additions.map(t=>data[t.id])
      const answer=await this.decide({
        kind:'playlist',title:tr(list?'从原歌单刷新':'转存为本地歌单',list?'Refresh from source':'Copy to a local playlist'),
        description:tr('只追加新条目，不删除本地歌曲，不下载音频。更换目标时仅匹配曲库里的唯一版本。',
          'Append only. Local tracks stay and no audio is downloaded. Other destinations match unique recordings in your library only.'),
        items:[{title,detail:sourceName(origin.source)+' → '+target},
          {title:tr('新增','New')+' · '+count,detail:tr('已有或重复','Existing or repeated')+' · '+duplicates},
          {title:tr('未匹配或缺失','Unmatched or missing')+' · '+skipped,detail:misses.join(' · ')}],
        confirm:count?tr(list?'追加新曲目':'转存并关联',list?'Append tracks':'Copy and link'):undefined,
        cancel:count?undefined:tr('关闭','Close')
      },signal)
      if(!count || answer!=='confirm' || signal.aborted)return ''
      if(stale() || !list && linked() || additions.some((t,i)=>data[t.id]!==known[i]))return changed
      if (origin.target!==origin.source) {
        const check=destination(lib,origin)
        const matched=new Set<string>()
        for (const t of result.tracks.values()) {
          const candidate=check(t)
          if(candidate)matched.add(candidate.id)
        }
        if (additions.some(t=>!matched.has(t.id))) return changed
      }
      const before=s.lists, ids=[...(original??[]),...additions.map(t=>t.id)]
      try {
        if(incoming.length)add(incoming)
        s.lists=list?before.map(row=>row===list?{...list,ids}:row):
          [...before,{id:randomUUID(),title,kind:'local',ids,origin}]
        lib.save()
      } catch {
        s.lists=before
        for(const t of incoming){delete data[t.id];delete s.tracks[t.id]}
        return tr('保存失败，未应用更改。','Could not save changes. Playlist restored.')
      }
      return tr('已添加到','Added to')+' '+title+' · '+count
    } catch(error) {
      if(signal.aborted)return ''
      if(error instanceof Error && /^(limit|matching-limit)$/.test(error.message))
        return tr('歌单或匹配范围过大，请分批添加。','Too many entries to match safely. Add in smaller batches.')
      return tr('未能完整读取歌单，未写入。请检查来源和登录状态后重试。','Could not read all pages. Check access and retry. Nothing was saved.')
    } finally {
      this.job=undefined
      delete s.playlistSync
      refresh()
    }
  }
}
