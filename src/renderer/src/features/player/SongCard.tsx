import { useEffect, useRef, useState } from 'react'
import { active } from '../../../../shared/model'
import type { Shared } from '../../App'
import './songCard.css'

export function SongCard({
  s,
  set,
  en,
  full,
  covered
}: Pick<Shared, 's' | 'set' | 'en'> & { full: boolean; covered: boolean }) {
  const t = active(s),
    p = s.prefs
  const [drag, move] = useState<{ x: number; y: number }>()
  const [hover, enter] = useState(false)
  const [expired, expire] = useState(false)
  const start = useRef({ x: 0, y: 0 })
  useEffect(() => {
    expire(false)
    if (hover || p.cardMode !== 'timed') return
    const timer = setTimeout(() => expire(true), p.cardSeconds * 1000)
    return () => clearTimeout(timer)
  }, [hover, p.cardSeconds, p.cardMode])
  if (!t || t.video || p.cardMode === 'off' || covered || !(full ? p.cardInPlayer : p.cardOnHome))
    return null
  const x = drag?.x ?? p.cardX,
    y = drag?.y ?? p.cardY
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
  return (
    <div className="song-card-bounds">
      <div
        className="song-card"
        role="group"
        tabIndex={expired ? -1 : 0}
        data-expired={expired || undefined}
        aria-label={(en ? 'Now playing · ' : '正在播放 · ') + t.title}
        data-tip={en ? 'Drag or move with arrow keys' : '拖动或按方向键移动'}
        style={{ left: x + '%', top: y + '%', transform: 'translate(-' + x + '%, -' + y + '%)' }}
        onPointerEnter={() => enter(true)}
        onPointerLeave={() => enter(false)}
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
          if (e.button !== 0) return
          const el = e.currentTarget,
            box = el.getBoundingClientRect()
          el.setPointerCapture(e.pointerId)
          start.current = { x: e.clientX - box.left, y: e.clientY - box.top }
        }}
        onPointerMove={(e) => {
          const el = e.currentTarget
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
        {t.cover && <img alt="" src={t.cover} draggable={false} />}
        <div>
          <small>{en ? 'Now playing' : '正在播放'}</small>
          <strong>{t.title}</strong>
          <span>{t.artist}</span>
        </div>
      </div>
    </div>
  )
}
