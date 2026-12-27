export type Credit = {id:string;name:string;work:string}
export function contributors(entries:Credit[]){
  const labels=new Map<string,number>()
  return entries.map(item=>{
    const label=item.name+' · '+item.work
    const n=(labels.get(label)??0)+1
    labels.set(label,n)
    return {...item,label:n===1?label:label+' ('+n+')'}
  })
}
export function findCredit(order:Credit[],query:string,previous?:string){
  const text=query.trim().toLowerCase()
  const matches=order.filter(item=>(item.name+' '+item.work).toLowerCase().includes(text))
  return matches.length?matches[(matches.findIndex(item=>item.id===previous)+1)%matches.length]:undefined
}
export function shuffledCredits(order:Credit[]){
  const ids=order.map(person=>person.id)
  for(let i=ids.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    const value=ids[j]
    ids[j]=ids[i]
    ids[i]=value
  }
  return ids
}
