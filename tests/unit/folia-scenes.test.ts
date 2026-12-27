import { it, expect, vi } from 'vitest'
import { cinemaDefaults, foliaDisplayDefaults, validFoliaDisplay } from '../../src/shared/foliaPresentation'
import { sceneHost } from '../../src/folia/sceneHost'
import { reflectionBank } from '../../src/folia/earlyReflections'
import { validReflections } from '../../src/renderer/src/audio/cinemaRoom'

it('reads old stage preferences, accepts cinema and refuses unrecognized settings',()=>{
  expect(validFoliaDisplay(foliaDisplayDefaults)).toBe(true)
  const valid=(cinema:unknown)=>validFoliaDisplay({...foliaDisplayDefaults, cinema})
  expect(valid(cinemaDefaults)).toBe(true)
  for(const bad of [null,{},false,undefined,{quality:'ultra'},{seat:'unknown'},{houseLights:1},{scene:'url'}])
    expect(valid(typeof bad==='object' && bad && Object.keys(bad).length?{...cinemaDefaults,...bad}:bad)).toBe(false)
})

it('lists only available scenes, coalesces changes, reverts on style change and refuses inactive mods',async()=>{
  const host=sceneHost(), show=vi.fn(), stop=host.connect(show)
  const member=host.service('mod:sample:a','sample',true)
  const api=member.visualizer
  const restricted=host.service('mod:other:b','other',false)
  const moved=vi.fn()
  member.on(()=>{throw Error('ignored')})
  const off=member.on(moved)
  host.update('mod:sample:a',true,false,true)
  expect(Object.isFrozen(api.listScenes())).toBe(true)
  expect(api.listScenes()).toEqual([{id:'cinema',label:'Cinema',available:true}])
  expect(restricted.visualizer.listScenes()).toEqual([])
  expect(()=>restricted.visualizer.setScene(null)).toThrow('denied')
  expect(()=>api.setScene('external' as 'cinema')).toThrow()
  api.setScene('cinema')
  expect(api.getScene()).toBe('cinema')
  api.setScene(null)
  await Promise.resolve()
  expect(show).not.toHaveBeenCalled()
  api.setScene('cinema')
  api.setScene(null)
  api.setScene('cinema')
  await Promise.resolve()
  expect(moved).toHaveBeenCalledTimes(1)
  expect(moved).toHaveBeenCalledWith({scene:'cinema',origin:{kind:'mod',modId:'sample'}})
  host.update('mod:other:b',true,false,false)
  await Promise.resolve()
  expect(show).toHaveBeenLastCalledWith(null)
  expect(api.setScene('cinema')).toEqual({ok:false,reason:'stopped'})
  expect(restricted.visualizer.listScenes()[0].label).toBe('影厅')
  off()
  host.update('mod:sample:a',true,true,false)
  await Promise.resolve()
  expect(moved).toHaveBeenCalledTimes(1)
  expect(api.getScene()).toBe('cinema')
  host.fallback()
  await Promise.resolve()
  expect(api.listScenes()).toEqual([])
  expect(show).toHaveBeenLastCalledWith(null)
  stop()
  expect(api.getScene()).toBe(null)
})

it('limits rapid scene writes and keeps exports isolated',async()=>{
  const host=sceneHost()
  host.update('test',false,false,true)
  const {visualizer}=host.service('test','test',true)
  expect(visualizer.setScene('cinema')).toMatchObject({ok:false})
  host.update('test',true,false,true)
  for(let i=0;i<8;i++)expect(visualizer.setScene(i%2?null:'cinema')).toMatchObject({ok:true})
  expect(visualizer.setScene('cinema')).toEqual({ok:false,reason:'rate-limited'})
})

it('derives short echoes from triangles, materials and seats, caches results and rejects unsafe taps',()=>{
  const mesh={
    positions:Float32Array.of(-12,0,-12, 12,0,-12, 12,0,12, -12,0,12),
    indices:Uint32Array.of(0,1,2,0,2,3),materials:['wood'],triangleMaterials:Uint16Array.of(0,0)
  }
  const load=()=>reflectionBank(mesh,[-4,2,0],[4,2,0])
  const bank=load(), first=bank([0,2,7])
  expect(validReflections(first)).toBe(true)
  expect(bank([0,2,7])).toBe(first)
  expect(bank([1,1,6])).not.toEqual(first)
  expect(first[0][0][0]).toBeCloseTo((Math.hypot(3.91,4,7)-Math.hypot(3.91,7))/343,6)
  mesh.materials[0]='carpet'
  expect(load()([0,2,7])[1][0][1]).toBeLessThan(first[1][0][1])
  for(const value of [null,[],[[],[]],[[[0,1]],[]],...[
    [-1,.1],[NaN,.1],[.32,.1],[.04,-.01],[.01,.3],[.01,Infinity]
  ].map(tap=>[[tap],first[1]]),[[[.02,.2],[.01,.1]],first[1]]])
    expect(validReflections(value)).toBe(false)
})
