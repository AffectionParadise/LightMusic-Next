import { canPredict, predictionLimit } from './playbackClock'

type Sample = Parameters<typeof canPredict>[1] & { mediaTime?: number; previewDuration?: number }
type Tick = (session: number, time: number, heard: number, synced: boolean) => void

// 每条舞台连接独占一个时钟。预览用单调时间走时，实播只在设备连续前进时短暂外推。
export function stageClock(draw: Tick) {
  let session: number | undefined
  let sample: Sample | undefined
  let frame: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let anchor = 0
  let position = 0
  let still = false
  let software = false
  let advancing = false
  let closed = false
  let generation = 0

  function cancel() {
    generation++
    if (frame !== undefined) cancelAnimationFrame(frame)
    clearTimeout(timer)
    frame = timer = undefined
  }

  function previewTime(clock: Sample) {
    if (!clock.previewDuration) return clock.time
    return (position + (clock.paused ? 0 : (performance.now() - anchor) / 1000)) % clock.previewDuration
  }

  function tick(version: number) {
    if (closed || version !== generation || !sample) return
    const clock = sample
    // 软件绘制阻塞时，设备也可能停在最后一个位置。最多补两个 40 毫秒采样，
    // 倍速播放时也不能让副轨在媒体时间轴上多走超过 80 毫秒。
    const horizon = software ? 0.08 / Math.max(1, clock.speed) : predictionLimit
    const elapsed = clock.previewDuration || still || !advancing
      ? 0
      : Math.max(0, Math.min(horizon, (Date.now() - clock.sent) / 1000))
    const time = clock.previewDuration ? previewTime(clock) : clock.time + elapsed * clock.speed
    const heard = (clock.mediaTime ?? clock.time) + elapsed * clock.speed
    const synced = session === clock.session && advancing && !still && !clock.previewDuration && elapsed < horizon
    draw(clock.session, time, heard, synced)
    // 绘制会同步通知监听器，期间可能关闭或切换会话。
    if (closed || version !== generation) return
    if (!still && elapsed < horizon && advancing) frame = requestAnimationFrame(() => tick(version))
    if (clock.previewDuration && still && !clock.paused) timer = setTimeout(() => tick(version), 125)
  }

  function refresh() {
    cancel()
    tick(generation)
  }

  function accepts(next: Sample) {
    return !closed && (session === undefined || next.session === session)
  }

  function samePreview(previous: Sample | undefined, next: Sample): previous is Sample {
    return !!next.previewDuration && previous?.previewDuration === next.previewDuration &&
      previous.session === next.session && previous.time === next.time
  }

  return {
    accepts,
    // 频谱先核验，随后才提交时钟。停绘期间只读本包对应的位置，不能让拒收的包移动预览锚点。
    signalTime(next: Sample) {
      if (!accepts(next) || still || next.paused || next.buffering) return
      return samePreview(sample, next) ? previewTime(sample) : next.time
    },
    configure(next: number | undefined, staticMode: boolean, softwarePlayback = false, initialTime?: number) {
      if (closed) return
      software = softwarePlayback
      still = staticMode
      if (session !== next) {
        cancel()
        if (sample?.session !== next) sample = undefined
        advancing = false
        session = next
        // 同一画布换歌时，上一首的最后位置仍在动画值里。先交接位置，首包到达前不外推、
        // 不产生节拍，也不覆盖已收到的新会话采样或同曲预览的独立锚点。
        if (!sample && next !== undefined && initialTime !== undefined && Number.isFinite(initialTime))
          draw(next, initialTime, initialTime, false)
      }
      refresh()
    },
    receive(next: Sample) {
      if (!accepts(next)) return
      if (next.previewDuration) {
        const previous = sample
        const same = samePreview(previous, next)
        if (same && previous.paused === next.paused) return
        position = same ? previewTime(previous) : next.time
        anchor = performance.now()
        advancing = !next.paused
      } else advancing = canPredict(sample, next)
      sample = next
      refresh()
    },
    close() {
      closed = true
      cancel()
      sample = undefined
    }
  }
}
