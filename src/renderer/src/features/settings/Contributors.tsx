import { useRef, useState } from 'react'
import { Star } from 'lucide-react'
import { contributors, findCredit, shuffledCredits } from '../../../../core/contributors'
import { ClearField } from '../../ui/Inputs'
import { Reveal, DisclosureLabel } from '../../ui/Disclosure'
import './contributors.css'

// Credit a work by its manifest ID. The same pen name can appear on several
// projects. No login, remote profile lookups or downloaded avatars.
const authors=import.meta.glob<string>('../../../../../third-party/folia/mods/community/*/mod.json',{
  eager:true,import:'author'
})
const roster=contributors([{id:'lightmusic',name:'AffectionParadise',work:'LightMusic Next'},
  ...Object.entries(authors).flatMap(([path,author])=>{
    const id=path.split('/').at(-2)
    return id && typeof author==='string' && author.trim() ? [{id,name:author.trim(),work:id}] : []
  })])

export function Contributors({en,reduce}:{en:boolean;reduce:boolean}){
  const t=(zh:string,english:string)=>en?english:zh
  const [open,expand]=useState(false)
  const [query,type]=useState('')
  const [selected,select]=useState('')
  const [order,start]=useState<string[]>([])
  const [score,count]=useState(0)
  const [miss,retry]=useState(false)
  const refs=useRef(new Map<string,HTMLButtonElement>())
  const target=roster.find(p=>p.id===order[score])
  function locate(){
    const match=findCredit(roster,query,selected)
    select(match?.id??'')
    retry(!match)
    const node=match && refs.current.get(match.id)
    node?.focus({preventScroll:true})
    node?.scrollIntoView({block:'nearest',behavior:reduce?'instant':'smooth'})
  }
  function reset(ids:string[]){
    start(ids)
    count(0)
    retry(false)
    select('')
    type('')
  }
  return <div className="credit-wall">
    <button className="pill" type="button" aria-expanded={open} onClick={()=>{
      expand(!open)
      if(open)reset([])
    }}><DisclosureLabel expanded={open} more={t('贡献者与模组作者','Contributors and mod authors')}
      less={t('收起贡献者','Hide contributors')} /></button>
    <Reveal>{open && <div className="credit-body">
      <div className="credit-actions">
        <ClearField value={query} aria-label={t('按署名或作品查找','Name or project')}
          placeholder={t('署名或作品','Name or project')} clearLabel={t('清空','Clear')}
          change={value=>{type(value);retry(false);select('')}}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();locate()}}}/>
        <button className="pill" type="button" onClick={locate}>{t('定位','Locate')}</button>
        <button className="pill" type="button" disabled={!roster.length} onClick={()=>reset(shuffledCredits(roster))}>
          {order.length?t('重玩','Restart'):t('找人','Find a contributor')}
        </button>
        <Reveal mode="inline">{order.length>0 && <button className="pill" type="button" onClick={()=>reset([])}>{t('结束','End')}</button>}</Reveal>
      </div>
      <p role="status">
        {order.length>0 && <b>{score} / {order.length} · </b>}
        {target ? <>{t('请找到','Find')} <strong>{target.label}</strong></> : order.length?t('全部找到','All found'):
          t('按作品列出轻音和随包社区模组署名。重复定位可查看下一个匹配项。',
            'LightMusic and bundled community mods, listed by project. Locate again to cycle through matches.')}
        {miss && (target?t('。请再试一次',' · Try again'):t('。没有匹配项',' · No match'))}
      </p>
      <div className="credit-grid">
        {roster.map(person=>{
          const hit=order.slice(0,score).includes(person.id)
          return <button type="button" key={person.id} data-credit={person.id}
            ref={el=>{if(el)refs.current.set(person.id,el);else refs.current.delete(person.id)}}
            aria-pressed={selected===person.id} aria-label={person.label+(hit?t(' · 已找到',' · Found'):'')}
            aria-disabled={hit} onClick={()=>{
              if(hit)return
              select(person.id)
              retry(!!target && target.id!==person.id)
              if(target?.id===person.id)count(n=>n+1)
            }}>
            <span aria-hidden="true">{hit?<Star size={16} fill="currentColor"/>:Array.from(person.name)[0].toUpperCase()}</span>
            <span>{person.name}<small>{person.work}</small></span>
          </button>
        })}
      </div>
    </div>}</Reveal>
  </div>
}
