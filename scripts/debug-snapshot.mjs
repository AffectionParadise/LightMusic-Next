import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  closeSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { buildPlayer } from './debug-player.mjs'
import { prepareStage } from './debug-folia.mjs'
import { buildFolia } from './folia.mjs'

// Chromium holds the Windows profile lock open with writes denied. Merely
// finding a lockfile is not evidence of a live instance after a crash.
function profileBusy(profile) {
  try {
    closeSync(openSync(join(profile, 'lockfile'), 'r+'))
    return false
  } catch (error) {
    if (error.code === 'ENOENT') return false
    if (error.code === 'EBUSY') return true
    throw error
  }
}

export function snapshotProfile(requested) {
  const primary = resolve('.scratch/vscode-snapshot-profile')
  const profile = requested || primary
  if (process.platform !== 'win32' || resolve(profile) !== primary || !profileBusy(primary))
    return profile
  const fallback = resolve('.scratch/vscode-snapshot-fallback')
  if (profileBusy(fallback))
    throw new Error('两个调试资料目录均被占用。请先退出已有的轻音快照或等待后台测试完成。')
  console.warn('轻音快照资料正在使用，改用独立的 vscode-snapshot-fallback。原资料释放后，重新启动即可恢复。')
  return fallback
}

function removeSnapshot(dir) {
  try {
    if (realpathSync(dir) === dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('快照清理失败', error.message)
  }
}

// Stopping F5 can terminate the launcher without running finally. Only reclaim
// marked snapshots whose Electron process has definitely exited.
function reclaimSnapshots(parent) {
  for (const item of readdirSync(parent, { withFileTypes: true })) {
    if (!item.isDirectory() || !/^session-[a-zA-Z0-9]{6}$/.test(item.name)) continue
    const dir = join(parent, item.name)
    try {
      const pid = Number(readFileSync(join(dir, '.lightmusic-next.pid'), 'utf8'))
      if (!Number.isSafeInteger(pid) || pid < 1) continue
      try {
        process.kill(pid, 0)
      } catch (error) {
        if (error.code === 'ESRCH') removeSnapshot(dir)
      }
    } catch {
      // Unmarked, locked or concurrently removed. Leave it alone.
    }
  }
}

// Build from the workspace so the maps point back to the files open in VS Code.
// Each Electron process owns its output, including workers loaded later on demand.
export async function withSnapshot(run, { deferFolia = false } = {}) {
  const started = performance.now()
  const parent = join(realpathSync('.'), '.scratch', 'debug-snapshots')
  mkdirSync(parent, { recursive: true })
  if (realpathSync(parent) !== parent) throw new Error('调试快照目录应位于当前项目内')
  reclaimSnapshots(parent)
  const dir = mkdtempSync(join(parent, 'session-'))
  let stopStage
  try {
    await buildPlayer(join(dir, 'out'))
    // app.getAppPath() points to the snapshot. Freeze the resources it reads
    // directly. Other external packages resolve through the project node_modules.
    cpSync('package.json', join(dir, 'package.json'))
    cpSync('resources', join(dir, 'resources'), { recursive: true })
    const kuromoji = dirname(fileURLToPath(import.meta.resolve('kuromoji/package.json')))
    cpSync(kuromoji, join(dir, 'node_modules/kuromoji'), {
      recursive: true,
      filter: (file) => basename(file) !== 'test'
    })
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.ELECTRON_RENDERER_URL
    delete env.LIGHTMUSIC_DEBUG_STAGE
    if (deferFolia) stopStage = await prepareStage(dir, env)
    else await buildFolia(join(dir, 'out/folia'))
    env.LIGHTMUSIC_PROFILE = snapshotProfile(env.LIGHTMUSIC_PROFILE)
    console.log('轻音调试快照准备耗时', Math.round(performance.now() - started), 'ms')
    return await run(dir, env)
  } finally {
    await stopStage?.()
    removeSnapshot(dir)
  }
}

if (import.meta.main) {
  await withSnapshot(async (dir, env) => {
    console.log('LightMusic 调试快照', dir)
    const child = spawn(electron, [dir, ...process.argv.slice(2)], { env, stdio: 'inherit' })
    if (child.pid) {
      try {
        writeFileSync(join(dir, '.lightmusic-next.pid'), String(child.pid))
      } catch (err) {
        console.warn('无法记录快照进程', err.message)
      }
    }
    const stop = () => child.kill()
    process.on('SIGINT', stop)
    process.on('SIGTERM', stop)
    try {
      const [code, signal] = await once(child, 'exit')
      process.exitCode = code ?? (signal ? 1 : 0)
    } finally {
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)
    }
  }, { deferFolia: true })
}
