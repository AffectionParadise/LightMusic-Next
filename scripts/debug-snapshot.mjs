import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { build } from 'electron-vite'
import { buildFolia } from './folia.mjs'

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
      const pid = Number(readFileSync(join(dir, '.lightmusic-electron.pid'), 'utf8'))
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
export async function withSnapshot(run) {
  const parent = join(realpathSync('.'), '.scratch', 'debug-snapshots')
  mkdirSync(parent, { recursive: true })
  if (realpathSync(parent) !== parent) throw new Error('调试快照目录应位于当前项目内')
  reclaimSnapshots(parent)
  const dir = mkdtempSync(join(parent, 'session-'))
  try {
    await build({
      build: { outDir: join(dir, 'out'), sourcemap: true, minify: false }
    })
    await buildFolia(join(dir, 'out/folia'))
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
    env.LIGHTMUSIC_PROFILE ||= resolve('.scratch/vscode-snapshot-profile')
    return await run(dir, env)
  } finally {
    removeSnapshot(dir)
  }
}

if (import.meta.main) {
  await withSnapshot(async (dir, env) => {
    console.log('LightMusic 调试快照', dir)
    const child = spawn(electron, [dir, ...process.argv.slice(2)], { env, stdio: 'inherit' })
    if (child.pid) {
      try {
        writeFileSync(join(dir, '.lightmusic-electron.pid'), String(child.pid))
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
  })
}
