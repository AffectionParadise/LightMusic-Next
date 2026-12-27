// Folium 2.5, scoped to a single embedded player. A mod's selection lives
// only until its style or the user's choice changes. Never writes preferences.
type Scene = 'cinema' | null
type Change = {scene:Scene; origin:{kind:'user'|'mod';modId:string|null}}
type Handler = (change:Change)=>unknown
export function sceneHost() {
  let scene:Scene=null, announced:Scene=null
  let active:string|undefined, available=false, english=false, enabled=false
  let change:Change['origin']={kind:'user',modId:null}
  let pending=false, failed=false
  const listeners=new Map<string,Set<Handler>>()
  let show:((scene:Scene)=>void)|undefined
  const choose=(value:Scene, modId:string|null)=>{
    if (scene===value) return
    scene=value
    change=Object.freeze({kind:modId ? 'mod' : 'user',modId})
    if(pending) return
    pending=true
    queueMicrotask(()=>{
      pending=false
      if(announced===scene) return
      announced=scene
      show?.(scene)
      if(!available || !active) return
      const event=Object.freeze({scene,origin:change})
      for (const handler of [...listeners.get(active)??[]]) {
        try { void Promise.resolve(handler(event)).catch(()=>undefined) } catch { /* isolate listeners */ }
      }
    })
  }
  return {
    connect(render:(value:Scene)=>void){
      show=render
      return ()=>{
        show=undefined
        active=undefined
        failed=enabled=available=false
        announced=scene=null
      }
    },
    update(mode:string|undefined, player:boolean, requested:boolean, en:boolean){
      if (active!==mode || enabled!==requested || available!==player) {
        if(!requested) failed=false
        choose(requested && player && !failed ? 'cinema' : null,null)
      }
      active=mode
      available=player
      enabled=requested
      english=en
    },
    fallback(){
      failed=true
      choose(null,null)
    },
    service(mode:string,id:string,allowed:boolean){
      const open=()=>available && mode===active
      let changed=-Infinity,count=0
      return {
        visualizer:Object.freeze({
          getScene:()=>open()?scene:null,
          listScenes:()=>Object.freeze(open() && !failed ? [
            Object.freeze({id:'cinema',label:english?'Cinema':'影厅',available:true})
          ] : []),
          setScene(value:Scene){
            if(!allowed) throw Error('visualizer.scene denied')
            if(!open())return Object.freeze({ok:false,reason:'stopped'})
            if(value!==null && (value!=='cinema'||failed))throw Error('Unknown scene')
            if(scene!==value){
              const now=performance.now()
              if(now-changed>=1000){changed=now;count=0}
              if(++count>8) return Object.freeze({ok:false,reason:'rate-limited'})
              choose(value,id)
            }
            return Object.freeze({ok:true,scene})
          }
        }),
        on(handler:Handler){
          const bucket=listeners.get(mode)??new Set<Handler>()
          bucket.add(handler)
          listeners.set(mode,bucket)
          return ()=>{bucket.delete(handler)}
        }
      }
    }
  }
}
