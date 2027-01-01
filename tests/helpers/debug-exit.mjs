import { pvProcessTimeline } from './pv-shutdown.mjs'

// 关闭请求、启动壳退出和最后一个进程句柄就绪是三件事。只观察本次会话报告的进程。
// 较旧的会话在关闭时没有基于系统退出时间的诊断值，仍能记录实际的进程释放区间。
export function debugExit(label, elapsed) {
  let sample, timer
  const native = []
  function finish() {
    if (!sample) return
    clearInterval(timer)
    sample(true)
    sample = undefined
    console.log(label + '原生退出区间 ms', JSON.stringify(native))
  }
  return {
    traceProcesses: true,
    beforeClose(processes, read, signalDelay) {
      if (!processes.length) return
      const start = performance.now()
      sample = pvProcessTimeline({
        elapsed: elapsed ?? (() => performance.now() - start),
        lifecycle: (event, bounds) => native.push({ event, ...bounds })
      }, processes, read, signalDelay)
      sample()
      timer = setInterval(() => {
        if (!sample()) clearInterval(timer)
      }, 100)
      timer.unref()
    },
    afterClose: finish,
    [Symbol.dispose]: finish
  }
}
