// 这里只转换时间基准，不改变播放进度、用户偏移或音频路由。
type OutputClock = Pick<AudioContext, 'sampleRate' | 'currentTime' | 'getOutputTimestamp' | 'state'>

export function outputTiming(ctx: OutputClock) {
  // 在实际信号链中，压缩器和末级限幅器各保留 6 毫秒前视。即使比率为一，延迟仍在。
  const compressors = 2 * Math.floor(ctx.sampleRate * 0.006) / ctx.sampleRate
  let estimate = 0
  let last = -1
  return (native: boolean, now: number) => {
    // 原生输出由静音上下文驱动。它的浏览器时间戳不代表 WASAPI 的设备时钟。
    if (native || ctx.state !== 'running' || !ctx.getOutputTimestamp) {
      estimate = 0
      last = -1
      return compressors
    }
    const current = ctx.currentTime
    if (current !== last) {
      const { contextTime = 0, performanceTime = 0 } = ctx.getOutputTimestamp()
      const age = (now - performanceTime) / 1000
      const lag = current - contextTime - age
      // 启动、唤醒和更换设备时可能收到空时间戳或旧设备的采样。只平滑延迟，不累加走时。
      if (contextTime > 0 && performanceTime > 0 && age >= -0.02 && age <= 0.25 && lag >= 0 && lag < 0.5) {
        estimate = estimate && current > last && current - last < 0.25
          ? estimate + (lag - estimate) * 0.12 : lag
      } else if (last < 0 || current - last >= 0.25 || age > 0.25) estimate = 0
      last = current
    }
    return compressors + estimate
  }
}

let active: { input?: AudioNode; graph: () => number; latency: () => number } | undefined

export function attachOutputTiming(ctx: AudioContext, graph: () => number, native: () => boolean, input?: AudioNode) {
  const delay = outputTiming(ctx)
  const current = { input, graph, latency: () => delay(native(), performance.now()) }
  active = current
  return () => {
    if (active === current) active = undefined
  }
}

export function playbackTiming() {
  return active
}
