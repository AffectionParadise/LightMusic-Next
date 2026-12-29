import { expect } from 'vitest'
import type { Downloads } from '../../src/main/downloads/downloads'

// 观察任务清理后交还槽位的刷新。订阅时立即检查，兼容同步完成和中途切换计时器。
export function downloadIdle() {
  let check: (() => void) | undefined
  function refresh() {
    check?.()
  }
  async function wait(queue: Pick<Downloads, 'running'>, phase: () => string, began = performance.now()) {
    if (check) throw Error('同一下载队列已有等待任务')
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await new Promise<void>((resolve, reject) => {
        timer = setTimeout(() => reject(Error('下载等待超时 ' + phase())), 1000)
        check = () => {
          if (!queue.running.size) resolve()
        }
        check()
      })
      expect(queue.running.size).toBe(0)
      expect(performance.now() - began, phase()).toBeLessThanOrEqual(1000)
    } finally {
      clearTimeout(timer)
      check = undefined
    }
  }
  return { refresh, wait }
}
