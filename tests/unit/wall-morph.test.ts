import { expect, it } from 'vitest'
import { wallOrigins } from '../../src/renderer/src/features/player/useWallMorph'
const tile=(id:string,x:number)=>({id,x,y:0,width:54,height:54})

it('pairs nearby repeated entries once per visible destination and leaves new titles unmatched',()=>{
  const left=tile('a',0),right=tile('a',240),other=tile('b',150)
  expect(wallOrigins([left,right,other],[tile('a',220),tile('b',96),tile('a',130),tile('a',0),tile('c',8)]))
    .toEqual([right,other,left,undefined,undefined])
  expect(wallOrigins([left],[])).toEqual([])
  expect(wallOrigins([],[right])).toEqual([undefined])
})
