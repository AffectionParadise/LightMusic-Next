import { expect, it, vi } from 'vitest'
import { mkdtempDisposableSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commandSchema } from '../../src/main/commands'
import { Library } from '../../src/main/library/library'
import { setLocalDisplay } from '../../src/main/library/localDisplay'
import { readDisplayFields, type DisplayFields } from '../../src/shared/tags'
import type { Local } from '../../src/shared/model'
import { coverFiles } from '../../src/main/preferences/storage'

vi.mock('electron',()=>({dialog:{},shell:{},app:{}}))
function fixture(dir:string) {
  const path=join(dir,'demo.wav')
  writeFileSync(path,'test')
  const modified=statSync(path).mtimeMs
  const raw:Local={id:'test',path,modified,bytes:4,title:'demo',artist:'Artist',artists:['Artist'],album:'',
    duration:250,format:'WAV',localMatch:{title:'Title',album:'Album'},fingerprint:{sample:'aa'}}
  const lib=new Library(dir)
  lib.add([raw])
  lib.s.lists.find(l=>l.id==='local')!.ids.push('test')
  const set=(fields:DisplayFields,revision?:string,library=lib)=>setLocalDisplay(library,
    {type:'localDisplay',fields,revision,id:'test',modified},dir,()=>true)
  return {lib,raw,set,modified}
}

it('preserves file and matched layers when displaying overrides, rescanning, restarting and clearing',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'lm-display-'))
  const {lib,set,raw}=fixture(temp.path)
  const manual={title:'Manual',artist:'Me',album:'New'}
  const cover='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Z9sAAAAASUVORK5CYII='
  await set({...manual,cover})
  expect(lib.s.tracks.test).toMatchObject({...manual,artists:['Me'],coverSource:'manual',
    displayBase:{title:'Title',artist:'Artist',album:'Album'}})
  expect(coverFiles(lib.data).size).toBe(1)
  expect(lib.data.test).toMatchObject(raw)
  await set({title:'Stale'})
  expect(lib.s.tracks.test.title).toBe('Manual')
  lib.add([{...raw}])
  lib.save()
  const after=new Library(temp.path)
  expect(after.s.tracks.test).toMatchObject({...manual,coverSource:'manual'})
  await set({artist:' ',cover:''},after.s.tracks.test.displayRevision,after)
  expect(after.s.tracks.test).toMatchObject({title:'Title',artist:'Artist',album:'Album'})
  expect(coverFiles(after.data).size).toBe(0)
  expect(new Library(temp.path).s.tracks.test.displayFields).toBeUndefined()
})

it('keeps overrides after an explicit tag edit and drops them for a different recording at the same path',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'lm-display-'))
  const {lib,set,raw}=fixture(temp.path)
  await set({title:'Display'})
  const file={...raw,title:'Embedded',tagTitle:'Embedded',fingerprint:{sample:'bb'}}
  lib.add([file],{originals:new Map([['test',lib.data.test]]),patch:{title:'Embedded'}})
  expect(lib.s.tracks.test.title).toBe('Display')
  expect(lib.s.tracks.test.displayBase?.title).toBe('Embedded')
  lib.add([{...raw,tagTitle:'Another',title:'Another',fingerprint:{sample:'cc'}}])
  expect(lib.s.tracks.test.title).toBe('Another')
  expect(lib.s.tracks.test.displayFields).toBeUndefined()
})

it('rejects invalid or stale inputs and rolls back failed saves',async()=>{
  using temp=mkdtempDisposableSync(join(tmpdir(),'lm-display-'))
  const {lib,set,raw,modified}=fixture(temp.path)
  const req={type:'localDisplay',id:'test',modified}
  for(const fields of [{cover:'file:///a.png'},{title:'a'.repeat(513)},{artist:'a\0b'},{other:'z'}])
    expect(commandSchema.safeParse({...req,fields}).success).toBe(false)
  expect(readDisplayFields({title:1,artist:' a ',cover:'https://example.invalid'})).toEqual({artist:'a'})
  const save=vi.spyOn(lib,'save').mockImplementation(()=>{throw Error('disk')})
  await set({title:'Change'})
  expect(save).toHaveBeenCalledOnce()
  expect(lib.data.test).toBe(raw)
  writeFileSync(raw.path!,'replaced')
  await set({title:'Other'})
  expect(save).toHaveBeenCalledOnce()
  expect(lib.s.tracks.test.title).toBe('Title')
})
