import { spawn } from 'node:child_process'
import { stat, unlink, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { mediaRuntime } from './mediaRuntime'

export type MovieRuntime = { root: string; cache: string }

// 使用同一组透明、半透明和不透明像素验证两种编码器的输出。
export function alphaProbeStrip(width: number) {
  const strip = Buffer.alloc(width * 4 * 16)
  for (let row = 0; row < 16; row++) {
    strip.fill(128, (row * width + 400) * 4, (row * width + 800) * 4)
    strip.fill(255, (row * width + 800) * 4, (row + 1) * width * 4)
  }
  return strip
}

export async function removeMovieFiles(dir: string, files: readonly string[]) {
  // 同一私有目录内各路产物互不依赖，等固定清单全部清理完再删除目录。
  await Promise.all(files.map((name) => unlink(join(dir, name)).catch(() => undefined)))
  await rmdir(dir).catch(() => undefined)
}

export async function runMovieEncoder(
  runtime: MovieRuntime,
  cwd: string,
  args: string[],
  signal: AbortSignal,
  ...progressFiles: [string, ...string[]]
) {
  signal.throwIfAborted()
  const { gstCommand, env } = mediaRuntime(runtime.root, runtime.cache)
  if (!gstCommand) throw Error('encoder')
  const child = spawn(gstCommand, ['-q', ...args], { cwd, env, windowsHide: true, stdio: 'ignore' })
  const stop = () => {
    child.kill()
  }
  signal.addEventListener('abort', stop, { once: true })
  let size = 0,
    running = true
  const timeout = setTimeout(stop, 60000)
  const progress = setInterval(async () => {
    // 多路输出共用进程。透明度平面、颜色或音轨任一仍在写入都表明编码在推进。
    const sizes = await Promise.all(
      progressFiles.map((file) =>
        stat(join(cwd, file)).then(
          (entry) => entry.size,
          () => 0
        )
      )
    )
    const next = sizes.reduce((sum, value) => sum + value, 0)
    if (running && next > size && child.exitCode === null && !signal.aborted) {
      size = next
      timeout.refresh()
    }
  }, 10000)
  try {
    const result = await new Promise<number | null>((resolve) => {
      child.once('error', () => resolve(null))
      child.once('close', (code) => resolve(code))
    })
    signal.throwIfAborted()
    if (result !== 0) throw Error('encoder')
  } finally {
    running = false
    signal.removeEventListener('abort', stop)
    clearTimeout(timeout)
    clearInterval(progress)
  }
}
