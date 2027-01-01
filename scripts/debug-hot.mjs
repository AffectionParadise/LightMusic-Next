import './runtime.mjs'
import { resolve } from 'node:path'
import { buildFolia } from './folia.mjs'
import { createServer } from 'electron-vite'

// F5 直接使用当前 Node，避免 Windows 命令解释器截断长 PATH，也减少停止调试时的中间进程。
const port = Number(process.argv.find(arg => arg.startsWith('--remoteDebuggingPort='))?.split('=')[1])
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('热更新调试端口无效')
// 调试器、渲染器和 esbuild 同时启动。限制本次编译器并行度，显式设置优先。
process.env.GOMAXPROCS ??= '4'
process.env.REMOTE_DEBUGGING_PORT = String(port)
await buildFolia(resolve('out/folia'))
process.env.LIGHTMUSIC_DEBUG_OWNER = String(process.pid)
await createServer({ build: { sourcemap: true } }, { rendererOnly: false })
