import { open, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type { Local } from '../../shared/model'
import type { ask } from '../decision'

// Folder suffixes are hints only. Never merge by name, duration or sparse sample alone.
const directory = (value:string) => value.normalize('NFC').replace(/\s*[(（][1-9]\d{0,4}[）)]$/,'')
function copyPath(a:string,b:string) {
  const left=a.split(/[\\/]/),right=b.split(/[\\/]/)
  if(left.length!==right.length || left.pop()!==right.pop())return false
  const diff=left.filter((name,i)=>name!==right[i])
  return diff.length===1 && left.every((name,i)=>name===right[i] ||
    (!!directory(name) && directory(name)===directory(right[i])))
}

async function verified(a:Local,b:Local) {
  const x=await open(a.path!,'r')
  try{
    const y=await open(b.path!,'r')
    try{
      const [s,t]=await Promise.all([x.stat({bigint:true}),y.stat({bigint:true})])
      if(!s.isFile()||!t.isFile()||s.size!==t.size || Number(s.size)!==a.bytes ||
        Number(s.mtimeMs)!==Math.trunc(a.modified!) || Number(t.mtimeMs)!==Math.trunc(b.modified!))return
      if(!s.ino || s.dev!==t.dev || s.ino!==t.ino) {
        if(!copyPath(a.path!,b.path!) || s.mtimeMs!==t.mtimeMs)return
        const buf=Buffer.alloc(128*1024), other=Buffer.alloc(buf.length)
        for(let pos=0;pos<Number(s.size);pos+=buf.length) {
          const count=Math.min(Number(s.size)-pos,buf.length)
          const [p,q]=await Promise.all([x.read(buf,0,count,pos),y.read(other,0,count,pos)])
          if(p.bytesRead!==count||q.bytesRead!==count||!buf.subarray(0,count).equals(other.subarray(0,count)))return
        }
      }
      return async()=>{
        const same=async(file:string,old:typeof s)=>{
          const current=await stat(file,{bigint:true})
          return old.dev===current.dev&&old.ino===current.ino&&old.size===current.size&&
            old.mtimeNs===current.mtimeNs && old.ctimeNs===current.ctimeNs
        }
        return await same(a.path!,s) && await same(b.path!,t)
      }
    }finally{await y.close()}
  }finally{await x.close()}
}

function signature(t:Local) {
  return t.path&&!t.source&&!t.missing&&!t.video&&t.bytes&&t.fingerprint?.sample
    ? t.bytes+':'+t.fingerprint.sample : undefined
}

export async function importCopies(data:Record<string,Local>,incoming:Local[],en:boolean,decide:typeof ask) {
  const existing = new Map<string,Local[]>()
  const wanted=new Set(incoming.filter(t=>!data[t.id]).map(signature).filter(Boolean))
  if(!wanted.size)return incoming
  const index=(t:Local)=>{
    const key=signature(t)
    if(!key || !wanted.has(key))return
    const group=existing.get(key)??[]
    group.push(t)
    existing.set(key,group)
  }
  for(const t of Object.values(data))index(t)
  const pairs=new Map<Local,{prior:Local;recheck:()=>Promise<boolean>}>()
  for(const t of incoming) {
    const key=signature(t)
    if(data[t.id]||!key) continue
    const group=existing.get(key)
    const matches=group && group.length<=64?group.filter(a=>
      (a.fingerprint?.volume && a.fingerprint.volume===t.fingerprint?.volume) ||
      (Math.trunc(a.modified!)===Math.trunc(t.modified!) && copyPath(a.path!,t.path!))):[]
    const prior=matches.length===1 ? matches[0] : undefined
    const recheck=prior && await verified(prior,t).catch(()=>undefined)
    if(!prior||!recheck)index(t)
    else pairs.set(t,{prior,recheck})
  }
  if(!pairs.size)return incoming
  const name=(t:Local)=>[t.folder,basename(t.path!)].filter(Boolean).join(' / ')
  const answer=await decide({
    kind:'playlist', title:(en?'Verified copies':'已核验的重复文件')+' · '+pairs.size,
    description:en?'Reuse the existing library entries and their favorite status, or keep independent entries. No file will be changed.':
      '沿用已有条目可共用原曲的收藏状态。分开导入会保留各自的记录。不会修改或删除文件。',
    items:Array.from(pairs).slice(0,30).map(([t,{prior}])=>({title:name(t),detail:(en?'Original · ':'原条目 · ')+name(prior)})),
    confirm:en?'Reuse existing':'沿用已有条目', alternate:en?'Import separately':'分开导入'
  })
  if(answer==='alternate')return incoming
  if(answer!=='confirm')return
  const additions=new Set(incoming)
  for(const [t,{prior,recheck}] of pairs)
    if(data[t.id] || (!additions.has(prior) && data[prior.id]!==prior) || !await recheck().catch(()=>false))return
  return [...new Set(incoming.map(t=>pairs.get(t)?.prior??t))]
}
