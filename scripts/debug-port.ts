import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

// 用短暂的本机绑定检查固定调试端口，不向先启动的实例发送探测或调试指令。
async function probePort(port: number) {
  const probe = createServer((socket) => socket.destroy())
  try {
    probe.listen({ host: '127.0.0.1', port, exclusive: true })
    await once(probe, 'listening')
    return undefined
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EADDRINUSE' && code !== 'EACCES') throw error
    return code
  } finally {
    if (probe.listening) await new Promise<void>((resolve) => probe.close(() => resolve()))
  }
}

export async function rendererPortAvailable(port: number) {
  // 快速重启时，旧调试会话可能已从界面消失，系统仍在回收端口。空闲端口和权限错误无需等待。
  let code = await probePort(port)
  for (const wait of [100, 200, 400]) {
    if (code !== 'EADDRINUSE') break
    await delay(wait)
    code = await probePort(port)
  }
  if (!code) return true
  const reason = code === 'EADDRINUSE' ? '已被占用' : '不可用'
  console.info(`渲染调试端口 ${port} ${reason}，本次只调试主进程。端口释放后重新按 F5 可同时调试界面。`)
  return false
}
