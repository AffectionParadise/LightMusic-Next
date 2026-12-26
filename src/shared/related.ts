import type { Entity, Track } from './model'
export const relatedKinds: Record<string, string[]> = {
  NC: ['song', 'playlist', 'artist', 'video'],
  KG: ['artist', 'song', 'playlist'],
  QQ: ['artist', 'song', 'video'],
  QI: ['video'],
  YY: ['video'],
  HF: ['song'],
  GG: ['song'],
  ME: ['song', 'radio'],
  BI: ['video'],
  HK: ['video'],
  DB: ['album', 'radio']
}
export function relatedTerm(t: Entity | Track) {
  const source = t.source || ('kind' in t ? 'NC' : '')
  const kind = 'kind' in t ? t.kind : t.video ? 'video' : 'song'
  if (
    source === 'KG' &&
    'kind' in t &&
    kind === 'playlist' &&
    typeof t.kgGlobalId === 'string' &&
    /^collection_[\w-]{1,69}$/.test(t.kgGlobalId)
  )
    return 'playlist.' + t.kgGlobalId
  const id =
    'kind' in t ? t.id : (source === 'NC' && t.video && t.commentId) || videoParent(t) || t.resourceId
  if (source === 'KG' && kind === 'song' && !validSongVideoId(source, id || '')) return ''
  return id && Object.hasOwn(relatedKinds, source) && relatedKinds[source].includes(kind)
    ? kind + '.' + id
    : ''
}

export function validSongVideoId(source: string, id: string) {
  if (source === 'KG') return /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id))
  return source === 'NC' ? /^[1-9]\d{0,19}$/.test(id) : source === 'QQ' && /^[a-zA-Z0-9]{5,32}$/.test(id)
}

export function songVideoTerm(t: Track) {
  const id = t.resourceId || ''
  return !t.programId && !t.video && validSongVideoId(t.source || '', id) ? id : ''
}

// Preserve a stable identity per part while public comments belong to the parent video.
export function videoPart(id: string) {
  const m = /^(BV[a-zA-Z0-9]{1,40})_p([1-9]\d{0,4})_([1-9]\d{0,22})$/.exec(id)
  if (m) return { bvid: m[1], page: Number(m[2]), cid: m[3] }
}
export function videoParent(t: Track) {
  if (t.source !== 'BI' || !t.video || !t.resourceId) return ''
  return videoPart(t.resourceId)?.bvid || (/^BV[a-zA-Z0-9]{1,40}$/.test(t.resourceId) ? t.resourceId : '')
}
