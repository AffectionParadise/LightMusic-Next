// Session-only, no track names or previous reports survive a seek.
const listeners=new Set<()=>void>()
let reading:{db:number;seconds:number}|undefined
export const gainMeter={
  get:()=>reading,
  subscribe(update:()=>void){
    listeners.add(update)
    return ()=>{listeners.delete(update)}
  },
  publish(next?:typeof reading){
    if (next===reading)return
    reading=next
    listeners.forEach(update=>update())
  }
}
