import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, RefreshCw } from 'lucide-react'
import './lazy-tail.css'

// Key this component by the committed query and page. A failed page is only
// retried explicitly, even if the user scrolls away and back.
export function LazyTail({
  en,
  load,
  batch,
  fill = false,
  auto = true
}: {
  en: boolean
  load: () => Promise<void>
  auto?: boolean
  batch?: number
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
      root = target?.parentElement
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
  }, [status, auto, fill])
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
