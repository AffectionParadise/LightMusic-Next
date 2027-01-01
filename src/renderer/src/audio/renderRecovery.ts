// 解码器仍播放时 Chromium 可能停绘。仅依渲染时钟判断音频图停滞，静音、缓冲和主动暂停均不重启输出。
type Target = {
  session: number
  epoch?: number
  route: number
  media: Pick<HTMLMediaElement, 'seeking' | 'paused' | 'readyState' | 'currentTime'>
  started: boolean
}
type Clock = Pick<AudioContext, 'currentTime' | 'state' | 'resume' | 'suspend' | 'addEventListener' | 'removeEventListener'>

export function watchRenderClock(
  ctx: Clock,
  target: () => Target | null,
  play: () => void,
  reconnect?: () => Promise<void>
) {
  let disposed = false
  let pending = false
  let release: (() => void) | undefined
  let owner: Target | null = null
  let last = -1
  let attempts = 0
  let next = 0
  const devices = globalThis.navigator?.mediaDevices
  const same = (a: Target, b: Target | null) =>
    !!b && a.session === b.session && a.route === b.route && a.media === b.media && a.epoch === b.epoch

  function reset() {
    last = -1
    attempts = next = 0
  }
  const current = () => {
    if (disposed || ctx.state === 'closed') return null
    const task = target()
    return task && !task.media.seeking ? task : null
  }
  // 设备状态改变时音频请求可能仍未完成，每秒轮询前释放占位并复查实际上下文。
  async function settle(operation?: Promise<void>, limit = 800) {
    let timeout: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<void>((resolve) => {
      release = resolve
      timeout = setTimeout(resolve, limit)
    })
    try {
      await (operation ? Promise.race([operation, deadline]) : deadline)
    } finally {
      clearTimeout(timeout)
      release = undefined
    }
  }
  async function recover(task: Target) {
    // 设备被占用时按 1、2、4、8 秒退避，路由改变或进度前进后重置次数。
    if (pending || attempts >= 5 || Date.now() < next) return
    pending = true
    next = Date.now() + 1000 * 2 ** attempts++
    try {
      const frozen = ctx.state === 'running' ? ctx.currentTime : undefined
      const position = task.media.currentTime
      if (frozen !== undefined) await settle(ctx.suspend())
      if (!same(task, current())) return
      await settle(ctx.resume())
      if (reconnect && task.started && same(task, current())) {
        // 端点被抢占时，恢复请求可能一直挂起，也可能已返回运行状态却没有任何新音频块。
        // 留出多个输出周期，仅在同一会话的媒体与渲染时钟都没有前进时重连原输出。
        const stopped = () => frozen !== undefined && ctx.state === 'running' && ctx.currentTime === frozen &&
          !task.media.paused && task.media.readyState >= 3 && task.media.currentTime === position
        if (stopped()) await settle(undefined, 320)
        const live = current()
        if (!live || !same(task, live)) return
        if (ctx.state === 'suspended' || (live.started && stopped())) {
          await settle(reconnect())
          if (!same(task, current())) return
          if (ctx.state === 'suspended') await settle(ctx.resume())
        }
      }
      // 上次采样在重置前，需留足一个渲染周期。
      last = -1
      const live = current()
      if (live && same(task, live) && ctx.state === 'running' && live.media.paused &&
          (live.started || live.media.readyState >= 3)) play()
    } catch {
      if (attempts === 5) console.warn('Audio render clock has not recovered')
    } finally {
      pending = false
    }
  }
  function inspect(event?: Event) {
    if (disposed || pending) return
    const task = current()
    if (!task || !same(task, owner) || event?.type === 'devicechange') reset()
    owner = task
    if (!task) return
    if (ctx.state !== 'running') {
      void recover(task)
      return
    }
    // 状态变化不能充当时钟，运行通知可能早于首个音频块。
    if (event || !task.started || task.media.paused || task.media.readyState < 3) {
      last = -1
      return
    }
    const now = ctx.currentTime
    if (last === now) void recover(task)
    else {
      if (last >= 0) attempts = next = 0
      last = now
    }
  }
  ctx.addEventListener('statechange', inspect)
  devices?.addEventListener('devicechange', inspect)
  const timer = setInterval(inspect, 1000)
  return () => {
    disposed = true
    release?.()
    clearInterval(timer)
    ctx.removeEventListener('statechange', inspect)
    devices?.removeEventListener('devicechange', inspect)
  }
}
