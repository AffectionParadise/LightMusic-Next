import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// 冷构建时仅 F5 可提供舞台。保留首个请求至资源发布，让渲染端只发起一次 onLoad 握手。
export async function waitForStage(directory: string) {
  if (process.env.LIGHTMUSIC_DEBUG_STAGE !== 'building') return
  const pending = join(directory, '.building')
  const deadline = Date.now() + 120_000
  while (existsSync(pending) && Date.now() < deadline) await delay(100)
}
