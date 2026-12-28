import { expect, it } from 'vitest'
import { compileWorklet } from '../helpers/audio-worklet'
import { sound, resetTrackEffects } from '../../src/shared/effects'

type Config = Partial<typeof sound> & { reset?: boolean; running?: boolean }
type Signal = {
  port: { onmessage(e:{data: Config}): void }
  process(input:Float32Array[][],output:Float32Array[][]): boolean
}
const load = await compileWorklet('signal')
function rack(rate:number) {
  let processor!: Signal
  load(rate,(id:string, Type:new()=>Signal) => { if (id === 'light-signal') processor = new Type() })
  return (data: Config, silence=false) => {
    processor.port.onmessage({data})
    const out = new Float32Array(rate)
    const input = new Float32Array(128)
    const channels = [new Float32Array(128),new Float32Array(128)]
    for(let i=0;i<rate;i+=128) {
      if (!silence) for(let j=0;j<128;j++) input[j] = 0.5*Math.sin(2*Math.PI*440*(i+j)/rate)
      processor.process([[input,input]],[channels])
      out.set(channels[0].subarray(0,Math.min(128,rate-i)),i)
    }
    return out
  }
}

it.each([44100,48000,96000,192000])('processes drive, bit depth, wow and noise independently at %i Hz', rate => {
  const render = rack(rate)
  const dry = render({reset:true})
  const wet = render({tapeDrive:75,reset:true})
  const harmonic = (x:Float32Array) => Math.abs(x.reduce((s,v,i)=> s + v*Math.sin(2*Math.PI*1320*i/rate),0))/rate
  expect(harmonic(dry)).toBeLessThan(.0001)
  expect(harmonic(wet)).toBeGreaterThan(.01)
  const bit = render({tapeCrush:100,reset:true})
  expect(new Set(bit).size).toBeLessThanOrEqual(10)
  expect(bit.every(v=>Number.isInteger(8*v))).toBe(true)
  const wow = render({tapeWow:100,reset:true})
  const crossings = (a:number,b:number) => wow.subarray(a,b).reduce((n,v,i,x)=> n+Number(i>0&&v>0&&x[i-1]<=0),0)
  expect(crossings(0,rate/4)).toBeLessThan(crossings(rate/2,3*rate/4))
  const rms = (x:Float32Array)=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length)
  const low = rms(render({tapeNoise:25,reset:true},true))
  expect(low).toBeGreaterThan(0)
  expect(rms(render({tapeNoise:100,reset:true},true))).toBeGreaterThan(low*10)
  expect(rms(render({running:false},true))).toBe(0)
  render({tapeDrive:100,tapeWow:70,tapeNoise:60,tapeCrush:50})
  expect(rms(render({},true).slice(rate/4))).toBe(0)
  expect(render({}).every((v,i)=>v===dry[i])).toBe(true)
})
it('resets all texture controls without resetting the output or loudness target',()=>{
  const p = {...sound,tapeDrive:51,tapeWow:25,tapeNoise:75,tapeCrush:33,smartTarget:-17}
  resetTrackEffects(p)
  expect(p).toEqual({...sound,smartTarget:-17})
})
