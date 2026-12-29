import type { App } from 'electron'

export type AppLifecycleDeps = {
  bring: () => void
  listen: () => void
  beforeQuit: (event: { preventDefault: () => void }) => void
  start: () => void
}

type Host = Pick<App, 'requestSingleInstanceLock' | 'quit' | 'once' | 'on' | 'releaseSingleInstanceLock'>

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
  deps.start()
  return true
}
