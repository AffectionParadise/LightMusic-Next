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

// 关闭动效时仍保证提示可读，仅观察首次出现，不将待执行动画绑定到滚动位置。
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

// 按已提交查询和页码标识组件。失败页只允许主动重试，滚出再返回也不自动请求。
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
  /** 响应式面板将滚动移交祖先时保持视口稳定。 */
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
    // 请求批次可能跨越音源分页，即使哨兵已移到视口下方，也要按下一游标补取一次。
    if (fill && !filled.current && !target.closest('[inert],[hidden]')) {
      filled.current = true
      void next()
      return
    }
    let watching = true
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          watching &&
          entries.some((e) => e.isIntersecting) &&
          target.isConnected &&
          !target.closest('[inert],[hidden]')
        )
          void next()
      },
      { root, rootMargin: '0px 0px 96px' }
    )
    observer.observe(target)
    return () => {
      watching = false
      observer.disconnect()
    }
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
