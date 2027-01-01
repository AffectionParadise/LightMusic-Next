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
  if (host.isPackaged || owner <= 1 || process.env.LIGHTMUSIC_DEBUG_OWNER !== String(owner)) return true
  const gone = () => {
    try {
      process.kill(owner, 0)
      return false
    } catch (error) {
      // 无权限等错误不能据此断定启动器已经退出。
      return (error as NodeJS.ErrnoException).code === 'ESRCH'
    }
  }
  // 主进程加载模块时可能已经按下停止。此时不要再启动窗口、播放器和工作线程。
  if (gone()) return false
  const timer = setInterval(() => {
    if (!gone()) return
    clearInterval(timer)
    host.quit()
  }, 250)
  timer.unref()
  host.once('will-quit', () => clearInterval(timer))
  return true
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
  if (!watchDebugOwner(host)) {
    host.quit()
    return false
  }
  deps.start()
  return true
}
