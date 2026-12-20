import { Icon } from '../../ui/Controls'
import { largeCover, tileCover } from '../../../../shared/picture'
import { ResourceButton } from '../../ui/ResourceTools'
import { Layer, useDialogFocus } from '../../ui/Popups'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Scan, RotateCw, RotateCcw, ChevronLeft, ChevronRight, ZoomOut, ZoomIn } from 'lucide-react'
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
          <button type="button" key={item.src} data-tip={item.title || name} onClick={() => select(i)}>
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

// Scrollbars belong to the stage but are not part of its blank canvas.
function isBlank(target: EventTarget | null, x: number, y: number) {
  if (!(target instanceof HTMLElement) || !target.hasAttribute('data-photo-blank')) return false
  const rect = target.getBoundingClientRect()
  return x < rect.left + target.clientWidth && y < rect.top + target.clientHeight
}

// The browser may dispatch a click on the common ancestor of the press and
// release. Reject drags even if they return to their starting point.
function moved(start: { x: number; y: number }, event: React.MouseEvent) {
  return Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5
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
  const stage = useRef<HTMLDivElement>(null)
  const press = useRef<{ x: number; y: number } | null>(null)
  const pan = useRef<{ id: number; x: number; y: number } | null>(null)
  const [pannable, setPannable] = useState(false)
  const [index, select] = useState(initial)
  const [rotation, rotate] = useState(0)
  const [zoom, magnify] = useState(100)
  const [failed, fail] = useState(false)
  const [retry, fallback] = useState(false)
  const [size, measure] = useState<{ w: number; h: number }>()
  const photo = photos[index]
  const src = photo?.src
  const large = largeCover(src)
  const album = photos.length > 1
  const title = photo?.title || name
  useLayoutEffect(() => {
    const el = stage.current
    if (!el || !size) return
    // Keep the middle of the image visible when zooming in or turning it.
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
    const observer = new ResizeObserver(() =>
      setPannable(el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [size, zoom, rotation])

  function resetImage() {
    // A change of image removes the retry button and disables the tools.
    if (dialog.current?.querySelector('.photo-tools :focus, .photo-error :focus')) {
      dialog.current.focus({ preventScroll: true })
    }
    pan.current = null
    press.current = null
    fail(false)
    fallback(false)
    measure(undefined)
  }
  function open(at: number) {
    if (!photos[at] || at === index) return
    select(at)
    rotate(0)
    magnify(100)
    resetImage()
  }
  const adjust = (step: number) => magnify((v) => Math.min(300, Math.max(50, v + step)))
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  function action(zh: string, eng: string, shortcut: string) {
    const label = cn(zh, eng)
    return { 'aria-label': label, 'data-tip': label + ' · ' + shortcut, 'data-tip-key': shortcut }
  }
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
      data-photo-blank
      onPointerDown={(e) => {
        const { clientX: x, clientY: y } = e
        press.current = e.isPrimary && e.button === 0 && isBlank(e.target, x, y) ? { x, y } : null
      }}
      onPointerMove={(e) => {
        if (press.current && moved(press.current, e)) press.current = null
      }}
      onPointerCancel={() => {
        press.current = null
      }}
      onClick={(e) => {
        e.stopPropagation()
        const start = press.current
        press.current = null
        if (!start || moved(start, e)) return
        if (isBlank(document.elementFromPoint(e.clientX, e.clientY), e.clientX, e.clientY)) close()
      }}
    >
      <section
        ref={dialog}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        className="photo-view"
        data-photo-blank
        data-album={album || undefined}
        aria-label={avatar ? name : cn('查看图片', 'View image')}
        onKeyDown={(e) => {
          if (e.key !== 'Tab') e.stopPropagation()
          if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault()
            open(e.key === 'Home' ? 0 : photos.length - 1)
          }
          if (album && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) e.preventDefault()
          if (e.key === 'ArrowLeft') open(index - 1)
          if (e.key === 'ArrowRight') open(index + 1)
          if (size) {
            if (e.key.toLowerCase() === 'r') rotate((n) => n + (e.shiftKey ? -90 : 90))
            if (e.key === '+' || e.key === '=') adjust(25)
            if (e.key === '-') adjust(-25)
            if (e.key === '0') magnify(100)
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
          }
        }}
      >
        <header className="photo-header" data-photo-blank>
          {album && (
            <b aria-live="polite">
              {index + 1} / {photos.length}
            </b>
          )}
          <span dir="auto" data-tip={title}>{title}</span>
          {size && <small>{size.w} × {size.h}</small>}
          <div className="photo-hint">
            {size && (
              <small>
                {pannable ? cn('拖动查看细节', 'Drag to pan') : cn('双击图片缩放', 'Double-click to zoom')}
                {' · '}
              </small>
            )}
            {cn('点击空白处关闭', 'Click outside the image to close')}
          </div>
          <button
            type="button"
            className="photo-close"
            {...action('关闭图片', 'Close image', 'Esc')}
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </header>
        {album && (
          <button
            type="button"
            className="photo-prev"
            {...action('上一张', 'Previous image', '←')}
            aria-disabled={index === 0}
            onClick={() => open(index - 1)}
          >
            <ChevronLeft />
          </button>
        )}
        <div ref={stage} className="photo-stage" data-photo-blank key={src} aria-busy={!failed && !size}>
          {failed ? (
            <div className="photo-error">
              <p role="status">{cn('图片加载失败', 'Image unavailable')}</p>
              <button type="button" onClick={resetImage}>
                {cn('重新加载', 'Retry')}
              </button>
            </div>
          ) : (
            <div className="photo-frame" hidden={!size} style={{ width, aspectRatio: w && h ? w / h : 1 }}>
              <img
                src={retry ? src : large}
                alt={title}
                draggable={false}
                data-pan={pannable || undefined}
                onLoad={({ currentTarget: img }) => measure({ w: img.naturalWidth, h: img.naturalHeight })}
                onError={() => (!retry && large !== src ? fallback(true) : fail(true))}
                style={{
                  width: turned && w && h ? (h / w) * 100 + '%' : '100%',
                  height: 'auto',
                  rotate: rotation + 'deg'
                }}
                onPointerDown={(e) => {
                  const el = stage.current
                  if (!el || !pannable || e.button !== 0 || !e.isPrimary) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  pan.current = { id: e.pointerId, x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop }
                }}
                onPointerMove={(e) => {
                  const drag = pan.current
                  if (drag?.id === e.pointerId && e.currentTarget.hasPointerCapture(e.pointerId)) {
                    stage.current?.scrollTo(drag.x - e.clientX, drag.y - e.clientY)
                  }
                }}
                onLostPointerCapture={() => {
                  pan.current = null
                }}
                onDoubleClick={() => magnify(zoom === 100 ? 200 : 100)}
              />
            </div>
          )}
        </div>
        {album && (
          <button
            type="button"
            className="photo-next"
            {...action('下一张', 'Next image', '→')}
            aria-disabled={index + 1 >= photos.length}
            onClick={() => open(index + 1)}
          >
            <ChevronRight />
          </button>
        )}
        <div className="photo-tools" role="group" aria-label={cn('图片工具', 'Image tools')}>
          <button
            type="button"
            {...action('向左旋转', 'Rotate left', 'Shift + R')}
            disabled={!size}
            onClick={() => rotate((n) => n - 90)}
          >
            <RotateCcw />
          </button>
          <button
            type="button"
            {...action('向右旋转', 'Rotate right', 'R')}
            disabled={!size}
            onClick={() => rotate((n) => n + 90)}
          >
            <RotateCw />
          </button>
          <i />
          <button
            type="button"
            {...action('缩小图片', 'Zoom out', '−')}
            disabled={!size}
            aria-disabled={zoom === 50}
            onClick={() => adjust(-25)}
          >
            <ZoomOut />
          </button>
          <button
            type="button"
            className="photo-fit"
            {...action('适应窗口', 'Fit to window', '0')}
            disabled={!size}
            onClick={() => magnify(100)}
          >
            <Scan aria-hidden="true" />
            <span aria-live="polite">{zoom}%</span>
          </button>
          <button
            type="button"
            {...action('放大图片', 'Zoom in', '+')}
            disabled={!size}
            aria-disabled={zoom === 300}
            onClick={() => adjust(25)}
          >
            <ZoomIn />
          </button>
          {!avatar && photo && !failed && (
            <>
              <i />
              <ResourceButton key={src} en={en} label={cn('导出图片', 'Save image')} src={photo.src} />
            </>
          )}
        </div>
      </section>
    </div>
  )
}
