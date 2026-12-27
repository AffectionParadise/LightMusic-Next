// Folia 0.8.6 OBS custom properties. See third-party/folia/README.md.
export const obsSlots={
  background:'--folia-obs-custom-bg',
  portrait:'--folia-obs-custom-portrait',
  avatars:'--folia-obs-cappella-avatars',
  emojis:'--folia-obs-cappella-emojis'
}
export type ObsSlot=keyof typeof obsSlots
export type ObsAsset={ still:string; animated?:string }
export type ObsImages=Partial<Record<ObsSlot,ObsAsset[]>>
export const cssLimit=12*1024*1024
const slots=Object.keys(obsSlots) as ObsSlot[]
export const isPack=(slot:ObsSlot)=>slot==='emojis'||slot==='avatars'
const asset=(url:string,slot:ObsSlot,i:number)=>({id:'obs-'+slot+'-'+i,name:slot+' '+(i+1),url})
function valid(value:unknown):value is string {
  return typeof value==='string'&&value.length<=cssLimit&&
    /^data:image\/(?:jpeg|gif|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)
}

export function createObsCss(images:ObsImages,limit=cssLimit) {
  const items=slots.flatMap(slot=>(images[slot]??[]).map(({still,animated},i)=>{
    if(i>=(isPack(slot)?32:1)||!valid(still)||(animated&&!valid(animated)))throw Error('image')
    return {slot,still,animated,url:animated??still}
  }))
  if(!items.length)return
  let flattened=0
  // The final payload includes the outer base64 encoding of each pack, not just image bytes.
  const shrink=(raw:typeof items)=>{
    const item=raw.sort((a,b)=>b.url.length-a.url.length)[0]
    if(!item)throw Error('size')
    item.url=item.still
    item.animated=undefined
    flattened++
  }
  for(;;){
    const animated=items.filter(item=>item.animated)
    if(items.reduce((n,item)=>n+item.url.length,0)>limit){shrink(animated);continue}
    const lines=[':root {']
    for(const slot of slots){
      const group=items.filter(item=>item.slot===slot)
      if(!group.length)continue
      const value=isPack(slot)?'"'+btoa(JSON.stringify(group.map(({url},i)=>asset(url,slot,i))))+'"':
        'url("'+group[0].url+'")'
      lines.push('  '+obsSlots[slot]+': '+value+';')
    }
    const css=[...lines,'}'].join('\n')
    if(css.length<=limit)return {css,flattened,count:items.length}
    shrink(animated)
  }
}

// Ignore malformed properties independently. Never resolve user-provided URLs or paths.
export function readObsCss(style:Pick<CSSStyleDeclaration,'getPropertyValue'>) {
  let remaining=cssLimit
  const read=(slot:ObsSlot)=>{
    const raw=style.getPropertyValue(obsSlots[slot])
    if(!raw||raw.length>remaining)return []
    remaining-=raw.length
    const text=raw.trim()
    if(!isPack(slot)){
      const value=text.match(/^url\(\s*["']?([^"')\s]+)["']?\s*\)$/i)?.[1]
      return valid(value)?[asset(value,slot,0)]:[]
    }
    try {
      const raw=atob(text.replace(/^["']|["']$/g,''))
      const bytes=new Uint8Array(raw.length)
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
      const list:unknown=JSON.parse(new TextDecoder().decode(bytes))
      if(!Array.isArray(list)||list.length>32)return []
      return list.flatMap((item,i)=>valid(item?.url)?[asset(item.url,slot,i)]:[])
    }catch{return []}
  }
  return {
    background:read('background')[0],portrait:read('portrait')[0],
    avatars:read('avatars'),emojis:read('emojis')
  }
}
