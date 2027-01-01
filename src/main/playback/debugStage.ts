import { unlinkSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

function hotPending(directory: string) {
  if (process.env.LIGHTMUSIC_DEBUG_STAGE === 'hot' && process.env.ELECTRON_RENDERER_URL &&
      process.env.LIGHTMUSIC_DEBUG_OWNER === String(process.ppid))
    return join(directory, '.building-' + process.ppid)
}

// 调试端口被占用时没有首帧通知，首次请求动效仍可启动编译。
export function startDebugStage(directory: string) {
  const pending = hotPending(directory)
  if (pending) {
    try {
      unlinkSync(pending + '.defer')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('无法启动 Folia 调试编译', error)
    }
  }
  return pending
}

// 快照独占输出目录。热更新按启动器区分，旧调试留下的标记不能阻塞下一次启动。
export async function waitForStage(directory: string) {
  const pending = startDebugStage(directory) ??
    (process.env.LIGHTMUSIC_DEBUG_STAGE === 'building' ? join(directory, '.building') : undefined)
  if (!pending) return
  const deadline = Date.now() + 120_000
  for (;;) {
    try {
      if ((await stat(pending)).size) throw Error('Folia 调试构建失败')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw error
    }
    if (Date.now() >= deadline) throw Error('等待 Folia 调试构建超时')
    await delay(100)
  }
}
