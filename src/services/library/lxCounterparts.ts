import type { Local } from '../../shared/model'
import { firstParty } from '../../shared/sources'

// 参考 Folia 0.8.6 的 sources/lxmusic/client/lxCounterparts.ts。回指真实曲库曲目以保留身份和权限，批处理及 ID 转换均不调用 LX 脚本。
const platformsBySource = new Map([['NC','wy'],['QQ','tx'],['KG','kg']])
const numeric = /^[1-9]\d{0,19}$/
function text(value: unknown) {
  return typeof value === 'string' || Number.isSafeInteger(value) ? String(value) : ''
}

export function lxSources(platforms: readonly string[]) {
  return [...platformsBySource].filter(([source,key]) =>
    firstParty.includes(source) && platforms.includes(key)).map(([source])=>source)
}

export function lxIdentity(source:string, id:string, publicId='') {
  if (source === 'NC' && numeric.test(id)) return 'wy:' + id
  if (source === 'KG' && /^[a-f\d]{32}$/i.test(id)) return 'kg:' + id.toLowerCase()
  // 仅凭 QQ 数字目录 ID 无法确认歌曲 MID。
  if (source === 'QQ' && /^[a-z\d]{8,32}$/i.test(id) &&
      (/[a-z]/i.test(id) || (publicId !== id && numeric.test(publicId)))) return 'tx:' + id
}

export function lxCounterparts(tracks: readonly Local[], platforms: readonly string[]) {
  const enabled = new Set(lxSources(platforms))
  return tracks.map(track => {
    const {source,remote:r} = track
    if (!source || !enabled.has(source) || !r || !track.title?.trim() || track.path ||
        track.video || track.missing || track.programId || r.programId) return null
    const id = text(r.id)
    if (!id) return null
    const native = source === 'KG' ? r.hash ?? id : source === 'QQ' ? r.mid ?? r.songmid ?? id : id
    if (typeof native !== 'string') return null
    const publicId = source === 'QQ' ? [id,text(r.songId)].find(v => numeric.test(v) && v !== native) : undefined
    const key = lxIdentity(source,native,publicId)
    return key ? {id:key, platform:platformsBySource.get(source)!, songId:publicId, track} : null
  })
}
