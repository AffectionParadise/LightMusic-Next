import { stemWindow, windowSamples, type StemSummary } from '../../core/foliaAnalysis'

// 原始 PCM 留在主进程。即使某路明显变慢，任一侧最多领先上次结果两个四路分组。
const ahead = 8 * windowSamples

export class StemFeed {
  private next = 0
  constructor(private readonly pcm: Int16Array) {}

  take(start: unknown, completed: number) {
    if (start !== this.next || this.next >= this.pcm.length / 2 ||
        this.next - completed * windowSamples >= ahead) return
    const part = stemWindow(this.pcm, this.next)
    this.next += windowSamples
    return part
  }
}

type Done = { lane: number; start: number; summary: StemSummary }

// 空闲通道先接收下一窗口，按采样顺序发布结果，忽略原生调用的完成次序。
export async function scanWindows(count: number, lanes: number,
  infer: (lane: number, start: number) => Promise<StemSummary>,
  publish: (start: number, summary: StemSummary) => void) {
  if (!Number.isInteger(lanes) || lanes < 1 || lanes > 4) throw Error('Invalid parallelism')
  const pending = new Map<number, Promise<Done>>()
  const results = new Map<number, StemSummary>()
  let requested = 0, cursor = 0
  try {
    while (cursor < count) {
      for (let lane = 0; lane < lanes && requested < count && requested - cursor < ahead; lane++) {
        if (pending.has(lane)) continue
        const start = requested
        requested += windowSamples
        pending.set(lane, infer(lane, start).then(summary => ({ lane, start, summary })))
      }
      const result = await Promise.race(pending.values())
      pending.delete(result.lane)
      results.set(result.start, result.summary)
      while (results.has(cursor)) {
        publish(cursor, results.get(cursor)!)
        results.delete(cursor)
        cursor += windowSamples
      }
    }
  } finally {
    // 其他原生调用尚未结束时禁止释放 Koffi 句柄。
    await Promise.allSettled(pending.values())
  }
}
