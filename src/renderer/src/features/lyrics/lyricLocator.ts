import type { Band } from '../../../../core/lyricReading'

// 主动定位会跨越多个视口，逐行弹簧无法覆盖中途经过的所有歌词。
// 只移动真实滚动位置，键盘改选、重排或反向定位时从屏上位置重新起步。
export function lyricLocator() {
  let frame: number | undefined
  let destination: number | undefined
  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = destination = undefined
  }
  function move(list: Pick<HTMLElement, 'scrollHeight' | 'clientHeight' | 'scrollTop' | 'isConnected'>,
    top: number, duration: number, voices?: Band) {
    const end = Math.max(0, Math.min(top, list.scrollHeight - list.clientHeight))
    if (duration && destination === end) return
    stop()
    // 近距离回到对唱时，先保证两条正在唱的声部都在可见范围，再平滑回到锚点。
    // 跨视口跳转仍从当前画面起步，不能直接跳到远处的歌词。
    if (voices && Math.abs(end - list.scrollTop) < list.clientHeight &&
        voices.top >= end && voices.bottom <= end + list.clientHeight) {
      const first = Math.max(voices.bottom - list.clientHeight, Math.min(voices.top, list.scrollTop))
      if (first !== list.scrollTop) list.scrollTop = first
    }
    const start = list.scrollTop
    const distance = end - start
    if (!duration || Math.abs(distance) < 1) {
      if (distance) list.scrollTop = end
      return
    }
    // 短距离轻推，长距离限定时长，避免从曲尾返回时长时间失去跟随。
    const span = Math.min(duration, 440, 190 + 105 * Math.sqrt(Math.abs(distance) / Math.max(1, list.clientHeight)))
    const began = performance.now()
    destination = end
    function tick(now: number) {
      if (!list.isConnected) return stop()
      const t = Math.min(1, Math.max(0, (now - began) / span))
      list.scrollTop = t === 1 ? end : start + distance * t * t * (3 - 2 * t)
      if (t < 1) frame = requestAnimationFrame(tick)
      else frame = destination = undefined
    }
    frame = requestAnimationFrame(tick)
  }
  return { move, stop, active: () => frame !== undefined }
}
