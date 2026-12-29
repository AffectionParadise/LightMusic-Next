import { cpus } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { Worker } from 'node:worker_threads'

export function usage() {
  let idle = 0, total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += Object.values(times).reduce((a, b) => a + b, 0)
  }
  return { idle, total }
}
export function percent(a, b) {
  return Math.round(100 * (1 - (b.idle - a.idle) / (b.total - a.total)))
}
export async function waitIdle() {
  let before = usage(), last = 100
  for (let n = 1; n <= 200; n++) {
    await delay(3000)
    const now = usage()
    const busy = percent(before, now)
    if (last <= 30 && busy <= 30) return console.log('IDLE', last, busy)
    if (n % 10 === 0) console.log('WAIT', n * 3, busy)
    last = busy
    before = now
  }
  throw Error('未等到连续两段 3 秒 CPU 不超过 30% 的空闲时段')
}

// 两套背景验收使用同一计算负载。即使自动化中断，线程也有独立截止时间。
export function startLoad(workers, timeout = 30000) {
  for (let i = 0; i < Math.min(15, Math.max(1, cpus().length - 2)); i++) {
    workers.push(new Worker(`
      const deadline = Date.now() + require('node:worker_threads').workerData
      let x = 1
      while (Date.now() < deadline)
        for (let i = 0; i < 100000; i++) x = Math.sin(x) + 1
    `, { eval: true, workerData: timeout }))
  }
  console.log('LOAD', workers.length)
}

export async function stopLoad(workers) {
  await Promise.all(workers.splice(0).map(worker => worker.terminate()))
}
