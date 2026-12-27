import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Reveal } from '../../ui/Disclosure'

const rate = 400
type Peaks = { file: File; values: Float32Array; duration: number }
type Props = {
  file?: File
  audio: RefObject<HTMLAudioElement | null>
  viewport: RefObject<HTMLDivElement | null>
  origin: number
  scale: number
  en: boolean
}

// Retain only short peak buckets. Paint the scrolled viewport, not a full
// multi-minute canvas, and never decode a new file on a zoom or playback tick.
export function ReferenceWave({ file, audio, viewport, origin, scale, en }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [wave, setWave] = useState<Peaks>()
  const [failed, fail] = useState<File>()
  useEffect(() => {
    const el = audio.current
    setWave(undefined)
    fail(undefined)
    if (!file || !el) return
    const selected = file
    let cancelled = false
    let started = false
    function reject() {
      if (!cancelled) fail(selected)
    }
    async function load() {
      if (!el || started) return
      started = true
      if (!Number.isFinite(el.duration) || el.duration <= 0 || el.duration > 900 || selected.size > 64*1024*1024)
        return reject()
      try {
        const bytes = await selected.arrayBuffer()
        if (cancelled) return
        const data = await new OfflineAudioContext(2,1,16000).decodeAudioData(bytes)
        if (cancelled) return
        if (data.duration > 900 || data.numberOfChannels > 8) return reject()
        const values = new Float32Array(Math.ceil(rate * data.duration))
        for (let c=0;c<data.numberOfChannels;c++) {
          const source = data.getChannelData(c)
          for (let start=0;start<source.length;start+=320000) {
            if (cancelled) return
            const end = Math.min(start+320000,source.length)
            for (let i=start;i<end;i++) {
              const bucket = Math.floor(i*rate/data.sampleRate)
              values[bucket] = Math.max(values[bucket],Math.abs(source[i]))
            }
            if (end < source.length) await new Promise(done=>setTimeout(done,0))
          }
        }
        if (!cancelled) setWave({file:selected,values,duration:data.duration})
      } catch { reject() }
    }
    el.addEventListener('loadedmetadata',load)
    el.addEventListener('error',reject)
    return () => {
      cancelled = true
      el.removeEventListener('loadedmetadata',load)
      el.removeEventListener('error',reject)
    }
  }, [file,audio])
  const ready = file && wave?.file===file ? wave : undefined
  useLayoutEffect(() => {
    const el = viewport.current
    const surface = canvas.current
    if (!el || !ready || !surface) return
    const {values} = ready
    const draw = () => {
      const width = Math.min(el.clientWidth,surface.parentElement?.clientWidth ?? 0,8192)
      const offset = Math.min(el.scrollLeft,Math.max(0,(surface.parentElement?.clientWidth ?? 0)-width))
      const dpr = Math.min(2,window.devicePixelRatio)
      surface.style.width = width+'px'
      surface.style.translate = offset+'px 0'
      surface.width = Math.ceil(width*dpr)
      surface.height = Math.ceil(46*dpr)
      const ctx = surface.getContext('2d')
      if (!ctx) return
      ctx.scale(dpr,dpr)
      ctx.fillStyle = getComputedStyle(surface).color
      for (let x=0;x<width;x++) {
        const begin = Math.floor((origin+(x+offset)/scale)*rate)
        if (begin >= values.length) break
        const end = Math.min(values.length,Math.ceil((origin+(x+1+offset)/scale)*rate))
        let peak = 0
        for (let i=begin;i<end;i++) peak = Math.max(peak,values[i])
        const height = Math.max(0.5,Math.min(22,Math.sqrt(peak)*22))
        ctx.fillRect(x,23-height,1,height*2)
      }
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(el)
    el.addEventListener('scroll',draw,{ passive:true })
    return () => { observer.disconnect(); el.removeEventListener('scroll',draw) }
  }, [origin,scale,ready,viewport])
  function seek(seconds: number) {
    if (!audio.current || !ready) return
    audio.current.currentTime = Math.max(0,Math.min(seconds,ready.duration))
  }
  const label = en ? 'Reference waveform. Click to seek or use arrow keys.' : '参考音频波形，点击定位或用方向键微调'
  return <Reveal>{!!file && <div className="fia-wave">
    <canvas ref={canvas} role="button" tabIndex={ready?0:-1} aria-disabled={!ready} aria-label={label}
      data-tip={label} data-ready={!!ready}
      onClick={e=>{
        const x = e.clientX - (e.currentTarget.parentElement?.getBoundingClientRect().left ?? 0)
        seek(origin+x/scale)
      }}
      onKeyDown={e=>{
        if (!ready || !audio.current) return
        const delta = e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0
        if (delta) seek(audio.current.currentTime+delta*(e.shiftKey?1:0.1))
        else if (e.key==='Enter' || e.key===' ') seek(origin+(viewport.current?.scrollLeft ?? 0)/scale)
        else return
        e.preventDefault()
        e.stopPropagation()
      }}/>
    <Reveal mode="overlay" className="fia-wave-message">{!ready && <small role="status">
      {failed===file ? (en?'Waveform unavailable. Use a supported file up to 15 min and 64 MB.':'无法绘制波形，请使用 15 分钟、64 MB 以内的可解码音频。') :
        (en?'Reading waveform…':'正在读取波形…')}
    </small>}</Reveal>
  </div>}</Reveal>
}
