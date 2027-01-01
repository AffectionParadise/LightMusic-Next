import { fork } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// 仅在独立编译进程中加载动效构建依赖。启动器意外退出时不保留孤立的编译器。
if (import.meta.main && process.send && process.argv[2] === '--stage') {
  const stop = () => process.exit(1)
  process.once('disconnect', stop)
  try {
    const { buildFolia } = await import('./folia.mjs')
    await buildFolia(resolve('out/folia'))
  } finally {
    process.off('disconnect', stop)
    if (process.connected) process.disconnect()
  }
}

async function compileStage() {
  const child = fork(fileURLToPath(import.meta.url), ['--stage'], {
    windowsHide: true, execArgv: [],
    env: { ...process.env, VSCODE_INSPECTOR_OPTIONS: '' }
  })
  const [code, signal] = await once(child, 'exit')
  if (code !== 0) throw Error('Folia 调试编译未完成 ' + (signal ?? code))
}

// 强制停止调试可能跳过退出回调。只清理已确认退出的启动器留下的普通标记文件。
function reclaimStageMarkers(directory) {
  for (const file of readdirSync(directory, { withFileTypes: true })) {
    const match = file.isFile() && /^\.building-([1-9]\d*)(?:\.defer)?$/.exec(file.name)
    if (!match || !Number.isSafeInteger(Number(match[1]))) continue
    try {
      process.kill(Number(match[1]), 0)
    } catch (error) {
      if (error.code !== 'ESRCH') continue
      try {
        rmSync(join(directory, file.name), { force: true })
      } catch (failure) {
        console.warn('无法清除已退出的动效调试标记', failure.code)
      }
    }
  }
}

// 让开发服务器优先交付首屏。首帧回执或首个动效请求均可解除等待。
export async function startWithStage(start, compile = compileStage) {
  const output = resolve('out/folia')
  mkdirSync(output, { recursive: true })
  reclaimStageMarkers(output)
  const pending = join(output, '.building-' + process.pid)
  const deferred = pending + '.defer'
  writeFileSync(pending, '')
  process.env.LIGHTMUSIC_DEBUG_STAGE = 'hot'
  const clear = () => {
    rmSync(deferred, { force: true })
    rmSync(pending, { force: true })
  }
  process.once('exit', clear)
  try {
    writeFileSync(deferred, '')
    await start()
  } catch (error) {
    process.off('exit', clear)
    clear()
    throw error
  }
  try {
    // 本次启动器没有可用调试端口时，首个请求也能主动唤醒编译。等待本身不延长进程寿命。
    while (existsSync(deferred)) await delay(200, undefined, { ref: false })
    await compile()
    clear()
    process.off('exit', clear)
    console.log('Folia 动效已就绪')
  } catch (error) {
    // 旧版本的入口可能还在输出目录内，构建失败时不得把它交给本次调试。
    writeFileSync(pending, 'failed')
    console.error('Folia 调试构建失败', error)
  }
}
