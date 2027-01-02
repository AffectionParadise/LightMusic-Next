// Windows 报告的是启动壳、应用和多个子进程。仅探测当前测试实例提供的进程，
// 时间区间表示两次观察之间的变化，不把管道到达时刻当成操作系统退出时刻。
export function pvProcessTimeline(wire, processes, probe, diagnostics) {
  const roles = new Set(['Browser', 'GPU', 'Tab', 'Utility', 'Network', 'Audio', 'VideoCapture', 'Zygote'])
  const pending = new Map()
  for (const { pid, type } of processes) {
    if (!Number.isSafeInteger(pid) || pid < 1 || pid === process.pid || pending.has(pid)) continue
    pending.set(pid, { role: roles.has(type) ? type : 'Other' })
  }
  wire.lifecycle('process-count ' + pending.size)
  return function sample(final = false) {
    for (const [pid, row] of pending) {
      const before = Math.floor(wire.elapsed())
      const result = probe(pid)
      if (result === 'active' && !final) {
        row.last = before
        continue
      }
      pending.delete(pid)
      // 清单到达前进程可能已经退出。未亲眼观察到存活时不能推算离开的下界。
      const earliest = result === 'gone' ? row.last : undefined
      const interval = { earliest, latest: Math.ceil(wire.elapsed()) }
      if (result === 'gone') {
        const details = diagnostics?.(pid)
        if (details?.exitToSignalMs) interval.exitToSignalMs = details.exitToSignalMs
        if (details?.exitCode !== undefined) interval.exitCode = details.exitCode
        if (details?.cpuMs !== undefined) interval.cpuMs = details.cpuMs
      }
      wire.lifecycle('process-' + result + ' ' + row.role, interval)
    }
    return pending.size
  }
}

// 在共享会话释放之前安装，之后才核验。最后一个界面断言和真正调用退出之间仍属于被测时段。
export function pvShutdown(wire, trace) {
  let requested = false, complete = false, premature = false
  let timer, sample
  function finishSampling() {
    clearInterval(timer)
    sample?.(true)
    sample = undefined
  }
  return {
    traceProcesses: trace,
    get requested() { return requested },
    get premature() { return premature },
    pageClosed() {
      if (!requested) premature = true
    },
    release() {
      complete = true
      wire.mark('release-handles')
    },
    beforeClose(processes, read, diagnostics) {
      requested = true
      wire.mark('cleanup')
      if (!trace || !processes.length) return
      sample = pvProcessTimeline(wire, processes, read, diagnostics)
      sample()
      timer = setInterval(() => {
        if (!sample()) clearInterval(timer)
      }, 100)
      timer.unref()
    },
    afterClose: finishSampling,
    [Symbol.dispose]() {
      finishSampling()
      wire.summarizeExit()
      // 失败路径由原调用者保留首错，收尾只检查此前本会成功的测试。
      if (!complete) return
      wire.verify()
      if (!requested || premature) throw Error('发起退出请求前控制端页面或应用已关闭')
    }
  }
}
