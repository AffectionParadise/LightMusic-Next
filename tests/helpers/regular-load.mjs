import assert from 'node:assert/strict'
import { availableParallelism, cpus } from 'node:os'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

// Opt-in, fixed CPU pressure. No disk, GPU, network or audio activity.
// Workers also stop on their own if the test runner stops responding.
if (!isMainThread && workerData === 'regular-lyrics-load') {
  const until = performance.now() + 480000
  parentPort.postMessage('ready')
  let value = 1
  while (performance.now() < until) {
    for (let i = 0; i < 10000; i++) value = Math.imul(value, 1664525) + 1013904223
  }
  parentPort.postMessage(value)
}

function snapshot() {
  let idle = 0, total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    for (const ms of Object.values(times)) total += ms
  }
  return { idle, total }
}

function usage(before, now) {
  if (now.total <= before.total) return
  return 100 * (1 - (now.idle - before.idle) / (now.total - before.total))
}

// Check before creating the Electron profile or starting any load workers.
// Every candidate consists of two adjacent, non-overlapping 3-second samples.
export async function waitForIdle() {
  const history = [snapshot()]
  for (let seconds = 1; seconds <= 600; seconds++) {
    await delay(1000)
    history.push(snapshot())
    if (history.length < 7) continue
    const a = usage(history[0], history[3])
    const b = usage(history[3], history[6])
    history.shift()
    if (a == null || b == null) continue
    const ready = Math.round(a) <= 30 && Math.round(b) <= 30
    if (ready || seconds % 30 === 0)
      console.log('idle', JSON.stringify({ seconds, samples: [Math.round(a), Math.round(b)], ready }))
    if (ready) return
  }
  throw Error('No idle window within 10 minutes. Playback did not start.')
}

export async function withPlaybackLoad(run) {
  const count = Number(process.argv.find(arg => arg.startsWith('--cpu-load='))?.slice(11) ?? 0)
  const cores = availableParallelism()
  const limit = Math.min(16, Math.floor(cores * 0.65))
  assert.ok(Number.isInteger(count) && count >= 0 && count <= limit, 'Expected 0 to ' + limit + ' CPU workers')
  const workers = []
  let timer, expired = false
  try {
    const ready = []
    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL(import.meta.url), { workerData: 'regular-lyrics-load' })
      workers.push(worker)
      worker.on('exit', () => { expired = true })
      ready.push(once(worker, 'message'))
    }
    await Promise.all(ready)
    const loads = []
    const cpu = process.cpuUsage()
    const start = performance.now()
    let before = snapshot()
    const sample = () => {
      const now = snapshot()
      const busy = usage(before, now)
      if (busy != null) loads.push(busy)
      before = now
    }
    timer = setInterval(sample, 1000)
    await run()
    assert.ok(!expired, 'CPU pressure ended early')
    assert.ok(loads.length, 'Missing CPU samples')
    loads.sort((a, b) => a - b)
    const percentile = p => +loads[Math.ceil(p * loads.length) - 1].toFixed(1)
    // Includes this Node runner and its workers, never the separate Electron processes.
    const spent = process.cpuUsage(cpu)
    console.log('cpu', JSON.stringify({
      cores, workers: count, seconds: loads.length, p10: percentile(0.1), p50: percentile(0.5), p90: percentile(0.9),
      runnerCores: +((spent.user + spent.system) / (1000 * (performance.now() - start))).toFixed(2)
    }))
  } finally {
    clearInterval(timer)
    await Promise.all(workers.map(worker => worker.terminate()))
  }
}
