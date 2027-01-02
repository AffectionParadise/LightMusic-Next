import { createRequire } from 'node:module'

// 只在 Windows 测试实例报告清单时加载。权限限于等待和查询进程状态。
function windowsApi() {
  const kernel = createRequire(import.meta.url)('koffi').load('kernel32.dll')
  const open = kernel.func('intptr_t __stdcall OpenProcess(uint32,int,uint32)')
  const times = kernel.func('int __stdcall GetProcessTimes(intptr_t,void*,void*,void*,void*)')
  const wait = kernel.func('uint32 __stdcall WaitForSingleObject(intptr_t,uint32)')
  const status = kernel.func('int __stdcall GetExitCodeProcess(intptr_t,void*)')
  const close = kernel.func('int __stdcall CloseHandle(intptr_t)')
  function timing(handle, exited) {
    const data = Buffer.alloc(32)
    if (!times(handle, data, data.subarray(8), data.subarray(16), data.subarray(24))) return
    // FILETIME 从 1601 年起以 100 纳秒计。先减去纪元差，再与 Electron 的毫秒数比较。
    const stamp = offset => Number(data.readBigUInt64LE(offset) - 116444736000000000n) / 10000
    return {
      created: stamp(0), exit: exited ? stamp(8) : undefined,
      cpu: Number(data.readBigUInt64LE(16) + data.readBigUInt64LE(24)) / 10000
    }
  }
  return {
    open: pid => open(0x101000, 0, pid),
    timing,
    exitCode(handle) {
      const code = Buffer.alloc(4)
      if (status(handle, code)) return code.readUInt32LE()
    },
    poll: handle => wait(handle, 0),
    close
  }
}

// 只在句柄已经就绪后读退出时间。前后两次探测给出等待区间，不能把采样间隔全算作系统延迟。
function signalDelay(start, last, end, exit) {
  if (!last || !end || !Number.isFinite(exit) || exit < start.wall || exit > end.wall + 1) return
  // FILETIME 是系统时间，单调时钟用于识别观察期间的校时或跳变。
  for (const point of [last, end]) {
    if (Math.abs((point.wall - start.wall) - (point.tick - start.tick)) > 20) return
  }
  return [Math.max(0, Math.floor(last.wall - exit)), Math.max(0, Math.ceil(end.wall + 1 - exit))]
}

// 进程可能已经拒绝按编号打开，但原来的句柄尚未就绪。观察器和资料回收共用同一份退出证据。
export function processWaits(api, clock) {
  const handles = new Map(), completed = new Map()
  const diagnostics = new Map(), last = new Map(), initial = new Map()
  let started
  let disposed = false
  function sampleClock() {
    try {
      const point = clock?.()
      if (Number.isFinite(point?.wall) && Number.isFinite(point.tick)) return point
    } catch {
      // 时间来源失效时仍需捕获句柄、等待原实例结束。
    }
  }
  return {
    capture(processes) {
      if (disposed || !processes.length || (!api && process.platform !== 'win32')) return
      try {
        api ??= windowsApi()
        if (clock) started ??= sampleClock()
        for (const { pid, creationTime, spawned } of processes) {
          if (!Number.isSafeInteger(pid) || pid < 1 || pid === process.pid || handles.has(pid) || completed.has(pid)) continue
          // 托盘助手在应用退出时才启动，只接受本次动作到通知之间创建的实例。其他进程仍精确比对。
          const recent = creationTime === undefined && Array.isArray(spawned) && spawned.length === 2 &&
            spawned.every(Number.isSafeInteger) && spawned[0] > 0 && spawned[1] >= spawned[0]
          if (!recent && (!Number.isFinite(creationTime) || creationTime <= 0)) continue
          const handle = api.open(pid)
          if (!handle) continue
          try {
            // Electron 可能丢弃不足一毫秒的部分。编号已复用或身份查不到时不能跟踪新进程。
            const begin = api.timing(handle, false)
            if (!Number.isFinite(begin?.created)) continue
            if (recent ? begin.created >= spawned[0] && begin.created < spawned[1] + 1 : Math.abs(begin.created - creationTime) < 1) {
              handles.set(pid, handle)
              if (clock) initial.set(pid, begin.cpu)
            } else completed.set(pid, 'replaced')
          } finally {
            if (!handles.has(pid)) api.close(handle)
          }
        }
      } catch {
        console.warn('测试进程句柄采集不完整，缺失项保留原退出检查')
      }
    },
    read(pid) {
      if (completed.has(pid)) return completed.get(pid)
      const handle = handles.get(pid)
      if (!handle) return 'unknown'
      const before = started && sampleClock()
      const result = api.poll(handle)
      if (result === 258) {
        if (before) last.set(pid, before)
        return 'active'
      }
      if (result !== 0) return 'unknown'
      completed.set(pid, 'gone')
      handles.delete(pid)
      if (clock) {
        const end = started && sampleClock()
        const details = {}
        // 等待返回 0 只表示句柄已就绪。独立读取退出码，读取失败时保留未知。
        try {
          const code = api.exitCode?.(handle)
          if (Number.isInteger(code) && code >= 0 && code <= 0xffffffff) details.exitCode = code
        } catch {
          // 退出码不影响原句柄的释放和时间采样。
        }
        try {
          const final = api.timing(handle, true)
          // 复用两次取时间的结果。进程内各线程消耗的 CPU 时间合计不能当成经过时间。
          const cpu = final?.cpu - initial.get(pid)
          if (Number.isFinite(cpu) && cpu >= 0) details.cpuMs = Math.round(cpu)
          const range = end && signalDelay(started, last.get(pid), end, final?.exit)
          if (range) details.exitToSignalMs = range
        } catch {
          // 附加诊断失败不改变等待结果，仍需关闭本次持有的句柄。
        }
        diagnostics.set(pid, details)
      }
      api.close(handle)
      return 'gone'
    },
    diagnostics: pid => diagnostics.get(pid),
    dispose() {
      disposed = true
      for (const handle of handles.values()) api.close(handle)
      handles.clear()
    }
  }
}
