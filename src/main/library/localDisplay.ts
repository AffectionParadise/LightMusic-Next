import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import type { Command } from '../../shared/model'
import { maxArt, readDisplayFields } from '../../shared/tags'
import { embeddedCover } from '../../services/media/embeddedCover'
import { type Library, publicInfo } from './library'

export async function setLocalDisplay(lib:Library, request:Extract<Command,{type:'localDisplay'}>,
  cache:string, valid:(data:Buffer)=>boolean) {
  const en=lib.s.prefs.language==='en'
  const stale=en?'File or library entry changed. Reopen the editor.':'文件或曲库条目已变化，请重新打开编辑器。'
  const invalid=en?'Choose a valid JPG or PNG up to 5 MB.':'请选择 5 MB 以内的有效 JPG 或 PNG 图片。'
  const {id,revision,fields,modified}=request
  const old=lib.data[id]
  if(!old?.path||old.video||old.source||old.remote||old.missing||old.modified!==modified||old.displayRevision!==revision)
    return stale
  const next={...old,displayRevision:randomUUID()}
  let cover=old.displayFields?.cover
  if(fields.cover!==undefined){
    cover=undefined
    if(fields.cover) {
      const bytes=Buffer.from(fields.cover.slice(fields.cover.indexOf(',')+1),'base64')
      if(bytes.length>maxArt||bytes.length<12||
        !(bytes.readUIntBE(0,3)===0xffd8ff||bytes.readUInt32BE(0)===0x89504e47)||!valid(bytes))return invalid
      cover=await embeddedCover('',cache,[{data:bytes}]).catch(()=>undefined)
      if(!cover)return invalid
    }
  }
  next.displayFields=readDisplayFields({...fields,cover})
  const info=await stat(old.path).catch(()=>undefined)
  if(!info?.isFile()||info.mtimeMs!==modified||info.size!==old.bytes||lib.data[id]!==old||old.displayRevision!==revision)
    return stale
  const prior=lib.s.tracks[id]
  lib.data[id]=next
  lib.s.tracks[id]=publicInfo(next)
  try {lib.save()} catch {
    lib.data[id]=old
    lib.s.tracks[id]=prior
    return en?'Could not save library display. Previous values kept.':'未能保存曲库显示，已保留原值。'
  }
  lib.tracksRevision++
  return ''
}
