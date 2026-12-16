import type { Entity, Track } from './model'
export const relatedKinds: Record<string, string[]> = {
  NC: ['song', 'playlist', 'artist', 'video'],
  QQ: ['artist','song','video'],
  HF:['song'],
  GG:['song'],
  ME: ['song', 'radio'],
  BI: ['video'],
  HK: ['video'],
  DB: ['album', 'radio']
}
export function relatedTerm(t: Entity | Track) {
  const source = t.source || ('kind' in t ? 'NC' : '')
  const kind = 'kind' in t ? t.kind : t.video ? 'video' : 'song'
  const id = 'kind' in t ? t.id : videoParent(t)||t.resourceId
  return id && Object.hasOwn(relatedKinds, source) && relatedKinds[source].includes(kind)
    ? kind + '.' + id
    : ''
}

// Preserve a stable identity per part while public comments belong to the parent video.
export function videoPart(id:string){
 const m=/^(BV[a-zA-Z0-9]{1,40})_p([1-9]\d{0,4})_([1-9]\d{0,22})$/.exec(id)
 if(m)return {bvid:m[1],page:Number(m[2]),cid:m[3]}
}
export function videoParent(t:Track){
 if(t.source!=='BI'||!t.video||!t.resourceId)return ''
 return videoPart(t.resourceId)?.bvid||(/^BV[a-zA-Z0-9]{1,40}$/.test(t.resourceId)?t.resourceId:'')
}
