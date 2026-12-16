import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react'
import type { GalleryPhoto } from '../../shared/model'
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
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, select] = useState(0)
  const [zoom, magnify] = useState(100)
  const [failed, fail] = useState(false)
  const visible = photos.filter((t) =>
    (name + ' ' + t.title).toLowerCase().includes(filter.trim().toLowerCase())
  )
  const photo = visible[index]
  function open(at: number) {
    if (!visible[at]) return
    select(at)
    magnify(100)
    fail(false)
    if (!dialog.current?.open) dialog.current?.showModal()
  }
  const adjust = (step: number) => magnify((v) => Math.min(300, Math.max(50, v + step)))
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  if (!visible.length) return <p>{cn('没有匹配的图片', 'No matching pictures')}</p>
  return (
    <>
      <div className="photo-grid">
        {visible.map((item, i) => (
          <button type="button" key={item.src} title={item.title || name} onClick={() => open(i)}>
            <img src={item.src} loading="lazy" alt={item.title || name + ' ' + (i + 1)} />
          </button>
        ))}
      </div>
      <dialog
        className="photo-view"
        ref={dialog}
        aria-label={cn('查看图片', 'View image')}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'ArrowLeft') open(index - 1)
          if (e.key === 'ArrowRight') open(index + 1)
          if (e.key === '+' || e.key === '=') adjust(25)
          if (e.key === '-') adjust(-25)
          if (e.key === 'Escape') {
            e.preventDefault()
            dialog.current?.close()
          }
        }}
      >
        <header>
          <span>{photo?.title || name}</span>
          <button
            type="button"
            aria-label={cn('关闭图片', 'Close image')}
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </header>
        <div className="photo-stage" key={photo?.src}>
          {failed ? (
            <p>{cn('图片加载失败', 'Image unavailable')}</p>
          ) : (
            <img
              src={photo?.src}
              alt={photo?.title || name}
              onError={() => fail(true)}
              style={{ width: zoom + '%', height: zoom + '%' }}
              onDoubleClick={() => magnify(zoom === 100 ? 200 : 100)}
            />
          )}
        </div>
        <footer>
          <button
            type="button"
            aria-label={cn('上一张', 'Previous image')}
            disabled={index === 0}
            onClick={() => open(index - 1)}
          >
            <ChevronLeft />
          </button>
          <span aria-live="polite">
            {index + 1} / {visible.length}
          </span>
          <button
            type="button"
            aria-label={cn('下一张', 'Next image')}
            disabled={index + 1 >= visible.length}
            onClick={() => open(index + 1)}
          >
            <ChevronRight />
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
        </footer>
      </dialog>
    </>
  )
}
