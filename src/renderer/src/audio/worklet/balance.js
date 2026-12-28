// 智能平衡缺离线结果时才实时估算。双 K 滤波器按上下文采样率运行，半秒块排除静音，仅在收听检查点报告变化。
class LiveWeight {
  constructor() {
    const t = Math.tan(Math.PI * 1681.97445 / sampleRate)
    const a = t / .70717524, k = 1 + a + t*t, h = 10 ** (3.99984385/20), m = h ** .49966677
    this.b0 = (h + m*a + t*t) / k
    this.b1 = 2 * (t*t - h) / k
    this.b2 = (h - m*a + t*t) / k
    this.a1 = 2*(1-t*t)/k
    this.a2 = (a-1-t*t)/k
    const f = Math.tan(Math.PI * 38.13547 / sampleRate), q = f / .500327
    this.c1 = 2*(1-f*f)/(1+q+f*f)
    this.c2 = (q-1-f*f)/(1+q+f*f)
    this.clear()
  }
  clear() { this.x1=this.x2=this.v1=this.v2=this.y1=this.y2=0 }
  filter(x) {
    const v=this.b0*x+this.b1*this.x1+this.b2*this.x2+this.a1*this.v1+this.a2*this.v2
    const y=v-2*this.v1+this.v2+this.c1*this.y1+this.c2*this.y2
    this.x2=this.x1; this.x1=x; this.v2=this.v1; this.v1=v; this.y2=this.y1; this.y1=y
    return y*y
  }
}

export class LiveBalance {
  constructor(port) {
    this.port=port
    this.left=new LiveWeight()
    this.right=new LiveWeight()
    this.span=Math.round(sampleRate/2)
    this.gain=this.goal=1
    this.slide=1
  }
  configure(data) {
    if(data.reset || data.gainRevision!==this.revision || data.liveTarget!==this.target) {
      this.revision=data.gainRevision
      this.target=data.liveTarget
      this.left.clear()
      this.right.clear()
      this.power=this.frames=this.blocks=this.average=this.peak=0
      this.goal=1
      if(data.reset)this.gain=1
      this.slide=1-Math.exp(-1/(sampleRate*.08))
    }
    this.running=data.running
  }
  sample(l,r,mixing) {
    if(this.running && this.target && !mixing) {
      this.power+=this.left.filter(l)+this.right.filter(r)
      this.peak=Math.max(this.peak,Math.abs(l),Math.abs(r))
      if(++this.frames>=this.span)this.block()
    }
    this.gain+=(this.goal-this.gain)*this.slide
    if(Math.abs(this.goal-this.gain)<1e-7)this.gain=this.goal
    return this.gain
  }
  block() {
    const power=this.power/this.frames
    this.power=this.frames=0
    if(!Number.isFinite(power)||power<.00001)return
    const n=++this.blocks
    this.average+=(power-this.average)/Math.min(n,60)
    if(n!==4 && n!==12 && n!==24 && n%60!==0)return
    const lufs=10*Math.log10(this.average)-.691
    const db=Math.max(-24,Math.min(0,this.target-lufs,-1-20*Math.log10(Math.max(.001,this.peak))))
    this.goal=10**(db/20)
    this.slide=1-Math.exp(-1/(sampleRate*(n<60 ? .32 : 1.2)))
    this.port.postMessage({type:'liveGain',revision:this.revision,db,seconds:n/2})
  }
}
