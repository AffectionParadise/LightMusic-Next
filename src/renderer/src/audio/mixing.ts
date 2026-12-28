import type { sound } from '../../../shared/effects'

// Electron 的错误属性与具名事件可能分别收到通知，均监听且仅处理一次，避免迟到通知移除替代节点。
export function onProcessorFailure(node: AudioWorkletNode, recover: () => void) {
  function fail() {
    node.removeEventListener('processorerror', fail)
    node.removeEventListener('error', fail)
    recover()
  }
  node.addEventListener('processorerror', fail)
  node.addEventListener('error', fail)
}

const targets = new WeakMap<AudioParam, number>()

// 重复状态通知不重启渐变。滑块中途反向时以实际插值为起点。
export function glide(ctx: AudioContext, param: AudioParam, value: number, seconds = 0.018) {
  const previous = targets.get(param)
  if (previous === value) return
  targets.set(param, value)
  if (previous === undefined) {
    param.value = value
    return
  }
  const now = ctx.currentTime
  const current = param.value
  param.cancelAndHoldAtTime(now)
  // 已结束的渐变仍留有时间点。下一段锚定当前时刻，避免从旧终点开始插值。
  param.setValueAtTime(current, now)
  param.linearRampToValueAtTime(value, now + seconds)
}

export function stereoInput(ctx: AudioContext, input: AudioNode, pan: StereoPannerNode) {
  const stereo = ctx.createGain()
  const mono = ctx.createGain()
  mono.channelCount = 1
  mono.channelCountMode = 'explicit'
  mono.gain.value = 0
  pan.channelCount = 2
  pan.channelCountMode = 'explicit'
  input.connect(stereo).connect(pan)
  input.connect(mono).connect(pan)
  return (fx: typeof sound) => {
    glide(ctx, stereo.gain, fx.mono ? 0 : 1)
    glide(ctx, mono.gain, fx.mono ? 1 : 0)
    glide(ctx, pan.pan, fx.pan)
  }
}

// 反馈环内延迟固定，房间大小或延迟变化时交叉淡化湿声，避免缓冲音频变调。
export function spatialBus(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  function create(seconds: number) {
    const send = ctx.createGain()
    const delay = ctx.createDelay()
    const feedback = ctx.createGain()
    const wet = ctx.createGain()
    delay.delayTime.value = seconds
    glide(ctx, wet.gain, 0)
    // 返回渐变可能早于首个延迟采样结束，送入延迟线的信号也须淡入。
    glide(ctx, send.gain, 0)
    glide(ctx, send.gain, 1)
    input.connect(send).connect(delay)
    delay.connect(feedback).connect(delay)
    delay.connect(wet).connect(output)
    return {
      seconds,
      adjust(level: number, loop: number) {
        glide(ctx, feedback.gain, Math.min(0.65, Math.max(0, loop / 100)))
        glide(ctx, wet.gain, level)
      },
      close() {
        input.disconnect(send)
        send.disconnect()
        delay.disconnect()
        feedback.disconnect()
        wet.disconnect()
      }
    }
  }
  type Line = ReturnType<typeof create>
  const lines = new Map<number, Line>()
  const retiring = new Map<Line, number>()
  function set(index: number, seconds: number, level: number, loop: number) {
    let line = lines.get(index)
    if (line && (!level || line.seconds !== seconds)) {
      const old = line
      old.adjust(0, 0)
      retiring.set(
        old,
        window.setTimeout(() => {
          old.close()
          retiring.delete(old)
        }, 55)
      )
      lines.delete(index)
      line = undefined
    }
    if (!level) return
    if (!line) {
      line = create(seconds)
      lines.set(index, line)
    }
    line.adjust(level, loop)
  }
  function close() {
    for (const [line, timer] of retiring) {
      clearTimeout(timer)
      line.close()
    }
    retiring.clear()
    for (const line of lines.values()) line.close()
    lines.clear()
  }
  const reflections = [0.023, 0.031, 0.037, 0.043]
  let last: typeof sound | undefined
  function configure(fx: typeof sound, reset: boolean) {
    last = fx
    if (reset) close()
    set(0, fx.echoDelay / 1000, fx.echo, fx.echoFeedback)
    reflections.forEach((time, i) => set(i + 1, (time * fx.room) / 45, fx.reverb / 300, fx.reverbFeedback))
  }
  return { configure, close, flush: () => last && configure(last, true) }
}
