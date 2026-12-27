import { useLayoutEffect, useRef, type RefObject } from 'react'

type Tile = { id:string; x:number; y:number; width:number; height:number }
type Handoff = { tiles:Tile[]; trail:string[]; stamp:number }
const grids=new WeakMap<Element,Handoff>()

// Match repeated recordings one to one. A loop mirror or duplicate queue row
// must not make several destination covers fly out of the same source cell.
export function wallOrigins(from:Tile[],to:Tile[]) {
  const rows=new Map<string,Tile[]>()
  for(const item of from) {
    const row=rows.get(item.id)??[]
    row.push(item)
    rows.set(item.id,row)
  }
  return to.map(({id,x,y})=>{
    const row=rows.get(id)
    if(!row?.length)return
    const distance=(tile:Tile)=>(tile.x-x)**2+(tile.y-y)**2
    const best=row.reduce((a,b)=>distance(a)<=distance(b)?a:b)
    row.splice(row.indexOf(best),1)
    return best
  })
}

function visible(view:HTMLElement) {
  const clip=view.getBoundingClientRect()
  const tiles:Tile[]=[], nodes:HTMLElement[]=[]
  for(const node of view.querySelectorAll<HTMLElement>('.wall-tile[data-recording]')){
    const box=node.getBoundingClientRect()
    if(!box.width||!box.height||box.bottom<=clip.top||box.top>=clip.bottom||
      box.right<=clip.left||box.left>=clip.right)continue
    tiles.push({id:node.dataset.recording!,x:box.x+box.width/2,y:box.y+box.height/2,
      width:box.width,height:box.height})
    nodes.push(node)
    if(tiles.length>=80)break
  }
  return {tiles,nodes}
}

// The keyed wall unmounts before its replacement has measured its virtual rows.
// Keep geometry only, scoped to the same browser. No detached covers or input layers.
export function useWallMorph(ref:RefObject<HTMLElement|null>,collection:string,reduce:boolean) {
  const pending=useRef<(()=>void)|undefined>(undefined)
  useLayoutEffect(()=>{
    const view=ref.current,root=view?.closest('.cover-browser')
    if(!view||!root)return
    const prior=grids.get(root)
    grids.delete(root)
    const trail=prior?.trail??[]
    const back=trail.lastIndexOf(collection)
    const route=back>=0?trail.slice(0,back+1):[...trail.slice(-31),collection]
    const stop=new AbortController()
    const animations=new Set<Animation>()
    const cancel=()=>{
      pending.current=undefined
      stop.abort()
      for(const animation of animations)animation.cancel()
      animations.clear()
    }
    if(!reduce&&prior?.tiles.length&&trail.at(-1)!==collection){
      const listen={signal:stop.signal,passive:true}
      for(const event of ['pointerdown','wheel','keydown','touchstart'])view.addEventListener(event,cancel,listen)
      window.addEventListener('resize',cancel,listen)
      window.addEventListener('blur',cancel,listen)
      pending.current=()=>{
        if(performance.now()-prior.stamp>450||matchMedia('(prefers-reduced-motion: reduce)').matches)return cancel()
        const {tiles,nodes}=visible(view)
        if(!tiles.length)return
        pending.current=undefined
        const style=getComputedStyle(view)
        const time=style.getPropertyValue('--disclosure-time').trim()
        const duration=parseFloat(time)*(time.endsWith('ms')?1:1000)
        if(!(duration>0))return cancel()
        const easing=style.getPropertyValue('--ease-out').trim()||'ease-out'
        const origins=wallOrigins(prior.tiles,tiles)
        for(const [index,node] of nodes.entries()){
          const dest=tiles[index],source=origins[index]
          const x=source?source.x-dest.x:0
          const y=source?source.y-dest.y:(back>=0?-1:1)*Math.min(20,dest.height*.15)
          const scale=source?source.width/dest.width:back>=0?1.04:.96
          if(Math.abs(x)<.5&&Math.abs(y)<.5&&Math.abs(scale-1)<.005)continue
          const move=node.animate([{translate:x+'px '+y+'px',scale:String(scale),opacity:source?1:.1},{}],
            {id:source?'wall-recording':'wall-arrival',duration,easing})
          animations.add(move)
          move.onfinish=move.oncancel=()=>{
            animations.delete(move)
            if(!animations.size)stop.abort()
          }
        }
        if(!animations.size)stop.abort()
      }
    }
    return ()=>{
      if(!reduce&&view.isConnected)grids.set(root,{tiles:visible(view).tiles,trail:route,stamp:performance.now()})
      else grids.delete(root)
      cancel()
    }
  },[ref,collection,reduce])
  // No DOM reads during scrolling, playback updates or normal virtual-row recycling.
  useLayoutEffect(()=>{pending.current?.()})
}
