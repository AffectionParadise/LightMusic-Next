import { createRequire } from 'node:module'

type Target = { pid: number; creationTime: number }
type Request = { owner: number; started: number; targets: Target[] }
const budget = 3500

// 只处理退出时长时间得不到调度的后台线程。两档进程类均止于 Windows 普通线程基准 8。
export function exitPriority(processClass: number, relative: number) {
  if (processClass === 0x20 && (relative === -4 || relative === -15)) return 0
  if (processClass === 0x8000 && (relative === -6 || relative === -15)) return -2
}

export function assistExit(request: Request, parent: number, api = windows) {
  const { owner, started, targets } = request
  const elapsed = Date.now() - started
  if (!Number.isSafeInteger(parent) || parent <= 1 || owner !== parent ||
      !Number.isSafeInteger(started) || elapsed < 0 || elapsed >= budget ||
      !Array.isArray(targets) || !targets.length || targets.length > 16) return
  const until = performance.now() + budget - elapsed
  const system = api()
  const active = new Map<number, number>()
  try {
    for (const { pid, creationTime } of targets) {
      if (!Number.isSafeInteger(pid) || pid <= 1 || pid > 0xffffffff || active.has(pid) || pid === process.pid ||
          !Number.isFinite(creationTime) || creationTime <= 0) continue
      const handle = system.open(pid)
      if (!handle) continue
      try {
        // 进程号可复用，后续始终持有这次核过创建时间的句柄。
        const identity = system.identity(handle)
        if (identity?.pid === pid && (pid === parent || identity.parent === parent) &&
            Math.abs(identity.created - creationTime) < 1)
          active.set(pid, handle)
      } finally {
        if (!active.has(pid)) system.close(handle)
      }
    }
    while (active.size && performance.now() < until) {
      for (const [pid, handle] of active) {
        if (!system.alive(handle)) {
          active.delete(pid)
          system.close(handle)
        } else system.visit(handle, pid)
      }
      // GPU 可能在断开命令缓冲区时才建立清理线程。全部就绪立即返回，不阻塞主进程。
      const remaining = Math.floor(until - performance.now())
      if (!active.size || remaining <= 0 || system.finished([...active.values()], Math.min(150, remaining))) break
    }
  } finally {
    for (const handle of active.values()) system.close(handle)
  }
}

function windows() {
  const kernel = (createRequire(import.meta.url)('koffi') as typeof import('koffi')).load('kernel32.dll')
  const open = kernel.func('intptr_t __stdcall OpenProcess(uint32,int,uint32)')
  const close = kernel.func('int __stdcall CloseHandle(intptr_t)')
  const processClass = kernel.func('uint32 __stdcall GetPriorityClass(intptr_t)')
  const wait = kernel.func('uint32 __stdcall WaitForSingleObject(intptr_t,uint32)')
  const waitAll = kernel.func('uint32 __stdcall WaitForMultipleObjects(uint32,intptr_t*,int,uint32)')
  const capture = kernel.func('uint32 __stdcall PssCaptureSnapshot(intptr_t,uint32,uint32,void*)')
  const query = kernel.func('uint32 __stdcall PssQuerySnapshot(intptr_t,uint32,void*,uint32)')
  const release = kernel.func('uint32 __stdcall PssFreeSnapshot(intptr_t,intptr_t)')
  const marker = kernel.func('uint32 __stdcall PssWalkMarkerCreate(void*,void*)')
  const remove = kernel.func('uint32 __stdcall PssWalkMarkerFree(intptr_t)')
  const walk = kernel.func('uint32 __stdcall PssWalkSnapshot(intptr_t,uint32,intptr_t,void*,uint32)')
  const thread = kernel.func('intptr_t __stdcall OpenThread(uint32,int,uint32)')
  const owner = kernel.func('uint32 __stdcall GetProcessIdOfThread(intptr_t)')
  const priority = kernel.func('int __stdcall GetThreadPriority(intptr_t)')
  const set = kernel.func('int __stdcall SetThreadPriority(intptr_t,int)')
  const alive = (handle: number) => wait(handle, 0) === 258

  function visit(handle: number, pid: number) {
    // x64 的 PSS_THREAD_ENTRY。只枚举该子进程的线程，不捕获栈、上下文或内存。
    const slot = Buffer.alloc(8)
    if (capture(handle, 0x80, 0, slot)) return
    const snapshot = slot.readBigInt64LE()
    try {
      if (marker(null, slot)) return
      const cursor = slot.readBigInt64LE()
      try {
        const row = Buffer.alloc(120)
        while (!walk(snapshot, 3, cursor, row, row.length)) {
          if (row.readUInt32LE(16) !== pid || row.readInt32LE(36) >= 8) continue
          // 只申请有限查询与有限设置权。线程号也可能在遍历期间失效或复用。
          const current = thread(0xc00, 0, row.readUInt32LE(20))
          if (!current) continue
          try {
            if (owner(current) !== pid || !alive(handle)) continue
            const level = exitPriority(processClass(handle), priority(current))
            if (level !== undefined) set(current, level)
          } finally {
            close(current)
          }
        }
      } finally {
        remove(cursor)
      }
    } finally {
      release(-1, snapshot)
    }
  }
  return {
    alive, visit, close: (handle: number) => { close(handle) },
    open: (pid: number): number => open(0x100400, 0, pid),
    identity(handle: number) {
      // 仅读本实例给出的进程。x64 PSS_PROCESS_INFORMATION 要求结构大小精确匹配，失败时跳过。
      const slot = Buffer.alloc(8)
      if (capture(handle, 0, 0, slot)) return
      const snapshot = slot.readBigInt64LE()
      try {
        const row = Buffer.alloc(704)
        if (query(snapshot, 0, row, row.length)) return
        return {
          pid: row.readUInt32LE(28), parent: row.readUInt32LE(32),
          created: Number(row.readBigUInt64LE(40) - 116444736000000000n) / 10000
        }
      } finally {
        release(-1, snapshot)
      }
    },
    finished: (handles: number[], ms: number) => waitAll(handles.length, handles, 1, ms) !== 258
  }
}
