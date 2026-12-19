// Hidden players still contend for the same Windows endpoint, including
// across git worktrees. A named pipe has no stale file after a crash.
// No messages are exchanged. A contender only waits for the name.
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

export async function reserveAudioOutput() {
  if (process.platform !== 'win32') return () => {}
  const name = String.raw`\\.\pipe\LightMusic-Next-e2e-playback-v1`
  const deadline = Date.now() + 10 * 60 * 1000
  for (;;) {
    const server = createServer((socket) => socket.destroy())
    const acquired = await new Promise((resolve, reject) => {
      server.once('error', (error) => {
        if (error.code === 'EADDRINUSE') resolve(false)
        else reject(error)
      })
      server.listen(name, () => resolve(true))
    })
    if (acquired) {
      server.unref()
      return () => server.close()
    }
    if (Date.now() >= deadline) throw Error('A playback test is still using the Windows audio device')
    await delay(400)
  }
}
