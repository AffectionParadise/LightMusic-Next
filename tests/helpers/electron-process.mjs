import { createRequire } from 'node:module'

// 只在 Windows 测试实例报告清单时加载。权限限于等待和读取进程创建时间。
function windowsApi() {
  const kernel = createRequire(import.meta.url)('koffi').load('kernel32.dll')
  const open = kernel.func('intptr_t __stdcall OpenProcess(uint32,int,uint32)')
  const times = kernel.func('int __stdcall GetProcessTimes(intptr_t,void*,void*,void*,void*)')
  const wait = kernel.func('uint32 __stdcall WaitForSingleObject(intptr_t,uint32)')
  const close = kernel.func('int __stdcall CloseHandle(intptr_t)')
  return {
    open: pid => open(0x101000, 0, pid),
    created(handle) {
      const created = Buffer.alloc(8), rest = Buffer.alloc(24)
      if (!times(handle, created, rest, rest.subarray(8), rest.subarray(16))) return
      // FILETIME 从 1601 年起以 100 纳秒计。先减去纪元差，再与 Electron 的毫秒数比较。
      return Number(created.readBigUInt64LE() - 116444736000000000n) / 10000
    },
    poll: handle => wait(handle, 0),
    close
  }
}

// 进程可能已经拒绝按编号打开，但原来的句柄尚未就绪。观察器和资料回收共用同一份退出证据。
export function processWaits(api) {
  const handles = new Map(), completed = new Map()
  let disposed = false
  return {
    capture(processes) {
      if (disposed || !processes.length || (!api && process.platform !== 'win32')) return
      try {
        api ??= windowsApi()
        for (const { pid, creationTime } of processes) {
          if (!Number.isSafeInteger(pid) || pid < 1 || pid === process.pid || handles.has(pid) || completed.has(pid)) continue
          if (!Number.isFinite(creationTime) || creationTime <= 0) continue
          const handle = api.open(pid)
          if (!handle) continue
          try {
            // Electron 可能丢弃不足一毫秒的部分。编号已复用或身份查不到时不能跟踪新进程。
            const created = api.created(handle)
            if (!Number.isFinite(created)) continue
            if (Math.abs(created - creationTime) < 1) handles.set(pid, handle)
            else completed.set(pid, 'replaced')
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
      const result = api.poll(handle)
      if (result === 258) return 'active'
      if (result !== 0) return 'unknown'
      completed.set(pid, 'gone')
      handles.delete(pid)
      api.close(handle)
      return 'gone'
    },
    dispose() {
      disposed = true
      for (const handle of handles.values()) api.close(handle)
      handles.clear()
    }
  }
}
