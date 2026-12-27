// First-order reflections for the bundled cinema's axis-aligned acoustic
// mesh. Send delays and relative levels only, never decoded audio.
type Vec = [number,number,number]
type Mesh = {positions:Float32Array;indices:Uint32Array;materials:string[];triangleMaterials:Uint16Array}
export type RoomPath = [number,number] // excess seconds, gain
export type Reflections = [RoomPath[],RoomPath[]]
const factors:Record<string,number>={
  wood:.64,carpet:.32,'ceiling-absorber':.25,'wall-absorber':.2,
  'seat-upholstered':.3,'velvet-heavy':.16,'perforated-screen':.4
}
const distance=(a:Vec,b:Vec)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
function early(mesh:Mesh, source:Vec, ear:Vec) {
  const {positions,indices,materials,triangleMaterials}=mesh
  const paths:RoomPath[]=[]
  const direct=distance(source,ear)
  const planes=new Set<string>()
  for(let i=0;i<indices.length;i+=3){
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
    const axis=[0,1,2].find(k=>positions[a+k]===positions[b+k] && positions[a+k]===positions[c+k])
    if(axis===undefined)continue
    const plane=positions[a+axis],id=axis+'/'+plane
    if(planes.has(id) || (source[axis]-plane)*(ear[axis]-plane)<=0)continue
    const reflected:Vec=[...source]
    reflected[axis]=2*plane-source[axis]
    const f=(plane-ear[axis])/(reflected[axis]-ear[axis])
    const x=(axis+1)%3,y=(axis+2)%3
    const px=ear[x]+f*(reflected[x]-ear[x]),py=ear[y]+f*(reflected[y]-ear[y])
    const side=(u:number,v:number)=>(positions[v+x]-positions[u+x])*(py-positions[u+y])-
      (positions[v+y]-positions[u+y])*(px-positions[u+x])
    const ab=side(a,b),bc=side(b,c),ca=side(c,a)
    if(Math.min(ab,bc,ca)<-1e-6 && Math.max(ab,bc,ca)>1e-6)continue
    const length=distance(reflected,ear)
    const delay=(length-direct)/343
    if(delay<.0001 || delay>.12)continue
    const factor=factors[materials[triangleMaterials[i/3]]]??.2
    paths.push([delay,factor*direct/length])
    planes.add(id)
  }
  const taps=paths.sort((a,b)=>b[1]-a[1]).slice(0,24)
  const peak=Math.max(1,taps.reduce((sum,tap)=>sum+tap[1],0))
  for (const tap of taps)tap[1]=tap[1]/peak*.25
  return taps
}
export function reflectionBank(mesh:Mesh, left:Vec, right:Vec){
  const cache=new Map<string,Reflections>()
  return (ear:Vec)=>{
    const key=ear.join(',')
    const known=cache.get(key)
    if(known)return known
    const taps:Reflections=[early(mesh,left,[ear[0]-.09,ear[1],ear[2]]),early(mesh,right,[ear[0]+.09,ear[1],ear[2]])]
    if(cache.size>=16)cache.clear()
    cache.set(key,taps)
    return taps
  }
}
