import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Command, Local } from '../../src/shared/model'
import { playlistOrigin } from '../../src/shared/playlist'
import { PlaylistSync } from '../../src/main/library/playlistSync'
import { Library } from '../../src/main/library/library'
import { commandSchema } from '../../src/main/commands'
import type { Results } from '../../src/services/catalogue/catalogue'
import type { Decision, DecisionAnswer } from '../../src/shared/decision'

vi.mock('electron',()=>({dialog:{},shell:{}}))
afterEach(()=>vi.restoreAllMocks())
const song=(id:string,extra:Partial<Local>={}):Local=>({
  id,title:'Song '+id,album:'Record',artist:'Artist',duration:164,format:'',source:'NC',
  remote:{id},...extra
})
const copy={type:'playlistSync',action:'copy',key:'playlist-42',target:'NC'} as const
const batch=(...ids:string[]):Results=>({items:[],songs:ids.map(id=>song(id)),more:false})

function fixture(dir:string) {
  const lib=new Library(dir)
  lib.s.prefs.language='en'
  const read=vi.fn<ConstructorParameters<typeof PlaylistSync>[0]>().mockResolvedValue(batch('1','2'))
  const confirm=vi.fn<(request:Decision,signal?:AbortSignal)=>Promise<DecisionAnswer>>().mockResolvedValue('confirm')
  const sync=new PlaylistSync(read,confirm)
  const run=(c:Extract<Command,{type:'playlistSync'}>=copy)=>sync.run(c,lib,
    ()=>({kind:'playlist',by:'',name:'Same title',source:'NC',id:'42'}),tracks=>lib.add(tracks),()=>{})
  const latest=()=>lib.s.lists.find(l=>l.origin)!
  const again=()=>run({type:'playlistSync',action:'refresh',key:latest().id})
  return {lib,run,latest,read,again,confirm,sync}
}

it('validates persistent identifiers and keeps all input URLs, session data and untrusted paths out',()=>{
  const value={source:'NC',id:'42',target:'KG'}
  expect(playlistOrigin({...value,token:'private'})).toEqual(value)
  for(const bad of [null,{...value,source:'??'},{...value,id:'https://example.invalid'},{...value,target:'file:/'},{...value,id:42}])
    expect(playlistOrigin(bad)).toBeUndefined()
  expect(commandSchema.safeParse(copy).success).toBe(true)
  for (const input of [{...copy,session:'token'},{...copy,key:'x'.repeat(257)},{...copy,target:'bad'},{...copy,action:'refresh'}])
    expect(commandSchema.safeParse(input).success).toBe(false)
})

it('remembers the source across restart, appends once and leaves ordering, repeated local tracks and permissions intact',async()=>{
  using dir=mkdtempDisposableSync(join(tmpdir(),'lm-follow-'))
  const f=fixture(dir.path)
  f.read.mockResolvedValueOnce({...batch('1','2'),more:true,total:5,ncGap:{positions:[3],unlisted:7}})
    .mockResolvedValueOnce({...batch('1','3'),total:5,ncGap:{positions:[],unlisted:7}})
  await f.run()
  expect(f.read).toHaveBeenCalledTimes(2)
  expect(f.latest().ids).toEqual(['1','2','3'])
  expect(f.confirm.mock.calls[0][0].items?.[2].title).toContain('8')
  expect(await f.run()).toMatch(/Already copied/)
  const refresh=fixture(dir.path)
  expect(refresh.latest().origin).toEqual({source:'NC',target:'NC',id:'42'})
  refresh.lib.add([song('local',{path:'test.wav',source:undefined})])
  refresh.latest().ids.splice(1,0,'local','local')
  refresh.latest().title='Renamed'
  refresh.read.mockResolvedValue({...batch('2','3'),songs:[song('4',{restricted:true}),song('2'),song('4')]})
  await refresh.again()
  await refresh.again()
  expect(refresh.latest().ids).toEqual(['1','local','local','2','3','4'])
  expect(refresh.latest().title).toBe('Renamed')
  expect(refresh.lib.data['4'].restricted).toBe(true)
  const id=refresh.latest().id
  const unlink={type:'playlistSync',action:'detach',key:id} as const
  refresh.confirm.mockResolvedValueOnce('cancel')
  await refresh.run(unlink)
  expect(refresh.latest().origin).toBeDefined()
  await refresh.run(unlink)
  const list=new Library(dir.path).s.lists.find(l=>l.id===id)
  expect(list?.origin).toBeUndefined()
  expect(list?.ids).toEqual(['1','local','local','2','3','4'])
})

it('only reuses unambiguous existing destination recordings and rechecks the set on confirmation',async()=>{
  using dir=mkdtempDisposableSync(join(tmpdir(),'lm-match-'))
  const f=fixture(dir.path)
  const file=(id:string,title:string)=>song(id,{source:undefined,path:id+'.flac',title})
  f.lib.add([file('a','Song 1'),file('b','Song 2'),file('c','Song 2')])
  const local=f.lib.s.lists.find(l=>l.id==='local')!
  local.ids=['a','b','c']
  await f.run({...copy,target:'local'})
  expect(f.latest().ids).toEqual(['a'])
  expect(f.lib.data['1']).toBeUndefined()
  f.lib.add([file('d','Song 3')])
  local.ids.push('d')
  f.read.mockResolvedValueOnce(batch('3'))
  f.confirm.mockImplementationOnce(async()=>{
    f.lib.add([file('dup','Song 3')])
    local.ids.push('dup')
    return 'confirm'
  })
  expect(await f.again()).toMatch(/changed/)
  expect(f.latest().ids).toEqual(['a'])
})

it('cancels a read and a preview without leaving a linked list or media behind',async()=>{
  using dir=mkdtempDisposableSync(join(tmpdir(),'lm-cancel-'))
  const f=fixture(dir.path)
  f.read.mockImplementationOnce((_origin,_page,signal)=>new Promise((_res,rej)=>{
    signal.addEventListener('abort',()=>rej(Error('cancelled')),{once:true})
  }))
  const work=f.run()
  expect(await f.run()).toMatch(/Another/)
  await f.run({type:'playlistSync',action:'cancel',key:copy.key})
  expect(await work).toBe('')
  expect(f.lib.s.playlistSync).toBeUndefined()
  f.confirm.mockResolvedValueOnce('cancel')
  await f.run()
  expect(f.latest()).toBeUndefined()
  expect(Object.keys(f.lib.data)).toHaveLength(0)
})

it('refuses mismatched providers, file injection, failed tails and unbounded pages before preview',async()=>{
  using dir=mkdtempDisposableSync(join(tmpdir(),'lm-changed-'))
  const f=fixture(dir.path)
  for(const page of [{...batch('1'),songs:[song('r',{source:'KG'})]},
    {...batch('1'),songs:[song('r',{path:'bad.wav'})]}, {...batch('1'),total:20000}, {...batch(),more:true}]) {
    f.read.mockResolvedValueOnce(page)
    expect(await f.run()).toBeTruthy()
  }
  f.read.mockResolvedValueOnce({...batch('1'),more:true}).mockRejectedValueOnce(Error('token'))
  expect(await f.run()).not.toContain('token')
  expect(f.confirm).not.toHaveBeenCalled()
  expect(f.latest()).toBeUndefined()
})

it('rejects concurrent edits and rolls back failed storage without changing original data',async()=>{
  using dir=mkdtempDisposableSync(join(tmpdir(),'lm-atomic-'))
  const f=fixture(dir.path)
  await f.run()
  f.read.mockResolvedValue(batch('3','4'))
  f.confirm.mockImplementationOnce(async()=>{f.latest().ids.reverse();return 'confirm'})
  expect(await f.again()).toMatch(/changed/)
  const snap=JSON.stringify([f.lib.data,f.lib.s.tracks,f.lib.s.lists])
  vi.spyOn(f.lib,'save').mockImplementation(()=>{throw Error()})
  expect(await f.again()).toMatch(/Could not save/)
  expect(JSON.stringify([f.lib.data,f.lib.s.tracks,f.lib.s.lists])).toBe(snap)
})
