import { expect,it } from 'vitest'
import { compileWorklet } from '../helpers/audio-worklet'
import { defaults, type Track } from '../../src/shared/model'
import { playbackGain } from '../../src/core/playbackControl'
import { measureAudio } from '../../src/core/loudness'
const load=await compileWorklet('signal')
type Reading={db:number;seconds:number;revision:number}
type Signal={
  port:{onmessage(e:{data:Record<string,unknown>}):void;postMessage:(report:Reading)=>void}
  process(input:Float32Array[][],output:Float32Array[][]):boolean
  balance:{gain:number;goal:number;slide:number}
}
function run(rate:number){
  let fx!:Signal
  load(rate,(id:string, Type:new()=>Signal)=>{if(id==='light-signal')fx=new Type()})
  const reports:Reading[]=[]
  fx.port.postMessage=r=>reports.push(r)
  const send=(data:Record<string,unknown>)=>fx.port.onmessage({data})
  const set=(running=true,revision=1,reset=false)=>send({liveTarget:-14,gainRevision:revision,running,reset})
  set()
  const signal=new Float32Array(128)
  const channels=[new Float32Array(128),new Float32Array(128)]
  const play=(sec:number,amplitude:number)=>{
    for(let i=0;i<rate*sec;i+=128){
      for(let j=0;j<128;j++)signal[j]=amplitude*Math.sin(2*Math.PI*1000*(i+j)/rate)
      fx.process([[signal,signal]],[channels])
    }
  }
  return {set,send,play,reports,fx}
}
it('selects the most specific available measurement before estimating in real time',()=>{
  const p={...defaults,replay:true,smartGain:true,smartTarget:-14,effectsOn:true}
  const track={albumGain:-3,replayGain:1} as Track
  const notes={marks:[],albumAnalysis:{lufs:-10,peak:-4,count:2,group:'album'}}
  expect(playbackGain(p,track,notes)).toEqual({source:'track',db:0})
  expect(playbackGain(p,{...track,replayGain:undefined},notes)).toEqual({source:'album',db:-3})
  expect(playbackGain(p,undefined,notes)).toEqual({source:'albumAnalysis',db:-4})
  expect(playbackGain(p,track,{...notes,measurement:{lufs:-9,peak:-2,wave:[]}})).toEqual({source:'measured',db:-5})
})
it('excludes pauses, silence and transitions, applies a slower late ramp and resets on seek',()=>{
  const {set,send,play,reports,fx}=run(24000)
  play(3,0)
  set(false);play(3,.9)
  set();send({type:'mixGuard',active:true});play(3,.9)
  expect(reports).toEqual([])
  send({type:'mixGuard',active:false})
  play(2,.09)
  expect(reports[0].db).toBe(0)
  const early=fx.balance.slide
  play(28,.8)
  expect(reports.map(r=>r.seconds)).toEqual([2,6,12,30])
  expect(reports.at(-1)!.db).toBeLessThan(-10)
  expect(fx.balance.slide).toBeLessThan(early)
  expect(fx.balance.gain).toBeGreaterThan(fx.balance.goal)
  set(true,2,true)
  expect(fx.balance.gain).toBe(1)
  play(2,.09)
  expect(reports.at(-1)).toMatchObject({revision:2,seconds:2,db:0})
})
it('checks the live estimate against a full K-weighted stereo reference at three rates',()=>{
  const wave=Float32Array.from({length:48000},(_,i)=>.5*Math.sin(2*Math.PI*1000*i/48000))
  const expected=-14-measureAudio([wave,wave]).lufs
  for(const rate of [44100,48000,96000]){
    const {play,reports}=run(rate)
    play(2,.5)
    expect(Math.abs(reports[0].db-expected)).toBeLessThan(.08)
  }
})
