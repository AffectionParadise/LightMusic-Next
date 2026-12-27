import { it, expect } from 'vitest'
import { localAlbums, localMatches } from '../../src/core/localEntities'
import type { List, Track } from '../../src/shared/model'

const row = (id:string, fields:Partial<Track>={}) => ({
  id, title:'Song', filename:'Needle.wav', album:'Blue', artist:'Voice', albumArtist:'Needle',
  duration:14, format:'WAV', ...fields
})
const items = [row('a'),row('b',{cover:'custom'}),row('c',{year:2026}),row('d',{albumArtist:'Other'})]
const lists:List[] = [
  {id:'local',kind:'local',title:'Needle',ids:['a']},
  {id:'liked',kind:'collection',title:'Needle',ids:['a']},
  {id:'s',kind:'local',title:'Needle',ids:['gone','b']},
  {id:'t',kind:'collection',title:'Needle',ids:[]}
]
const data = {lists, tracks:Object.fromEntries(items.map(t=>[t.id,t]))}
it('distinguishes editions, list IDs and album artists from filename matches',()=>{
  const albums = localAlbums(items.map((t,i)=>({t,i})),false)
  const hits = localMatches(albums,data,'ＮＥＥＤ-LE')
  expect(hits.albums.map(hit=>hit.count)).toEqual([2,1])
  expect(hits.albums[0].cover).toBe('custom')
  expect(hits.playlists.map(hit=>hit.key)).toEqual(['s','t'])
  expect(hits.playlists[0].cover).toBe('custom')
  expect(localMatches(albums,data,'Blue 2026').albums).toHaveLength(1)
  expect(localMatches(albums,data,'---')).toEqual({albums:[],playlists:[]})
})
it('can find a custom group by the album artist of its second track',()=>{
  const albums=localAlbums(items.map((t,i)=>({t:{...t,libraryGroup:{album:{name:'Suite',id:'edition'}}},i})),true)
  expect(localMatches(albums,data,'suite Other').albums).toMatchObject([{name:'Suite',count:4,key:'group:edition'}])
})
