import { usePreviewExit } from '../lib/Interactions'
import { useLayoutEffect, useRef, useState } from 'react'
import { coverSpring } from '../../../core/motion'
import fallback from '../../../../resources/icon/brand/cover.svg'

function visibleCover() {
  const album = document.querySelector<HTMLElement>('.album .cover')
  return album?.offsetWidth ? album : document.querySelector<HTMLElement>('.openSong .cover')
}
export function usePlaybackPage(track: string | undefined, reduce: boolean) {
  const [full, show] = useState(false)
  const previous = useRef<DOMRect | null>(null)
  const lastTrack = useRef(track)
  function expand(open: boolean) {
    if (open === full) return
    previous.current = visibleCover()?.getBoundingClientRect() ?? null
    show(open)
  }
  useLayoutEffect(() => {
    const changed = lastTrack.current !== track
    lastTrack.current = track
    const start =
      previous.current ??
      (changed && !full
        ? document.querySelector('.item.current .trackTitle img')?.getBoundingClientRect()
        : null)
    previous.current = null
    if (reduce || !start?.width) return
    const image = visibleCover()
    if (!image) return
    const end = image.getBoundingClientRect()
    if (!end.width) return
    const x = start.x + start.width / 2 - end.x - end.width / 2,
      y = start.y + start.height / 2 - end.y - end.height / 2
    const flight = image.animate(
      [
        { translate: x + 'px ' + y + 'px', transform: 'scale(' + start.width / end.width + ')' },
        { translate: '0 0', transform: 'scale(1)' }
      ],
      { duration: 300, easing: 'cubic-bezier(.333,0,.667,1)' }
    )
    return () => flight.cancel()
  }, [full, track, reduce])
  return [full, expand] as const
}

export function Cover({
  src,
  paused,
  tilt,
  reduce,
  action
}: {
  action?: React.ImgHTMLAttributes<HTMLImageElement>
  src?: string
  paused: boolean
  tilt: boolean
  reduce: boolean
}) {
  const ref = useRef<HTMLImageElement>(null)
  const scale = paused && !reduce ? 0.8 : 1
  const last = useRef(scale)
  usePreviewExit(tilt && !reduce, () => ref.current?.style.removeProperty('transform'))
  useLayoutEffect(() => {
    const el = ref.current!
    if (!el.closest('.album')) return
    const start = last.current
    last.current = scale
    el.style.scale = String(scale)
    el.style.removeProperty('transform')
    if (reduce || start === scale) return
    const bounce = el.animate(coverSpring(start, scale), { duration: 540 })
    return () => bounce.cancel()
  }, [scale, reduce])
  useLayoutEffect(() => {
    const el = ref.current!
    return () => {
      el.style.removeProperty('transform')
    }
  }, [tilt, src])
  return (
    <img
      {...action}
      ref={ref}
      className={'cover ' + (paused ? 'paused' : '')}
      alt=""
      draggable={false}
      src={src || fallback}
      onLoad={(e) => {
        const image = e.currentTarget
        image.toggleAttribute('data-placeholder', image.getAttribute('src') === fallback)
      }}
      onError={(e) => {
        if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
      }}
      onPointerMove={(e) => {
        const el = e.currentTarget
        if (!tilt || reduce || !el.closest('.album')) return
        const b = el.getBoundingClientRect()
        el.style.transform =
          'perspective(850px) rotateX(' +
          (0.5 - (e.clientY - b.y) / b.height) * 6 +
          'deg) rotateY(' +
          ((e.clientX - b.x) / b.width - 0.5) * 6 +
          'deg)'
      }}
      onPointerLeave={(e) => e.currentTarget.style.removeProperty('transform')}
    />
  )
}
