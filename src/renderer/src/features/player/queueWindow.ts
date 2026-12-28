import { useLayoutEffect, useMemo, useState, type RefObject } from 'react'
import { listInsets } from '../../ui/useBrowsePosition'

// 队列行高固定，仅分区开始处额外增加标题，保存这些偏移即可，无需整队列测量数组。
export function queueLayout(count: number, height: number, headers: number[], extra: number) {
  function offset(index: number) {
    let lo = 0,
      hi = headers.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (headers[mid] < index) lo = mid + 1
      else hi = mid
    }
    return index * height + lo * extra
  }
  function at(y: number) {
    let lo = 0,
      hi = count
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (offset(mid + 1) <= y) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  function rows(y: number, viewport: number, jumping = false) {
    // 拖动滚动条会整屏替换，精细滚动恢复前两侧各留一个相邻项，避免每次停顿都解码十张屏外封面。边界含分区标题。
    const margin = (jumping || y === 0) && viewport > 0 ? 1 : 5
    const start = Math.max(0, at(y) - margin)
    // 首次调整大小时保留初始六行，只有实测视口及下方备用行需要时才扩展。
    const limit = at(y + viewport) + 1 + margin
    const end = Math.min(count, y === 0 ? Math.max(6, limit) : limit)
    const items = []
    for (let i = start; i < end; i++) items.push({ index: i, start: offset(i), end: offset(i + 1) })
    return items
  }
  return { offset, rows, total: offset(count) }
}

export function useQueueWindow(
  ref: RefObject<HTMLDivElement | null>,
  count: number,
  height: number,
  headings: Map<number, string>,
  extra: number
) {
  const layout = useMemo(
    () => queueLayout(count, height, Array.from(headings.keys()), extra),
    [count, height, headings, extra]
  )
  // 抽屉首帧避免同步布局，实际高度由尺寸观察器提供。rows() 已多留六项，
  // 初始估值为零可避免首次回调前多布局一屏。
  const [box, setBox] = useState({ top: 0, height: 0 })
  const [fast, setFast] = useState(false)
  const [reuse, setReuse] = useState(false)
  function measure() {
    const el = ref.current
    if (!el) return
    const top = el.scrollTop,
      height = el.clientHeight
    setBox((before) => (before.top === top && before.height === height ? before : { top, height }))
  }
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    let previous = 0
    let timer = 0
    function scroll() {
      const top = el!.scrollTop
      // 整屏跳转时封面仅出现一帧，避免拖动滚动条时解码大量无用图片。
      if (Math.abs(top - previous) >= el!.clientHeight || timer) {
        // 跳转结束显示封面时保留已挂载槽位，下次精细滚动再恢复常规位置键。
        setReuse(true)
        setFast(true)
        clearTimeout(timer)
        timer = window.setTimeout(() => {
          timer = 0
          setFast(false)
        }, 75)
      } else setReuse(false)
      previous = top
      measure()
    }
    el.addEventListener('scroll', scroll, { passive: true })
    return () => {
      resize.disconnect()
      clearTimeout(timer)
      el.removeEventListener('scroll', scroll)
    }
  }, [ref])
  function scrollToOffset(y: number) {
    if (!ref.current) return
    ref.current.scrollTop = y
    measure()
  }
  function scrollToIndex(i: number, { align }: { align: 'auto' | 'center' }) {
    const el = ref.current
    if (!el || i < 0 || i >= count) return
    const a = layout.offset(i),
      b = layout.offset(i + 1)
    if (a === 0 && el.scrollTop === 0 && align === 'center') return
    const available = Math.max(b - a, el.clientHeight - listInsets(el).bottom)
    if (align === 'center') scrollToOffset((a + b - available) / 2)
    else if (a < el.scrollTop) scrollToOffset(a)
    else if (b > el.scrollTop + available) scrollToOffset(b - available)
  }
  return {
    fast,
    reuse,
    getTotalSize: () => layout.total,
    getVirtualItems: () =>
      layout.rows(Math.min(box.top, Math.max(0, layout.total - box.height)), box.height, reuse),
    scrollToIndex,
    scrollToOffset
  }
}
