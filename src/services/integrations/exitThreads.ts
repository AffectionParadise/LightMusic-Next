import { createRequire } from 'node:module'

type Target = { pid: number; creationTime: number }
type Request = { owner: number; started: number; targets: Target[] }
const budget = 3500

// 普通进程和 GPU 进程的基准分别为 8 和 10。常规清理只将已知的低优先级调回 8。
// 目标进程已返回 0 且连续两次只剩同一个普通级线程时，才允许这个线程提高一档至 9。
export function exitPriority(processClass: number, relative: number, phase: 'normal' | 'last' | 'self' = 'normal') {
  if (phase === 'last') {
    if (processClass === 0x20 && relative === 0) return 1
    if (processClass === 0x8000 && relative === -2) return -1
    return
  }
  // 辅助程序退出后没有第二个观察器。只给它自己的低优先级工作线程留一档调度余量。
  if (processClass === 0x20 && (relative === -2 || relative === -4 || relative === -15)) return phase === 'self' ? 1 : 0
  if (processClass === 0x8000 && (relative === -6 || relative === -15)) return -2
}

// x64 PSS_THREAD_ENTRY 的退出值 259 表示线程仍在运行，枚举结果 259 则表示已到末尾。
// 退出中的快照可能仍保留几十个已结束的线程。枚举不完整时不能据此判断只剩一个线程。
export function scanExitThreads(pid: number, read: (row: Buffer) => number, normalize: (id: number) => void) {
  const row = Buffer.alloc(120)
  let count = 0, candidate = 0
  for (;;) {
    const status = read(row)
    if (status === 259) return count === 1 ? candidate : 0
    if (status || row.readUInt32LE(16) !== pid) return 0
    if (row.readUInt32LE(0) !== 259) continue
    const id = row.readUInt32LE(20)
    count++
    if (row.readInt32LE(32) === 8) candidate = id
    if (row.readInt32LE(36) < 0) normalize(id)
  }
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
    // 后台线程首次运行时还会自行调整优先级。尽早让它完成初始化，最后再核对一次。
    system.checkSelf()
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
    // 这里只扫描自身，不再等待或启动新的辅助进程。
    system.checkSelf()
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
  const processExit = kernel.func('int __stdcall GetExitCodeProcess(intptr_t,void*)')
  const threadExit = kernel.func('int __stdcall GetExitCodeThread(intptr_t,void*)')
  const alive = (handle: number) => wait(handle, 0) === 258
  const previous = new Map<number, number>()
  const code = Buffer.alloc(4)
  const complete = (handle: number) => processExit(handle, code) && code.readUInt32LE() === 0

  function adjust(handle: number, pid: number, id: number, last = false) {
    // 只申请有限查询与有限设置权，写入前复查线程归属以及进程原句柄。
    const current = thread(0xc00, 0, id)
    if (!current) return
    try {
      if (owner(current) !== pid || !alive(handle)) return
      if (last && (!complete(handle) || !threadExit(current, code) || code.readUInt32LE() !== 259)) return
      const level = exitPriority(processClass(handle), priority(current), handle === -1 ? 'self' : last ? 'last' : 'normal')
      if (level !== undefined) set(current, level)
    } finally {
      close(current)
    }
  }

  function visit(handle: number, pid: number) {
    // 两次完整快照之间沿用原来的等待间隔。失败、换人或出现其他线程都作废上次记录。
    const last = previous.get(pid)
    previous.delete(pid)
    // 只枚举本次进程的线程，不捕获栈、上下文或内存。
    const slot = Buffer.alloc(8)
    if (capture(handle, 0x80, 0, slot)) return
    const snapshot = slot.readBigInt64LE()
    try {
      if (marker(null, slot)) return
      const cursor = slot.readBigInt64LE()
      try {
        const id = scanExitThreads(pid,
          row => walk(snapshot, 3, cursor, row, row.length),
          tid => adjust(handle, pid, tid))
        if (!id || !complete(handle)) return
        if (id === last) adjust(handle, pid, id, true)
        else previous.set(pid, id)
      } finally {
        remove(cursor)
      }
    } finally {
      release(-1, snapshot)
    }
  }
  return {
    alive, visit, close: (handle: number) => { close(handle) },
    // -1 是 Windows 的当前进程伪句柄，不在外部目标清单中，也无需关闭。
    checkSelf: () => visit(-1, process.pid),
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
