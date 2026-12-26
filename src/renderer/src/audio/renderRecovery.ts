// The decoder may still be playing while Chromium has stopped rendering.
// Only the render clock is evidence of a stalled graph. Quiet passages,
// decoder buffering and explicit pauses must never restart an output.
type Target = {
  session: number
  epoch?: number
  route: number
  media: Pick<HTMLMediaElement, 'seeking' | 'paused' | 'readyState'>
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
  // A device can change state without settling the Web Audio promise. Release
  // the slot before the next one-second poll and recheck the actual context.
  async function settle(operation: Promise<void>) {
    let timeout: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<void>((resolve) => {
      release = resolve
      timeout = setTimeout(resolve, 800)
    })
    try {
      await Promise.race([operation, deadline])
    } finally {
      clearTimeout(timeout)
      release = undefined
    }
  }
  async function recover(task: Target) {
    // Do not spin on an occupied device. Retry after 1, 2, 4 and 8 s.
    // A route change or forward progress restores the retry budget.
    if (pending || attempts >= 5 || Date.now() < next) return
    pending = true
    next = Date.now() + 1000 * 2 ** attempts++
    try {
      if (ctx.state === 'running') await settle(ctx.suspend())
      if (!same(task, current())) return
      await settle(ctx.resume())
      // After WASAPI preemption Chromium can leave every resume pending,
      // even once the other process has released the endpoint.
      if (reconnect && task.started && ctx.state === 'suspended' && same(task, current())) {
        await settle(reconnect())
        if (!same(task, current())) return
        if (ctx.state === 'suspended') await settle(ctx.resume())
      }
      // The previous sample predates the reset. Allow a full render interval.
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
    // A statechange is not a timer tick. In particular the 'running'
    // notification can be delivered before the first audio quantum.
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
