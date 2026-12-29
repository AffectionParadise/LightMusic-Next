export type BackgroundLifecyclePhase = 'empty' | 'waiting' | 'visible' | 'fading' | 'fallback'

export type BackgroundLifecycleSnapshot = {
  phase: BackgroundLifecyclePhase
  generation: number
  key?: string
  pendingGeneration?: number
  pendingKey?: string
  deadline?: number
  fadeProgress: number
  retainingPrevious: boolean
  fallback: boolean
}

export type BackgroundLifecycleOptions = {
  firstFrameTimeout?: number
  fadeDuration?: number
}

type Layer = {
  key: string
  generation: number
  started: number
  deadline: number
  fallback?: boolean
}

type Outgoing = Layer & { fadeStarted: number }

export type BackgroundBegin = {
  generation: number
  changed: boolean
  reused: boolean
  retainingPrevious: boolean
  deadline?: number
}

// 管理背景资源的世代和可见过渡。它只描述时序，不持有画布、WebGL 或 worker。
export function createBackgroundLifecycle(options: BackgroundLifecycleOptions = {}) {
  const firstFrameTimeout = Math.max(1, options.firstFrameTimeout ?? 1000)
  let fadeDuration = Math.max(0, options.fadeDuration ?? 200)
  let serial = 0
  let current: Layer | undefined
  let pending: Layer | undefined
  let outgoing: Outgoing | undefined

  function snapshot(now = 0): BackgroundLifecycleSnapshot {
    let fadeProgress = 1
    if (outgoing) {
      fadeProgress = fadeDuration === 0 ? 1 : Math.min(1, Math.max(0, (now - outgoing.fadeStarted) / fadeDuration))
      if (fadeProgress >= 1) outgoing = undefined
    }
    const phase = pending
      ? 'waiting'
      : outgoing
        ? 'fading'
        : current?.fallback
          ? 'fallback'
          : current
            ? 'visible'
            : 'empty'
    return {
      phase,
      generation: current?.generation ?? pending?.generation ?? 0,
      key: current?.key ?? pending?.key,
      pendingGeneration: pending?.generation,
      pendingKey: pending?.key,
      deadline: pending?.deadline,
      fadeProgress,
      retainingPrevious: !!outgoing || (!!current && !!pending),
      fallback: !!current?.fallback
    }
  }

  function begin(key: string, now: number): BackgroundBegin {
    if (pending?.key === key) {
      return {
        generation: pending.generation,
        changed: true,
        reused: false,
        retainingPrevious: !!current,
        deadline: pending.deadline
      }
    }
    if (!pending && current?.key === key && !current.fallback) {
      return { generation: current.generation, changed: false, reused: true, retainingPrevious: false }
    }
    const layer: Layer = {
      key,
      generation: ++serial,
      started: now,
      deadline: now + firstFrameTimeout
    }
    pending = layer
    return {
      generation: layer.generation,
      changed: true,
      reused: false,
      retainingPrevious: !!current,
      deadline: layer.deadline
    }
  }

  function isPending(generation: number) {
    return pending?.generation === generation
  }

  function isCurrent(generation: number) {
    return current?.generation === generation
  }

  // 隐藏或休眠期间没有绘制机会。重新可见才给仍在等待的那一代计时。
  function resume(generation: number, now: number) {
    if (pending?.generation !== generation) return
    pending.deadline = now + firstFrameTimeout
    return pending.deadline
  }

  function markFirstFrame(generation: number, now: number) {
    if (!pending || pending.generation !== generation) return false
    if (current) outgoing = { ...current, fadeStarted: now }
    current = pending
    pending = undefined
    return true
  }

  function markFallback(generation: number, now: number) {
    if (!pending || pending.generation !== generation) return false
    if (current) {
      pending = undefined
      return false
    }
    current = { ...pending, fallback: true, started: now }
    pending = undefined
    return true
  }

  function expire(now: number) {
    if (!pending || now < pending.deadline) return false
    return markFallback(pending.generation, now)
  }

  function cancel(generation: number) {
    if (pending?.generation !== generation) return false
    pending = undefined
    return true
  }

  function dispose(generation?: number) {
    if (generation === undefined || pending?.generation === generation) pending = undefined
    if (generation === undefined || current?.generation === generation) current = undefined
    if (generation === undefined || outgoing?.generation === generation) outgoing = undefined
  }

  function setFadeDuration(value: number) {
    fadeDuration = Math.max(0, Number.isFinite(value) ? value : fadeDuration)
  }

  return {
    begin,
    isPending,
    isCurrent,
    resume,
    markFirstFrame,
    markFallback,
    expire,
    cancel,
    dispose,
    setFadeDuration,
    snapshot
  }
}

export type BackgroundLifecycle = ReturnType<typeof createBackgroundLifecycle>
