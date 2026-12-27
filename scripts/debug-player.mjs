import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { resolveConfig } from 'electron-vite'
import { Worker, workerData, isMainThread } from 'node:worker_threads'
import { once } from 'node:events'

// Resolve with the same presets and mode as electron-vite build. The
// renderer and main process have independent output trees. Isolate Vite's
// process-wide flags and keep preload with main to bound peak memory.
async function compile(outDir, targets) {
  process.env.NODE_ENV_ELECTRON_VITE = 'production'
  const { config } = await resolveConfig(
    { build: { outDir, sourcemap: true, minify: false, reportCompressedSize: false } },
    'build',
    'production'
  )
  for (const name of targets) {
    if (!config?.[name]) throw new Error('缺少构建目标 ' + name)
    await build(config[name])
  }
}
if (!isMainThread && workerData?.playerOut) {
  await compile(workerData.playerOut, ['main', 'preload'])
}
async function compilePlayer(outDir) {
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { playerOut: outDir },
    execArgv: process.execArgv.filter((arg) => !arg.startsWith('--input-type'))
  })
  try {
    const [main, renderer] = await Promise.allSettled([once(worker, 'exit'), compile(outDir, ['renderer'])])
    if (main.status === 'rejected') throw main.reason
    if (renderer.status === 'rejected') throw renderer.reason
    if (main.value[0]) throw new Error('调试主进程构建失败 ' + main.value[0])
  } finally {
    await worker.terminate()
  }
}

// A cache hit still gets private files. Maps are relative to an output tree
// of the same depth, never to a shared out/ or a previous running session.
function fingerprint(env) {
  const hash = createHash('sha256')
  const feed = (data) => hash.update(String(data.length) + ':').update(data)
  function add(path, entry) {
    feed(path)
    if (!entry && !existsSync(path)) return feed('missing')
    // Keep hashing file contents, including links. Avoid two extra file
    // system lookups per source and asset on both sides of a cold build.
    const info = !entry || entry.isSymbolicLink() ? statSync(path) : entry
    if (info.isDirectory()) {
      const children = readdirSync(path, { withFileTypes: true })
      children.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      for (const child of children) add(join(path, child.name), child)
    } else feed(readFileSync(path))
  }
  feed(JSON.stringify([realpathSync('.'), process.versions.node, process.platform, process.arch]))
  for (const path of [
    'src',
    'resources',
    'third-party/folia/inference',
    'electron.vite.config.ts',
    'tsconfig.json',
    'package.json',
    'package-lock.json',
    'node_modules/.package-lock.json',
    fileURLToPath(import.meta.url),
    '.env',
    '.env.local',
    '.env.production',
    '.env.production.local'
  ])
    add(path)
  // electron-vite sets NODE_ENV to production even when the caller did not.
  for (const key of Object.keys(env).sort()) {
    if (/^(?:VITE_|(?:MAIN|PRELOAD|RENDERER)_VITE_|ELECTRON_VITE_)/.test(key))
      feed(JSON.stringify([key, env[key]]))
  }
  return hash.digest('hex')
}

export async function buildPlayer(outDir) {
  const cache = join(realpathSync('.'), '.scratch/cache/debug-player')
  const env = { ...process.env }
  const key = fingerprint(env)
  const ready = join(cache, key)
  if (existsSync(ready)) {
    try {
      cpSync(ready, outDir, { recursive: true })
      console.log('轻音调试快照复用已有构建')
      return
    } catch (e) {
      // A concurrent launch may have retired this generation.
      if (e.code !== 'ENOENT') throw e
    }
  }
  console.log('正在构建轻音主进程、预加载脚本和界面…')
  await compilePlayer(outDir)
  // Edits during a build must never poison the next F5.
  if (key !== fingerprint(env)) return
  mkdirSync(cache, { recursive: true })
  const staging = mkdtempSync(join(cache, 'writing-'))
  try {
    cpSync(outDir, staging, { recursive: true })
    renameSync(staging, ready)
  } catch (error) {
    if (!existsSync(ready)) console.warn('本次调试构建未缓存', error.code)
  } finally {
    if (existsSync(staging) && realpathSync(staging) === staging)
      rmSync(staging, { recursive: true, force: true })
  }
  // Keep the previous generation for an immediate branch switch. Never
  // prune an in-progress writer or another launcher's private snapshot.
  const older = readdirSync(cache).filter((name) => /^[0-9a-f]{64}$/.test(name) && name !== key)
  if (older.length > 1) {
    try {
      const dated = older.map((name) => {
        const path = join(cache, name)
        return { path, time: statSync(path).mtimeMs }
      })
      for (const { path } of dated.sort((a, b) => b.time - a.time).slice(1))
        if (realpathSync(path) === path) rmSync(path, { recursive: true, force: true })
    } catch {
      /* Another snapshot is using or retiring this cache. */
    }
  }
}
