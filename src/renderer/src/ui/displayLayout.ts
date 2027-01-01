// 同一 CSS 视口移到另一块屏幕时可能只有分辨率媒体查询发生变化。
// 每次按最新像素比重新订阅，快速往返时跳过已经失效的旧通知。
export function watchPixelRatio(win: Window, changed: () => void, trackFrames = false) {
  let ratio = win.devicePixelRatio
  let query = win.matchMedia('(resolution: ' + ratio + 'dppx)')
  function check() {
    if (ratio === win.devicePixelRatio) return
    query.removeEventListener('change', check)
    ratio = win.devicePixelRatio
    query = win.matchMedia('(resolution: ' + ratio + 'dppx)')
    query.addEventListener('change', check)
    changed()
  }
  query.addEventListener('change', check)
  // Chromium 在视口尺寸不变时可能延迟媒体查询通知。只在菜单打开期间逐帧核对，
  // 先登记下一帧，使本次换屏触发的菜单卸载可以同步取消它。
  function sample() {
    frame = win.requestAnimationFrame(sample)
    check()
  }
  let frame = trackFrames ? win.requestAnimationFrame(sample) : undefined
  return () => {
    if (frame !== undefined) win.cancelAnimationFrame(frame)
    query.removeEventListener('change', check)
  }
}

export type DisplayChange = 'resize' | 'density' | 'desktop-paused' | 'desktop-changing' | 'desktop-recovered'

// 恢复通知可能晚于真实 resize，也可能是同尺寸恢复时唯一的重排机会。
export function watchDisplayLayout(update: (reason: DisplayChange) => void, trackFrames = false) {
  const listeners = new AbortController()
  const stop = watchPixelRatio(window, () => update('density'), trackFrames)
  for (const name of ['resize', 'desktop-paused', 'desktop-changing', 'desktop-recovered'] as const)
    window.addEventListener(name, () => update(name), { signal: listeners.signal })
  return () => {
    stop()
    listeners.abort()
  }
}
