// The desktop readback can take longer than one mouse step. Keep it off
// the path that drives the physical pointer and checks foreground ownership.
import assert from 'node:assert/strict'
import { availableParallelism, cpus } from 'node:os'
import { once } from 'node:events'
import { Worker, workerData, parentPort, isMainThread } from 'node:worker_threads'
import koffi from 'koffi'
import { desktopProbe } from './main-corner-scan.mjs'

const url = new URL(import.meta.url)

function counters() {
  let idle = 0,
    total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += Object.values(times).reduce((a, b) => a + b, 0)
  }
  return { idle, total }
}

function pressure(state) {
  // Limit background work to three logical processors, with a duty cycle
  // and a hard deadline even if an assertion interrupts the run.
  parentPort.postMessage('ready')
  const end = performance.now() + 120000
  while (!Atomics.load(state, 1) && performance.now() < end) {
    const tick = performance.now()
    while (performance.now() - tick < 36) Math.sqrt(performance.now())
    Atomics.wait(state, 1, 0, 4)
  }
}

function observe(state, hwnd) {
  const user = koffi.load('user32.dll')
  const ctx = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
  const previous = ctx(-4n)
  const dc = desktopProbe()
  const getRect = user.func('int __stdcall GetClientRect(uintptr_t,void*)')
  const toScreen = user.func('int __stdcall ClientToScreen(uintptr_t,void*)')
  const active = user.func('uintptr_t __stdcall GetForegroundWindow()')
  const data = Buffer.alloc(16)
  const rect = () => {
    assert(getRect(hwnd, data) && toScreen(hwnd, data))
    return [0, 4, 8, 12].map((offset) => data.readInt32LE(offset))
  }
  const stats = {
    frames: 0,
    changed: 0,
    anchored: 0,
    resizes: 0,
    blackSpanMs: 0,
    black: 0,
    white: 0,
    seams: 0,
    exposed: 0,
    run: 0,
    maxBlackPixels: [0, 0, 0, 0],
    events: []
  }
  let run = 0,
    firstBlack = 0,
    lastWidth = 0,
    phase = 0
  const end = performance.now() + 120000
  try {
    parentPort.postMessage('ready')
    while (!Atomics.load(state, 1) && performance.now() < end) {
      if (!Atomics.load(state, 0)) {
        Atomics.wait(state, 0, 0, 100)
        continue
      }
      dc.flush()
      const current = Atomics.load(state, 0)
      if (!current || Number(active()) !== hwnd) continue
      if (phase !== current) {
        run = 0
        phase = current
      }
      const box = rect()
      const bands = dc.sample(box, false)
      const after = rect()
      if (after.some((v, i) => v !== box[i])) {
        stats.changed++
        // Top and left move during the read. The opposite edges are still
        // measurable when the bottom-right corner stayed fixed.
        if (
          box[0] + box[2] !== after[0] + after[2] ||
          box[1] + box[3] !== after[1] + after[3] ||
          Math.abs(box[2] - after[2]) > 32 ||
          Math.abs(box[3] - after[3]) > 32
        )
          continue
        bands[0] = bands[2] = [0, 0, 0, 0, 0]
        stats.anchored++
      }
      if (lastWidth && lastWidth !== box[2]) stats.resizes++
      stats.frames++
      const black = bands.some(([, dark]) => dark > 95)
      if (black) {
        stats.black++
        stats.run = Math.max(stats.run, ++run)
        const at = performance.now()
        if (run === 1) firstBlack = at
        stats.blackSpanMs = Math.max(stats.blackSpanMs, Math.round(at - firstBlack))
        const widths = bands.map((b) => b[3])
        stats.maxBlackPixels = widths.map((v, i) => Math.max(v, stats.maxBlackPixels[i]))
      } else run = 0
      const white = bands.some(([bright]) => bright > 95)
      const exposed = bands.some(([, , , , board]) => board > 95)
      const seam = bands.some(([, , delta]) => delta > 95)
      if (white) stats.white++
      if (exposed) stats.exposed++
      if (seam) stats.seams++
      if ((black || white || exposed || seam) && stats.events.length < 8) {
        stats.events.push({
          phase,
          widths: [lastWidth, box[2], after[2]],
          height: box[3],
          bands,
          at: Math.round(performance.now())
        })
      }
      lastWidth = box[2]
    }
    assert(performance.now() < end, 'Desktop stress timed out')
    parentPort.postMessage(stats)
  } finally {
    dc.close()
    ctx(previous)
  }
}

if (!isMainThread) {
  const { state, hwnd } = workerData
  if (hwnd) observe(state, hwnd)
  else pressure(state)
}

// Identify only the click-through Static tools in the isolated Electron
// process. The diagnostic itself never moves or closes an HWND.
export function backingCount(hwnd) {
  const user = koffi.load('user32.dll')
  const find = user.func('uintptr_t __stdcall FindWindowExW(uintptr_t,uintptr_t,str16,void*)')
  const styles = user.func('uint32 __stdcall GetWindowLongW(uintptr_t,int)')
  const thread = user.func('uint32 __stdcall GetWindowThreadProcessId(uintptr_t,void*)')
  const pid = Buffer.alloc(4)
  assert(thread(hwnd, pid))
  const own = pid.readUInt32LE()
  const seen = new Set()
  let next = 0,
    count = 0
  while ((next = find(0, next, 'Static', null)) && !seen.has(next)) {
    seen.add(next)
    if (!thread(next, pid) || pid.readUInt32LE() !== own) continue
    if ((styles(next, -20) & 0x080800a0) === 0x080800a0) count++
  }
  return count
}

export async function startLoad() {
  const state = new Int32Array(new SharedArrayBuffer(8))
  const count = Math.min(3, Math.max(1, availableParallelism() - 1))
  const workers = []
  const stop = async () => {
    Atomics.store(state, 1, 1)
    Atomics.notify(state, 1)
    await Promise.all(workers.map((w) => w.terminate()))
  }
  try {
    for (let i = 0; i < count; i++) workers.push(new Worker(url, { workerData: { state } }))
    await Promise.all(workers.map((w) => once(w, 'message')))
    const baseline = counters()
    return {
      stats() {
        const now = counters()
        return {
          workers: count,
          cpu: Math.round(100 * (1 - (now.idle - baseline.idle) / Math.max(1, now.total - baseline.total)))
        }
      },
      [Symbol.asyncDispose]: stop
    }
  } catch (e) {
    await stop()
    throw e
  }
}

export async function stressResize(hwnd, rounds, exercise) {
  const state = new Int32Array(new SharedArrayBuffer(8))
  const monitor = new Worker(url, { workerData: { state, hwnd } })
  try {
    await once(monitor, 'message')
    const report = once(monitor, 'message')
    // Always release the pointer before propagating a sampler error.
    report.catch(() => {})
    for (let i = 0; i < rounds; i++) {
      Atomics.store(state, 0, i + 1)
      Atomics.notify(state, 0)
      await exercise(i)
      Atomics.store(state, 0, 0)
    }
    Atomics.store(state, 1, 1)
    Atomics.notify(state, 0)
    const [result] = await report
    return { ...result, rounds }
  } finally {
    Atomics.store(state, 1, 1)
    Atomics.notify(state, 0)
    await monitor.terminate()
  }
}
