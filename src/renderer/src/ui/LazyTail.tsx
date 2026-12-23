import { useEffect, useRef, useState, type RefObject } from 'react'
import { LoaderCircle, RefreshCw } from 'lucide-react'
import './lazy-tail.css'

const endings = {
  songs: ['到底啦，好歌可以单曲循环', 'End of the list. Time for an encore!'],
  results: ['翻到底啦，给手指放个假', 'All caught up. Take five!'],
  comments: ['评论翻完啦，余音还在', 'Last comment. The music lingers.'],
  videos: ['放映结束，彩蛋也看完啦', 'That’s a wrap. Roll credits!'],
  captions: ['最后一句，刚好收尾', 'That’s the final line.'],
  favorites: ['收藏翻完啦，满满都是偏爱', 'That’s the last of your favorites.'],
  logs: ['日志翻到底啦', 'End of the log']
}

// Keep the message readable even when motion is off. Observe only the first
// appearance, without tying any pending animations to the scroll position.
export function ListEnd({ en, kind }: { en: boolean; kind: keyof typeof endings }) {
  const marker = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = marker.current
    if (
      !el ||
      el.closest('.reduce, .still-feedback') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return
    const root = el.closest('.scroll, .body, .tool-body')
    const inset = root ? parseFloat(getComputedStyle(root).scrollPaddingBottom) || 0 : 0
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.intersectionRatio >= 0.5)) return
        observer.disconnect()
        el.dataset.arrived = ''
      },
      { root, rootMargin: `0px 0px -${inset}px`, threshold: 0.5 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={marker} className="list-end">
      <span aria-hidden="true" />
      {endings[kind][en ? 1 : 0]}
      <span aria-hidden="true" />
    </div>
  )
}

// Key this component by the committed query and page. A failed page is only
// retried explicitly, even if the user scrolls away and back.
export function LazyTail({
  en,
  load,
  batch,
  scrollRoot,
  fill = false,
  auto = true
}: {
  en: boolean
  load: () => Promise<void>
  auto?: boolean
  batch?: number
  /** Stable viewport when a responsive panel moves scrolling to an ancestor. */
  scrollRoot?: RefObject<HTMLElement | null>
  fill?: boolean
}) {
  const node = useRef<HTMLButtonElement>(null)
  const [status, setStatus] = useState<'ready' | 'busy' | 'failed'>('ready')
  const pending = useRef(false)
  const filled = useRef(false)
  const latest = useRef(load)
  latest.current = load
  async function next() {
    if (pending.current) return
    pending.current = true
    setStatus('busy')
    try {
      await latest.current()
      setStatus('ready')
    } catch {
      setStatus('failed')
    } finally {
      pending.current = false
    }
  }
  useEffect(() => {
    const target = node.current,
      root = scrollRoot?.current ?? target?.parentElement
    if (!target || !root || !auto || status !== 'ready') return
    // The provider page can end in the middle of a requested batch. Fetch the
    // next cursor once, even if the sentinel has moved below the viewport.
    if (fill && !filled.current && !target.closest('[inert],[hidden]')) {
      filled.current = true
      void next()
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((e) => e.isIntersecting) &&
          target.isConnected &&
          !target.closest('[inert],[hidden]')
        )
          void next()
      },
      { root, rootMargin: '0px 0px 96px' }
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [status, auto, fill, scrollRoot])
  return (
    <button
      ref={node}
      type="button"
      className="lazy-tail"
      data-state={status}
      disabled={status === 'busy'}
      onClick={() => void next()}
      aria-live="polite"
    >
      {status === 'busy' ? (
        <>
          <LoaderCircle size={16} />
          {en ? 'Loading…' : '正在加载…'}
        </>
      ) : status === 'failed' ? (
        <>
          <RefreshCw size={16} />
          {batch && <span>{en ? 'Batch ' + batch : '第 ' + batch + ' 批'}</span>}
          {en ? 'Could not load more · Retry' : '加载失败，点击重试'}
        </>
      ) : en ? (
        'Load more'
      ) : (
        '加载更多'
      )}
    </button>
  )
}
