// 手动目标固定。自动模式实测吞吐接近节目码率时，预留若干完整分片作缓冲。
export function bufferGoal(manual: number, segment: number, ratio: number, buffered: number) {
  if (manual > 0) return manual
  if (!Number.isFinite(segment) || segment <= 0 || !Number.isFinite(ratio) || ratio <= 0) return 40
  const count = ratio < 1.2 || buffered < segment ? 10 : ratio < 1.7 ? 7 : 4
  return Math.min(90, Math.max(15, Math.ceil(segment * count)))
}

type Limits = {
  maxBufferLength: number
  maxMaxBufferLength: number
  backBufferLength: number
  frontBufferFlushThreshold: number
}

// 分片加载器将容量换算成秒后与目标时长取较大值。低码率音频会因此预读整首。
// 每个播放台独立追踪上限，保留加载器因内存不足自行下调的限制。
export function vodBufferLimits(config: Limits) {
  let ceiling = config.maxMaxBufferLength
  let applied = ceiling
  return (target: number, segment: number) => {
    if (config.maxMaxBufferLength < applied) ceiling = Math.min(ceiling, config.maxMaxBufferLength)
    // 留足两个分片的交接空间。显式设置的初始上限仍优先。
    applied = Math.min(ceiling, Math.max(target, 2 * segment))
    config.maxMaxBufferLength = applied
    config.maxBufferLength = Math.min(target, applied)
    config.backBufferLength = Math.max(45, 2 * segment)
    // 回拖后及时释放远处不连续的缓存。保留当前连续区间以免正在播放的片段被截断。
    config.frontBufferFlushThreshold = Math.max(45, applied)
  }
}
