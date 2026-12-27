import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ClipboardCopy, Eraser, ImagePlus } from 'lucide-react'
import { Reveal } from '../../ui/Disclosure'
import { BusyIcon } from '../../ui/BusyIcon'
import { createObsCss, isPack, type ObsAsset, type ObsImages, type ObsSlot } from '../../../../shared/obsAssets'

const edges={background:1280,portrait:640,avatars:256,emojis:128}
async function image(file:File,slot:ObsSlot):Promise<ObsAsset> {
  const image=await createImageBitmap(file)
  try {
    const {width,height}=image
    if(!width||!height||width*height>32000000)throw Error('size')
    const ratio=Math.min(1,edges[slot]/Math.max(width,height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(width*ratio))
    canvas.height=Math.max(1,Math.round(height*ratio))
    const ctx=canvas.getContext('2d')
    if(!ctx)throw Error('context')
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const still=canvas.toDataURL(slot==='background'?'image/jpeg':'image/png',0.82)
    if(slot==='background'||file.type!=='image/gif')return {still}
    const animated=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader()
      reader.onerror=()=>reject(Error('read'))
      reader.onload=()=>resolve(String(reader.result))
      reader.readAsDataURL(file)
    })
    return {still,animated}
  }finally{image.close()}
}

export function ObsArtwork({tr}:{tr:(a:string,b:string)=>string}) {
  const [images,set]=useState<ObsImages>({})
  const [result,preview]=useState<ReturnType<typeof createObsCss>>()
  const [open,show]=useState(false)
  const [busy,working]=useState(false)
  const [message,report]=useState('')
  const revision=useRef(0)
  const input=useRef<HTMLInputElement>(null)
  const kind=useRef<ObsSlot>('background')
  useEffect(()=>()=>{revision.current++},[])
  const labels={background:tr('背景','Background'),portrait:tr('人物','Portrait'),
    avatars:tr('头像','Avatars'),emojis:tr('表情','Emoji')}
  const reset=()=>{
    ++revision.current
    working(false)
    report('')
    set({})
    preview(undefined)
  }
  async function choose(files:File[]) {
    if(!files.length)return
    const slot=kind.current
    if(files.length>(isPack(slot)?32:1)||files.reduce((n,file)=>n+file.size,0)>32*1024*1024||
      files.some(file=>!['image/jpeg','image/png','image/gif','image/webp'].includes(file.type)||file.size>8*1024*1024)){
      report(tr('请选择 JPG、PNG、WebP 或 GIF。每张最多 8 MB，每组最多 32 张、32 MB。','Use JPG, PNG, WebP or GIF. Up to 8 MB each, 32 images and 32 MB per group.'))
      return
    }
    const token=++revision.current
    report('')
    working(true)
    try{
      const group:ObsAsset[]=[]
      for(const file of files) {
        group.push(await image(file,slot))
        if(token!==revision.current)return
      }
      const next={...images,[slot]:group}
      const value=createObsCss(next)
      set(next)
      preview(value)
    }catch{
      report(tr('图片无法读取或 CSS 超过 12 MB。请更换图片或减少数量，原选择已保留。','Unreadable image or CSS exceeds 12 MB. Try smaller images. Your previous selection is intact.'))
    }finally{if(token===revision.current)working(false)}
  }
  async function copy(){
    if(!result||busy)return
    const token=revision.current
    try{
      await navigator.clipboard.writeText(result.css)
      if(token===revision.current)report(tr('已复制，请粘贴到 OBS 浏览器源的自定义 CSS。','Copied. Paste into Custom CSS in the OBS browser source.'))
    }catch{if(token===revision.current)report(tr('剪贴板不可用，请重试。','Clipboard unavailable. Try again.'))}
  }
  return <div className="cx-art">
    <button type="button" className="pill" aria-expanded={open} onClick={()=>show(!open)}>
      <ChevronDown size={16} aria-hidden/>{tr('直播图片与表情','Stream images and emoji')}
    </button>
    <Reveal>{open&&<div className="cx-art-body">
      <small>{tr('仅本次选择。背景使用静帧，人物用于 Monet，头像与表情用于 Cappella。复制的 CSS 包含图片，GIF 可能保留原始数据。请仅分享可公开的素材。',
        'For this session only. Use a still background, a Monet portrait or Cappella avatars and emoji. CSS contains images and may include original GIF data. Choose shareable assets only.')}</small>
      <input hidden type="file" aria-label={tr('选择直播图片','Choose stream images')} accept="image/jpeg,image/png,image/gif,image/webp" ref={input}
        onChange={e=>{void choose(Array.from(e.target.files??[]));e.target.value=''}}/>
      <div className="cx-actions">
        {(Object.keys(labels) as ObsSlot[]).map(slot=><button type="button" className="pill" key={slot} disabled={busy}
          onClick={()=>{
            if(!input.current)return
            kind.current=slot
            input.current.multiple=isPack(slot)
            input.current.click()
          }}><ImagePlus size={16} aria-hidden/>{labels[slot]} · {images[slot]?.length??0}</button>)}
      </div>
      <Reveal>{result&&<small>{result.count} {tr('张','images')} · {Math.ceil(result.css.length/1024)} KiB
        {result.flattened>0?' · '+tr('因大小限制转为静帧 ','GIFs converted to stills to fit ')+result.flattened:''}</small>}</Reveal>
      <div className="cx-actions">
        <button type="button" className="pill" disabled={!result||busy} onClick={()=>void copy()}>
          <ClipboardCopy size={16} aria-hidden/>{tr('复制素材 CSS','Copy asset CSS')}</button>
        <button type="button" className="pill" disabled={!result&&!message&&!busy} onClick={reset}>
          <Eraser size={16} aria-hidden/>{tr('清空选择','Clear selection')}</button>
      </div>
      <Reveal>{busy?<small role="status"><BusyIcon/>{tr('正在处理图片…','Processing images…')}</small>:
        message&&<small role="status">{message}</small>}</Reveal>
    </div>}</Reveal>
  </div>
}
