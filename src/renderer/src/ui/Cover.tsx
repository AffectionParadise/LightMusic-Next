import { usePreviewExit } from '../lib/Interactions'
import { useLayoutEffect, useRef, useState } from 'react'
import { coverSpring } from '../../../core/motion'
import fallback from '../../../../resources/icon/brand/cover.svg'

function visibleCover() {
  const album = document.querySelector<HTMLElement>('.album .album-art:not([data-immersive]), .album .cover')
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

type CoverProps = {
  action?: React.ImgHTMLAttributes<HTMLImageElement>
  src?: string
  paused: boolean
  tilt: boolean
  reduce: boolean
}

export function AlbumCover({ src, reduce, immersive, thumbnail, ...props }: CoverProps & {
  immersive: boolean
  thumbnail?: string
}) {
  const [ready, setReady] = useState<{ src?: string; image: string }>()
  const [art, setArt] = useState({ current: fallback, previous: '' })
  const outgoing = useRef<HTMLImageElement>(null)
  const opening = useRef(true)

  useLayoutEffect(() => {
    // 展开时接住播放栏里已经显示的同一张缩略图，避免飞入途中闪过占位图。
    if (opening.current) {
      opening.current = false
      const small = document.querySelector<HTMLImageElement>('.openSong .cover')
      if (thumbnail && small?.complete && small.naturalWidth && small.getAttribute('src') === thumbnail) {
        setArt({ current: thumbnail, previous: '' })
      }
    }
    let active = true
    function present(image: string) {
      if (active) {
        clearTimeout(wait)
        setReady({ src, image })
      }
    }
    // 短暂缺图时保留已显示的画面，慢请求则回到品牌占位，避免长期显示上一首。
    const wait = window.setTimeout(() => present(fallback), 240)
    if (!src) return () => clearTimeout(wait)
    const image = new Image()
    image.src = src
    image.decode().then(() => present(src), () => present(fallback))
    return () => {
      active = false
      clearTimeout(wait)
      image.removeAttribute('src')
    }
  }, [src, thumbnail])

  useLayoutEffect(() => {
    const next = ready && ready.src === src ? ready.image : art.current
    if (!art.previous) {
      if (next !== art.current) setArt({ current: next, previous: reduce ? '' : art.current })
      return
    }
    // 只保留两层。切回上一张时从当前帧反向播放，其他连续切换只接收最后一张。
    const fade = outgoing.current?.getAnimations().find(a =>
      a instanceof CSSAnimation && a.animationName === 'album-dissolve'
    )
    if (!fade || reduce) {
      setArt({ current: next, previous: '' })
      return
    }
    const reverse = next === art.previous
    if ((fade.playbackRate < 0) !== reverse) fade.reverse()
    let active = true
    const finish = () => {
      if (active) setArt({ current: reverse ? art.previous : art.current, previous: '' })
    }
    void fade.finished.then(finish, finish)
    return () => { active = false }
  }, [art, ready, reduce, src])

  return (
    <span className="album-art" data-immersive={immersive || undefined}>
      <Cover
        {...props}
        src={art.current}
        reduce={reduce || !!immersive}
        outgoing={outgoing}
        previous={reduce ? '' : art.previous}
      />
    </span>
  )
}

export function Cover({ src, paused, tilt, reduce, action, outgoing, previous }: CoverProps & {
  outgoing?: React.RefObject<HTMLImageElement | null>
  previous?: string
}) {
  const ref = useRef<HTMLImageElement>(null)
  const scale = paused && !reduce ? 0.8 : 1
  const last = useRef(scale)
  function transform(value: string) {
    if (ref.current) ref.current.style.transform = value
    if (outgoing?.current) outgoing.current.style.transform = value
  }
  usePreviewExit(tilt && !reduce, () => transform(''))
  useLayoutEffect(() => {
    const el = ref.current!
    if (!el.closest('.album')) return
    const start = last.current
    last.current = scale
    const layers = outgoing?.current ? [el, outgoing.current] : [el]
    for (const layer of layers) {
      layer.style.scale = String(scale)
      layer.style.removeProperty('transform')
    }
    if (reduce || start === scale) return
    const frames = coverSpring(start, scale)
    const bounce = layers.map(layer => layer.animate(frames, { duration: 540 }))
    return () => bounce.forEach(animation => animation.cancel())
  }, [scale, reduce, outgoing])
  useLayoutEffect(() => {
    const el = ref.current!
    const old = outgoing?.current
    return () => {
      el.style.removeProperty('transform')
      old?.style.removeProperty('transform')
    }
  }, [tilt, src, outgoing])
  const image = (
    <img
      {...action}
      ref={ref}
      className={'cover ' + (paused ? 'paused' : '')}
      alt=""
      draggable={false}
      src={src || fallback}
      data-placeholder={src === fallback || undefined}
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
        transform(
          'perspective(850px) rotateX(' +
          (0.5 - (e.clientY - b.y) / b.height) * 6 +
          'deg) rotateY(' +
          ((e.clientX - b.x) / b.width - 0.5) * 6 +
          'deg)'
        )
      }}
      onPointerLeave={() => transform('')}
    />
  )
  if (!outgoing) return image
  return (
    <>
      {image}
      <img
        ref={outgoing}
        className="album-outgoing"
        inert
        aria-hidden="true"
        alt=""
        draggable={false}
        src={previous || undefined}
        data-placeholder={previous === fallback || undefined}
      />
    </>
  )
}
