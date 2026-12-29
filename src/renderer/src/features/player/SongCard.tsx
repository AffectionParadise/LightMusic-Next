import { usePreviewExit } from '../../lib/Interactions'
import { useEffect, useRef, useState } from 'react'
import { active } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import './songCard.css'

export function SongCard({
  s,
  set,
  en,
  full,
  covered,
  preview = false
}: Pick<Shared, 's' | 'set' | 'en'> & { full: boolean; covered: boolean; preview?:boolean }) {
  const t = active(s),
    p = s.prefs
  const [drag, move] = useState<{ x: number; y: number }>()
  const [hover, enter] = useState(false)
  usePreviewExit(hover, () => enter(false))
  const [focused, focus] = useState(false)
  const [expired, expire] = useState(false)
  const start = useRef({ x: 0, y: 0 })
  const visible = preview || (!!t && !t.video && p.cardMode !== 'off' && !covered && (full ? p.cardInPlayer : p.cardOnHome))
  const remaining = useRef(p.cardSeconds*1000)
  useEffect(()=>{
    remaining.current=p.cardSeconds*1000
    expire(false)
  },[p.cardMode,p.cardSeconds])
  useEffect(() => {
    if (!visible) {
      enter(false)
      focus(false)
      move(undefined)
      return
    }
    if (preview || hover || focused || p.cardMode !== 'timed') return
    const shown = performance.now()
    const timer = setTimeout(() => expire(true), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current=Math.max(0,remaining.current-(performance.now()-shown))
    }
  }, [visible, focused, hover, p.cardSeconds, p.cardMode, preview])
  if (!visible) return null
  const x = drag?.x ?? p.cardX,
    y = drag?.y ?? p.cardY
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
  return (
    <div className={preview ? 'song-card-placement' : 'song-card-bounds'}>
      <div
        className="song-card"
        id={preview || expired ? undefined : 'floating-mix-track'}
        role="group"
        tabIndex={expired ? -1 : 0}
        data-expired={expired || undefined}
        aria-label={preview ? (en ? 'Position card' : '调整卡片位置') : (en ? 'Now playing · ' : '正在播放 · ') + t?.title}
        data-tip={en ? 'Drag or move with arrow keys' : '拖动或按方向键移动'}
        style={{ left: x + '%', top: y + '%', transform: 'translate(-' + x + '%, -' + y + '%)' }}
        onPointerEnter={e => { if(e.pointerType!=='touch') enter(true) }}
        onPointerLeave={() => enter(false)}
        onFocus={e=>focus(e.currentTarget.matches(':focus-visible'))}
        onBlur={()=>focus(false)}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          set({
            cardX: clamp(x + (e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0)),
            cardY: clamp(y + (e.key === 'ArrowUp' ? -2 : e.key === 'ArrowDown' ? 2 : 0))
          })
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          const el = e.currentTarget,
            box = el.getBoundingClientRect()
          el.setPointerCapture(e.pointerId)
          start.current = { x: e.clientX - box.left, y: e.clientY - box.top }
        }}
        onPointerMove={(e) => {
          const el = e.currentTarget
          if (!hover && e.pointerType !== 'touch' && !e.buttons) enter(true)
          if (!el.hasPointerCapture(e.pointerId)) return
          const area = el.parentElement!.getBoundingClientRect()
          move({
            x: clamp(
              ((e.clientX - area.left - start.current.x) * 100) / Math.max(1, area.width - el.offsetWidth)
            ),
            y: clamp(
              ((e.clientY - area.top - start.current.y) * 100) / Math.max(1, area.height - el.offsetHeight)
            )
          })
        }}
        onPointerUp={() => {
          if (drag) set({ cardX: drag.x, cardY: drag.y })
          move(undefined)
        }}
        onLostPointerCapture={() => move(undefined)}
      >
        {t?.cover && !preview && <img alt="" src={t.cover} draggable={false} />}
        <div>
          <small>{en ? 'Now playing' : '正在播放'}</small>
          {preview ? <strong>{x}% · {y}%</strong> : <><strong>{t?.title}</strong><span>{t?.artist}</span></>}
        </div>
      </div>
    </div>
  )
}
