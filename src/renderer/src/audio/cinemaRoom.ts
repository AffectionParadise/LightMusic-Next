import type { Reflections } from '../../../folia/earlyReflections'

// A scene may describe only short, passive echoes. Enforce the bounds in
// the player even when the renderer sends a malformed or stale message.
export function validReflections(value:unknown):value is Reflections {
  return Array.isArray(value) && value.length===2 && value.every(row=>
    Array.isArray(row) && row.length>0 && row.length<=24 && row.every(tap=>
      Array.isArray(tap) && tap.length===2 && tap.every(Number.isFinite) &&
      tap[0]>=.0001 && tap[0]<=.12 && tap[1]>=0 && tap[1]<=.25) &&
    row.reduce((sum,tap)=>sum+tap[1],0)<=.250001)
}
const listeners=new Set<()=>void>()
let current:{source:MessagePort; taps:Reflections}|undefined
export function setCinemaRoom(source:MessagePort, value:unknown) {
  if(validReflections(value))current={source,taps:value}
  else if(current?.source===source)current=undefined
  else return
  listeners.forEach(notify=>notify())
}
export function cinemaRoom(ctx:AudioContext, input:AudioNode, output:AudioNode) {
  const dry=ctx.createGain()
  input.connect(dry).connect(output)
  let send:GainNode|undefined, reverb:ConvolverNode|undefined, allowed=false
  let applied:Reflections|undefined
  const retired=new Map<ConvolverNode,()=>void>()
  const update=(flush=false)=>{
    const taps=allowed ? current?.taps : undefined
    if(!flush && taps===applied)return
    applied=taps
    const now=ctx.currentTime
    if(reverb && send){
      const effect=reverb, gain=send
      const dispose=()=>{
        clearTimeout(timer)
        input.disconnect(effect)
        effect.disconnect()
        gain.disconnect()
        retired.delete(effect)
      }
      gain.gain.setTargetAtTime(0,now,.012)
      const timer=setTimeout(dispose,100)
      retired.set(effect,dispose)
      if(flush)dispose()
      send=reverb=undefined
    }
    dry.gain.setTargetAtTime(1,now,.012)
    if(!taps)return
    try {
      const ir=ctx.createBuffer(2,Math.ceil(ctx.sampleRate*.12)+1,ctx.sampleRate)
      for(const channel of [0,1]){
        const data=ir.getChannelData(channel)
        for(const [time,gain] of taps[channel])data[Math.round(time*ctx.sampleRate)]+=gain
      }
      const node=ctx.createConvolver(), level=ctx.createGain()
      node.normalize=false
      node.buffer=ir
      level.gain.value=0
      input.connect(node).connect(level).connect(output)
      reverb=node
      send=level
      dry.gain.setTargetAtTime(.8,now,.012)
      level.gain.setTargetAtTime(.8,now,.012)
    }catch{ applied=undefined }
  }
  listeners.add(update)
  return {
    configure(on:boolean,reset:boolean){
      allowed=on
      update(reset)
    },
    flush:()=>update(true),
    close(){
      listeners.delete(update)
      allowed=false
      update(true)
      retired.forEach(dispose=>dispose())
      input.disconnect(dry)
      dry.disconnect()
    }
  }
}
