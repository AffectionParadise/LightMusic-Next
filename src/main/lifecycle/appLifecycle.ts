import type { App } from 'electron'

export type AppLifecycleDeps = {
  bring: () => void
  listen: () => void
  beforeQuit: (event: { preventDefault: () => void }) => void
  start: () => void
}

type Host = Pick<App, 'isPackaged' | 'requestSingleInstanceLock' | 'quit' | 'once' | 'on' | 'releaseSingleInstanceLock'>

// 调试器可能先结束启动脚本，留下未被进程组接管的 Electron。只读探测本次启动的直属父进程。
function watchDebugOwner(host: Host) {
  const owner = process.ppid
  if (host.isPackaged || owner <= 1 || process.env.LIGHTMUSIC_DEBUG_OWNER !== String(owner)) return
  // 停止调试时尽早阻止首屏继续创建子进程。轮询不持有进程，也不打断已开始的保存。
  const timer = setInterval(() => {
    try {
      process.kill(owner, 0)
    } catch (error) {
      // 无权限等错误不能据此断定启动器已经退出。
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') return
      clearInterval(timer)
      host.quit()
    }
  }, 250)
  timer.unref()
  host.once('will-quit', () => clearInterval(timer))
}

// 单实例、退出监听和启动监听属于应用生命周期，领域装配只提供动作回调。
export function registerAppLifecycle(host: Host, deps: AppLifecycleDeps) {
  if (!host.requestSingleInstanceLock()) {
    host.quit()
    return false
  }
  host.once('quit', () => host.releaseSingleInstanceLock())
  host.on('second-instance', () => deps.bring())
  deps.listen()
  host.on('before-quit', deps.beforeQuit)
  watchDebugOwner(host)
  deps.start()
  return true
}
