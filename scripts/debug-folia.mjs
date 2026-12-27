// Only used by the F5 launcher. Compile a frozen copy so edits during
// the session cannot mix new controls with an older preload or player.
import { cpSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { Worker, isMainThread, workerData } from 'node:worker_threads'
import { pathToFileURL } from 'node:url'
import { buildFolia, foliaCachePath } from './folia.mjs'

if (!isMainThread && workerData?.stageRoot) {
  const root = workerData.stageRoot
  const frozen = await import(pathToFileURL(join(root, 'scripts/folia.mjs')).href)
  await frozen.buildFolia(join(root, 'out/folia'))
  const built = frozen.foliaCachePath()
  if (basename(built) === basename(workerData.ready)) {
    // The private cache is complete. Publishing it is optional and never
    // overwrites a previous or concurrently published version.
    try {
      renameSync(built, workerData.ready)
    } catch (error) {
      if (!existsSync(workerData.ready)) console.warn('本次 Folia 构建未缓存', error.code)
    }
  }
}

export async function prepareStage(dir, env) {
  const out = join(dir, 'out/folia')
  const ready = foliaCachePath()
  if (existsSync(ready)) {
    await buildFolia(out)
    return
  }
  const root = new URL('../', import.meta.url)
  for (const item of ['src', 'third-party/folia', 'scripts/folia.mjs', 'LICENSE', 'package-lock.json'])
    cpSync(new URL(item, root), join(dir, item), { recursive: true })
  mkdirSync(join(ready, '..'), { recursive: true })
  mkdirSync(out, { recursive: true })
  const pending = join(out, '.building')
  writeFileSync(pending, '')
  env.LIGHTMUSIC_DEBUG_STAGE = 'building'
  console.log('Folia 动效正在后台编译，轻音主窗口可以先启动。')
  const worker = new Worker(new URL(import.meta.url), { workerData: { stageRoot: dir, ready } })
  let closing = false
  worker.once('error', (error) => console.error('Folia 调试构建失败', error))
  worker.once('exit', (code) => {
    rmSync(pending, { force: true })
    if (!closing && !code) console.log('Folia 动效已就绪')
  })
  return async () => {
    closing = true
    await worker.terminate()
  }
}
