import type { Rectangle, BrowserWindow } from 'electron'

// A caller that tracks logical bounds can retarget without rounding them through getBounds().
export function resizeMotion(win: BrowserWindow, draw: (rect: Rectangle) => void) {
  let timer: NodeJS.Timeout | undefined, target: Rectangle | undefined
  const stop = () => {
    clearInterval(timer)
    timer = undefined
    target = undefined
  }
  win.once('closed', stop)
  function to(
    rect: Rectangle,
    animate: boolean,
    drawer?: { from: Rectangle; step: number; interval: number },
    travel = false
  ) {
    if (win.isDestroyed()) return
    const from = drawer?.from ?? win.getBounds()
    if (
      animate &&
      target &&
      target.width === rect.width &&
      target.height === rect.height &&
      target.x === rect.x &&
      target.y === rect.y
    ) {
      draw(from)
      return
    }
    stop()
    if (
      !animate ||
      !win.isVisible() ||
      (from.width === rect.width &&
        from.height === rect.height &&
        (!travel || (from.x === rect.x && from.y === rect.y)))
    )
      return draw(rect)
    target = rect
    const step = drawer && (rect.y - from.y) % drawer.step === 0 ? drawer.step : 1
    const start = performance.now()
    timer = setInterval(
      () => {
        if (win.isDestroyed()) return stop()
        const t = Math.min(1, (performance.now() - start) / (travel ? 280 : 200))
        if (t === 1) {
          stop()
          return draw(rect)
        }
        // Ease both ends of a drawer reveal so the first frame doesn't jump
        // dozens of pixels. Keep the desktop lyric toolbar's quick ease-out.
        const progress = travel
          ? t * t * t * (10 + t * (-15 + 6 * t))
          : drawer
            ? t * t * (3 - 2 * t)
            : 1 - (1 - t) ** 3
        const mix = (a: number, b: number, unit = 1) => a + Math.round(((b - a) * progress) / unit) * unit
        const x = mix(from.x, rect.x),
          y = mix(from.y, rect.y, step)
        draw({
          x,
          y,
          width: mix(from.x + from.width, rect.x + rect.width) - x,
          height: mix(from.y + from.height, rect.y + rect.height) - y
        })
      },
      drawer?.interval ?? (travel ? 8 : 15)
    )
  }
  return { to, stop, active: () => !!timer }
}
