// Keep contention confined to this test process and its children. Run the
// launcher on a dedicated CPU subset for repeatable pressure across machines.
import { Worker } from 'node:worker_threads'
import { once } from 'node:events'

export async function queuePressure(count) {
  const workers = []
  const stop = async () => Promise.all(workers.map((worker) => worker.terminate()))
  try {
    for (let i = 0; i < count; i++) {
      workers.push(
        new Worker(
          `const { parentPort } = require('node:worker_threads')
           const sleep = new Int32Array(new SharedArrayBuffer(4))
           const end = performance.now() + 180000
           parentPort.postMessage('ready')
           let x = 0.2
           while (performance.now() < end) {
             const until = performance.now() + 16
             do {
               for (let i = 0; i < 1024; i++) x = Math.sin(x + 0.1)
             } while (performance.now() < until)
             Atomics.wait(sleep, 0, 0, 4)
           }
           parentPort.postMessage(x)`,
          { eval: true }
        )
      )
    }
    await Promise.all(workers.map((worker) => once(worker, 'message')))
    const start = performance.now()
    const before = process.cpuUsage()
    return async () => {
      const elapsed = performance.now() - start
      const usage = process.cpuUsage(before)
      await stop()
      if (count) {
        const cores = (usage.user + usage.system) / 1000 / elapsed
        console.log('load', count, 'workers, test process CPU cores', cores.toFixed(2))
        if (elapsed >= 180000) throw Error('Pressure expired')
      }
    }
  } catch (error) {
    await stop()
    throw error
  }
}
