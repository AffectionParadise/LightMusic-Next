import { expect, it, vi } from 'vitest'
import { linkSync, mkdirSync, mkdtempDisposableSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fingerprint } from '../../src/services/library/fileMatch'
import { fileInfo, localTrackId } from '../../src/core/fileInfo'
import { importCopies } from '../../src/main/library/importCopies'
import type { Local } from '../../src/shared/model'
import { Favorites } from '../../src/main/library/favorites'
import { Library } from '../../src/main/library/library'

vi.mock('electron',()=>({dialog:{},shell:{}}))
async function folder(root:string) {
  const bytes=Buffer.alloc(256*1024,23)
  const create=async (name:string,mode='')=>{
    const d=join(root,name)
    mkdirSync(d)
    const path=join(d,'A.wav')
    if(mode==='link') linkSync(join(root,'Album','A.wav'),path)
    else {
      const body=Buffer.from(bytes)
      if(mode==='different') body[43500]=11
      writeFileSync(path,body)
      utimesSync(path,1717171717,1717171717)
    }
    const item:Local={id:localTrackId(path),path,...fileInfo(path,statSync(path)),title:'A',artist:'',album:'',duration:3,format:'WAV',
      fingerprint:await fingerprint(path)}
    return item
  }
  const source=await create('Album')
  return {create,source}
}

it('uses a confirmed directory copy or hard link as a single favorite across restart, and allows independent import',async()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'lm-copy-folder-'))
  const {source,create}=await folder(tmp.path)
  const lib=new Library(tmp.path)
  lib.add([source])
  const favorites=new Favorites(lib,()=>{})
  const duplicate=await create('Album (2)'), hard=await create('Hard','link')
  const confirm=vi.fn(async()=>'confirm' as const)
  const reused=await importCopies(lib.data,[duplicate,hard],false,confirm)
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(reused).toEqual([source])
  await favorites.setTracks(reused!.map(t=>t.id),true)
  const restarted=new Library(tmp.path)
  expect(restarted.s.lists.find(l=>l.id==='liked')?.ids).toEqual([source.id])
  await new Favorites(restarted,()=>{}).setTracks(reused!.map(t=>t.id),false)
  expect(restarted.s.lists.find(l=>l.id==='liked')?.ids).toEqual([])
  expect(await importCopies(lib.data,[duplicate],true,async()=>'alternate')).toEqual([duplicate])
  expect(await importCopies(lib.data,[duplicate],true,async()=>'cancel')).toBeUndefined()
  expect(await importCopies({},[source,duplicate],true,confirm)).toEqual([source])
})

it('compares all bytes, not just the fingerprint, and rejects a file replaced while deciding',async()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'lm-copy-change-'))
  const {source,create}=await folder(tmp.path)
  const data={[source.id]:source}
  const similar=await create('Album (2)','different')
  expect(similar.fingerprint?.sample).toBe(source.fingerprint?.sample)
  const other=await create('Unrelated')
  const decide=vi.fn(async()=>'confirm' as const)
  expect(await importCopies(data,[similar,other],true,decide)).toEqual([similar,other])
  expect(decide).not.toHaveBeenCalled()
  const copy=await create('Album (3)')
  expect(await importCopies(data,[copy],true,async()=>{
    writeFileSync(copy.path!,'changed')
    return 'confirm'
  })).toBeUndefined()
})
