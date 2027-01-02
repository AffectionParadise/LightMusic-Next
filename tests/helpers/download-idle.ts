import { expect } from 'vitest'
import type { Downloads } from '../../src/main/downloads/downloads'

// 观察任务清理后交还槽位的刷新。订阅时立即检查，兼容同步完成和中途切换计时器。
export function downloadIdle() {
  let check: (() => void) | undefined
  function refresh() {
    check?.()
  }
  async function wait(
    queue: Pick<Downloads, 'running' | 'shutdown'>,
    phase: () => string,
    began = performance.now(),
    limitMs = 1000
  ) {
    if (check) throw Error('同一下载队列已有等待任务')
    let timer: ReturnType<typeof setTimeout> | undefined
    let cleanup: Promise<void> | void = undefined
    try {
      const elapsed = await new Promise<number>((resolve, reject) => {
        timer = setTimeout(() => {
          // 保留触发超时的阶段，随后取消本用例拥有的请求，防止迟到取词读取下一项的网络替身。
          const error = Error('下载等待超时 ' + phase())
          reject(error)
          cleanup = queue.shutdown()
        }, Math.ceil(limitMs - (performance.now() - began)))
        check = () => {
          // 以槽位实际交还的通知计时。后续微任务的调度延迟不属于下载，迟到的通知仍按原时限判失败。
          if (queue.running.size) return
          const elapsed = performance.now() - began
          clearTimeout(timer)
          resolve(elapsed)
        }
        check()
      })
      expect(queue.running.size).toBe(0)
      expect(elapsed, phase()).toBeLessThanOrEqual(limitMs)
    } finally {
      clearTimeout(timer)
      check = undefined
      // 超时已判失败，单独等待取消后的文件清理，避免与下一项的目录回收、替身替换竞争。
      await cleanup
    }
  }
  return { refresh, wait }
}
