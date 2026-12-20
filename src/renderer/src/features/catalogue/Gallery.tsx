import { largeCover, tileCover } from '../../../../shared/picture'
import { ResourceButton } from '../../ui/ResourceTools'
import { Layer, useDialogFocus } from '../../ui/Popups'
import { useEffect, useState } from 'react'
import { Scan, RotateCw, RotateCcw, ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react'
import type { GalleryPhoto } from '../../../../shared/model'
import './gallery.css'

export function Gallery({
  photos,
  name,
  filter,
  en
}: {
  photos: GalleryPhoto[]
  name: string
  filter: string
  en: boolean
}) {
  const [index, select] = useState<number>()
  const visible = photos.filter((t) =>
    (name + ' ' + t.title).toLowerCase().includes(filter.trim().toLowerCase())
  )
  if (!visible.length) return <p>{en ? 'No matching pictures' : '没有匹配的图片'}</p>
  return (
    <>
      <div className="photo-grid">
        {visible.map((item, i) => (
          <button type="button" key={item.src} title={item.title || name} onClick={() => select(i)}>
            <img src={tileCover(item.src)} loading="lazy" alt={item.title || name + ' ' + (i + 1)} />
          </button>
        ))}
      </div>
      <Layer portal fullscreen>
        {index !== undefined && visible[index] && (
          <PhotoViewer
            photos={visible}
            initial={index}
            name={name}
            en={en}
            close={() => select(undefined)}
          />
        )}
      </Layer>
    </>
  )
}

export type Avatar = { src: string; name: string }

export function AvatarViewer({ avatar, en, close }: { avatar?: Avatar; en: boolean; close: () => void }) {
  const title = avatar ? (en ? avatar.name + '’s avatar' : avatar.name + '的头像') : ''
  return (
    <Layer portal fullscreen>
      {avatar && (
        <PhotoViewer avatar photos={[{ src: avatar.src, title }]} name={title} en={en} close={close} />
      )}
    </Layer>
  )
}

export function ArtworkViewer({en}:{en:boolean}) {
  const [photo, setPhoto] = useState<GalleryPhoto>()
  useEffect(() => {
    function view(e: Event) {
      const item = (e as CustomEvent<GalleryPhoto>).detail
      if (item && typeof item.src === 'string' && /^light:\/\/(cover|art|theme)\//.test(item.src)) setPhoto(item)
    }
    window.addEventListener('lightmusic-artwork', view)
    return () => window.removeEventListener('lightmusic-artwork', view)
  }, [])
  return <Layer portal fullscreen>{photo && <PhotoViewer key={photo.src} photos={[photo]} name={photo.title} en={en} close={()=>setPhoto(undefined)} />}</Layer>
}

function PhotoViewer({
  photos,
  initial = 0,
  avatar,
  name,
  en,
  close
}: {
  photos: GalleryPhoto[]
  initial?: number
  avatar?: boolean
  name: string
  en: boolean
  close: () => void
}) {
  const dialog = useDialogFocus<HTMLElement>('image')
  const [index, select] = useState(initial)
  const [rotation, rotate] = useState(0)
  const [zoom, magnify] = useState(100)
  const [failed, fail] = useState(false)
  const [retry, fallback] = useState(false)
  const [size, measure] = useState<{ w: number; h: number }>()
  const photo = photos[index]
  const src = photo?.src
  const large = largeCover(src)
  function open(at: number) {
    if (!photos[at] || at === index) return
    select(at)
    rotate(0)
    magnify(100)
    fail(false)
    fallback(false)
    measure(undefined)
  }
  const adjust = (step: number) => magnify((v) => Math.min(300, Math.max(50, v + step)))
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const turned = rotation % 180 !== 0
  const w = size && (turned ? size.h : size.w)
  const h = size && (turned ? size.w : size.h)
  // Fit both orientations inside the stage. A small image opens at its
  // actual resolution. Only explicit zoom may enlarge it beyond that.
  const width =
    w && h ? `min(${zoom}cqw, ${(zoom * w) / h}cqh, ${(w * zoom) / 100}px)` : '100%'
  return (
    <div
      className="backdrop photo-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={dialog}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        className="photo-view"
        aria-label={avatar ? name : cn('查看图片', 'View image')}
        onKeyDown={(e) => {
          if (e.key !== 'Tab') e.stopPropagation()
          if (e.key === 'Home') open(0)
          if (e.key === 'End') open(photos.length - 1)
          if (e.key.toLowerCase() === 'r') rotate((n) => n + (e.shiftKey ? -90 : 90))
          if (e.key === 'ArrowLeft') open(index - 1)
          if (e.key === 'ArrowRight') open(index + 1)
          if (e.key === '+' || e.key === '=') adjust(25)
          if (e.key === '-') adjust(-25)
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
          }
        }}
      >
        <header>
          <span>{photo?.title || name}</span>
          <button type="button" aria-label={cn('关闭图片', 'Close image')} onClick={close}>
            <X />
          </button>
        </header>
        <div className="photo-stage" key={src} aria-busy={!failed && !size}>
          {failed ? (
            <p role="status">{cn('图片加载失败', 'Image unavailable')}</p>
          ) : (
            <div className="photo-frame" style={{ width, aspectRatio: w && h ? w / h : 1 }}>
              <img
                hidden={!size}
                src={retry ? src : large}
                alt={photo?.title || name}
                draggable={false}
                onLoad={({ currentTarget: img }) => measure({ w: img.naturalWidth, h: img.naturalHeight })}
                onError={() => (!retry && large !== src ? fallback(true) : fail(true))}
                style={{
                  width: turned && w && h ? (h / w) * 100 + '%' : '100%',
                  height: 'auto',
                  rotate: rotation + 'deg'
                }}
                onDoubleClick={() => magnify(zoom === 100 ? 200 : 100)}
              />
            </div>
          )}
        </div>
        <footer>
          {!avatar && (
            <>
              <button
                type="button"
                aria-label={cn('上一张', 'Previous image')}
                disabled={index === 0}
                onClick={() => open(index - 1)}
              >
                <ChevronLeft />
              </button>
              <span aria-live="polite">
                {index + 1} / {photos.length}
              </span>
              <button
                type="button"
                aria-label={cn('下一张', 'Next image')}
                disabled={index + 1 >= photos.length}
                onClick={() => open(index + 1)}
              >
                <ChevronRight />
              </button>
            </>
          )}
          <button
            type="button"
            aria-label={cn('向左旋转', 'Rotate left')}
            onClick={() => rotate((n) => n - 90)}
          >
            <RotateCcw />
          </button>
          <button
            type="button"
            aria-label={cn('向右旋转', 'Rotate right')}
            onClick={() => rotate((n) => n + 90)}
          >
            <RotateCw />
          </button>
          <button
            type="button"
            aria-label={cn('缩小图片', 'Zoom out')}
            disabled={zoom === 50}
            onClick={() => adjust(-25)}
          >
            <Minus />
          </button>
          <button type="button" aria-label={cn('适应窗口', 'Fit to window')} onClick={() => magnify(100)}>
            <Scan size={15} aria-hidden="true" />
            {zoom}%
          </button>
          <button
            type="button"
            aria-label={cn('放大图片', 'Zoom in')}
            disabled={zoom === 300}
            onClick={() => adjust(25)}
          >
            <Plus />
          </button>
          {!avatar && photo && !failed && (
            <ResourceButton en={en} label={cn('导出图片', 'Save image')} src={photo.src} />
          )}
        </footer>
      </section>
    </div>
  )
}
