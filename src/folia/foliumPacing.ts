// 宿主的 onFrame 和沙箱里的动画回调使用同一上限。零表示跟随显示器。
export function foliumRate(requested: number | undefined, preview: boolean, paused: boolean) {
  const rate = requested && Number.isInteger(requested) && requested > 0 && requested <= 120 ? requested : 0
  const ceiling = paused ? 15 : preview ? 30 : 0
  return ceiling ? Math.min(rate || ceiling, ceiling) : rate
}

// 这个函数会原样注入独立的 srcdoc，不能捕获外部变量或依赖宿主窗口。
export function createFoliumPacer() {
  let last = -Infinity
  let due = -Infinity
  let rate = 0
  return (now: number, fps: number, force = false) => {
    if (!Number.isFinite(now) || now <= last) return false
    if (fps) {
      const step = 1000 / fps
      if (rate !== fps) due = last + step
      // 以计划时间保持相位。60 Hz 屏上的 24 帧应交替跨过两次、三次刷新。
      // 只补偿刷新取整误差，长帧后从当前时间重新计时，避免密集追帧。
      if (!force && now < due - 0.5) return false
      due = (force || now - due >= step ? now : due) + step
    }
    rate = fps
    last = now
    return true
  }
}
