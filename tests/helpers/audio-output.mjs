// 隐藏播放器也会争用同一 Windows 端点，含不同 Git 工作树。命名管道崩溃后无残留文件，不交换消息，
// 竞争者仅等待名称可用。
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
