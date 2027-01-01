import { assistExit } from '../integrations/exitThreads'

// 仅接收退出中的父进程一次性给出的清单，无消息入口、用户资料或常驻计时器。
if (process.platform === 'win32' && process.arch === 'x64' && process.env.LIGHTMUSIC_EXIT_ASSIST) {
  try {
    assistExit(JSON.parse(process.env.LIGHTMUSIC_EXIT_ASSIST), process.ppid)
  } catch {
    // 当前系统不提供线程快照或拒绝访问时，交由系统正常回收。
  }
}
