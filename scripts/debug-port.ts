import { once } from 'node:events'
import { createServer } from 'node:net'

// 用短暂的本机绑定检查固定调试端口，不向先启动的实例发送探测或调试指令。
export async function rendererPortAvailable(port: number) {
  const probe = createServer((socket) => socket.destroy())
  try {
    probe.listen({ host: '127.0.0.1', port, exclusive: true })
    await once(probe, 'listening')
    return true
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EADDRINUSE' && code !== 'EACCES') throw error
    const reason = code === 'EADDRINUSE' ? '已被占用' : '不可用'
    console.info(`渲染调试端口 ${port} ${reason}，本次只调试主进程。端口释放后重新按 F5 可同时调试界面。`)
    return false
  } finally {
    if (probe.listening) await new Promise<void>((resolve) => probe.close(() => resolve()))
  }
}
