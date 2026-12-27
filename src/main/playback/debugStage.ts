import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Only F5 can serve the stage during a cold build. Keep the initial request
// pending until publication so the renderer starts its onLoad handshake once.
export async function waitForStage(directory: string) {
  if (process.env.LIGHTMUSIC_DEBUG_STAGE !== 'building') return
  const pending = join(directory, '.building')
  const deadline = Date.now() + 120_000
  while (existsSync(pending) && Date.now() < deadline) await delay(100)
}
