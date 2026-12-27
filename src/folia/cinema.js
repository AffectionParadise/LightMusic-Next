// The renderer, camera, shutters and room are Folia's bundled AGPL-3.0
// cinema. Only its visible surface and scene context are owned here.
import { createCinemaRuntime } from '@/components/scenes/cinema/cinemaRuntime'
import { quadToMatrix3d } from '@/components/scenes/engine/surfaceQuad'
import { cinemaDefaults } from '../shared/foliaPresentation'
import { reflectionBank } from './earlyReflections'

export function mountCinema(screen, initial, music, fail, reflect) {
  let config=initial, options=initial.cinema ?? cinemaDefaults
  const hall=document.createElement('div')
  hall.className='lm-hall'
  hall.ariaHidden='true'
  Object.assign(hall.style,{position:'absolute',inset:'0',opacity:'0',pointerEvents:'none',zIndex:'5'})
  document.body.append(hall)
  const listeners=new Map(), points=new Map(), handles=new AbortController()
  function on(event,callback) {
    const group=listeners.get(event)??new Set()
    listeners.set(event,group)
    group.add(callback)
    return ()=>group.delete(callback)
  }
  const emit=(event,data)=>listeners.get(event)?.forEach(handler=>handler(data))
  let frame=0, stopped=false, ready=false, runtime, last=0, dirty=true, idle=0
  let quad, matrix='', drag, yaw=0, pitch=0, x=0, y=0, seat
  let room, bank
  function sound(){
    const speakers=points.get('speaker')
    const ear=points.get('viewpoint')?.find(p=>p.id===seat)?.ear
    if(!options.spatial || !room || !ear || speakers?.length!==2)return reflect(null)
    bank??=reflectionBank(room,speakers[0].position,speakers[1].position)
    reflect(bank(ear))
  }
  const calm=()=>!!(config.staticMode || config.calmScene || matchMedia('(prefers-reduced-motion: reduce)').matches)
  const song=()=>({coverUrl:config.coverUrl||null,theme:{dark:config.theme}})
  const quality=()=>config.lowScene ? 1 : ({low:1,medium:1.25,high:1.5}[options.quality]??1)
  function position(){
    const seats=(points.get('viewpoint')??[]).filter(point=>!point.occupied)
    const row=options.seat==='front'?0.53:options.seat==='back'?0.94:0.72
    const target=row*Math.max(...seats.map(p=>Number(p.row)))
    const score=p=>Math.abs(Number(p.row)-target)*30+Math.abs(p.eye[0])
    seat=seats.sort((a,b)=>score(a)-score(b))[0]?.id
    hall.dataset.seat=seat??''
    sound()
    yaw-=x; pitch-=y
    x=y=0
    dirty=true
  }
  function listen(name,handler) {
    window.addEventListener(name,handler,{signal:handles.signal})
  }
  listen('pointerdown',e=>{
    if(e.isPrimary && e.button===0 && !e.target.closest('button,input,a,[role=button]')) drag={id:e.pointerId,x:e.clientX,y:e.clientY}
  })
  listen('pointermove',e=>{
    if(drag?.id!==e.pointerId || !(e.buttons&1))return
    const dx=Math.max(-1.39,Math.min(1.39,x-(e.clientX-drag.x)*.003))
    const dy=Math.max(-.65,Math.min(.65,y+(e.clientY-drag.y)*.003))
    yaw+=dx-x; pitch+=dy-y
    x=dx; y=dy
    drag.x=e.clientX; drag.y=e.clientY
    dirty=true
  })
  for (const event of ['pointerup','pointercancel','blur'])listen(event,()=>{drag=undefined})
  listen('dblclick',position)
  listen('resize',()=>{dirty=true})
  const context={
    container:hall,
    host:{get reducedMotion(){return calm()},get staticMode(){return !!config.staticMode}},
    input:{look:()=>{const change={yaw,pitch};yaw=pitch=0;return change}},
    song:{current:song},
    player:{paused:()=>!!config.paused},
    music:{power:()=>music.audioPower.get(),bands:()=>({bass:music.audioBands.bass.get()})},
    log:{info:()=>{}},
    settings:{get:()=>options,onChange:fn=>on('settings',fn)},
    quality:{get:quality,onChange:fn=>on('quality',fn)},
    viewpoints:{chosen:()=>seat},
    anchors:{add(point){
      const list=points.get(point.kind)??[]
      list.push(point)
      points.set(point.kind,list)
    },list:kind=>points.get(kind)??[]},
    // Use the runtime's own cover lighting. No screen capture.
    surfaces:{place:(_,next)=>{quad=next},sample:async()=>null},
    sound:{setAcoustics:world=>{room=world.meshes[0]}},
    on,
    ready(){
      ready=true
      hall.style.opacity='1'
      if(!calm())hall.animate([{opacity:0},{opacity:1}],{duration:220,easing:'ease-out'})
    }
  }
  function draw(now){
    if(stopped)return
    const fps=Math.min(config.frameLimit||60,config.lowScene?24:60)
    if(!dirty && ready && (now-last<1000/fps-.5 || ((config.paused || config.staticMode) && now-idle>11000))){
      frame=requestAnimationFrame(draw)
      return
    }
    if(dirty)idle=now
    dirty=false
    last=now
    try {
      runtime.frame({now:now/1000})
      if(ready){
        const width=innerWidth, height=Math.max(1,Math.round(width*7.57/14))
        const next=quad?quadToMatrix3d(width,height,quad):'closed'
        if(matrix!==next){
          matrix=next
          hall.dataset.shutter=quad?'open':'closed'
          screen.style.visibility=quad?'visible':'hidden'
          if(quad)screen.style.setProperty('background-color',config.theme.backgroundColor,'important')
          if(quad)Object.assign(screen.style,{width:width+'px',height:height+'px',transformOrigin:'0 0',
            transform:matrix,position:'relative',zIndex:'0'})
        }
      }
    }catch{fail();return}
    frame=requestAnimationFrame(draw)
  }
  function update(next){
    const previous=config, before=options, oldQuality=quality()
    config=next
    options=config.cinema??cinemaDefaults
    if (options.seat!==before.seat)position()
    else if(options.spatial!==before.spatial)sound()
    hall.dataset.lights=String(options.houseLights)
    hall.dataset.quality=String(quality())
    if(oldQuality!==quality())emit('quality')
    if(previous.paused && !config.paused)emit('play')
    if(previous.seed!==config.seed || previous.coverUrl!==config.coverUrl || previous.theme.accentColor!==config.theme.accentColor)
      emit('songChange',{song:song()})
    emit('settings')
    matrix=''
    dirty=true
  }
  const lost=()=>{if(!stopped)fail()}
  hall.addEventListener('webglcontextlost',lost,true)
  void createCinemaRuntime(context).then(value=>{
    if(stopped){value.dispose();return}
    runtime=value
    position()
    update(config)
    frame=requestAnimationFrame(draw)
  }).catch(()=>{if(!stopped)fail()})
  return {update, dispose(){
    stopped=true
    cancelAnimationFrame(frame)
    handles.abort()
    reflect(null)
    hall.removeEventListener('webglcontextlost',lost,true)
    runtime?.dispose()
    hall.remove()
    for(const prop of ['width','height','transform','transform-origin','position','visibility','z-index','background-color'])
      screen.style.removeProperty(prop)
  }}
}
