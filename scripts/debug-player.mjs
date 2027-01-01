import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { resolveConfig } from 'electron-vite'
import { Worker, workerData, isMainThread } from 'node:worker_threads'
import { once } from 'node:events'

// Rollup 剔除未使用代码前会遍历 Lucide 的全部导出，快照仅解析静态具名导入，保留应用映射。
function snapshotIcons() {
  const modules = new Map()
  let catalog

  async function exportsOf(context, importer) {
    const pkg = await context.resolve('lucide-react', importer, { skipSelf: true })
    if (!pkg || pkg.external || !pkg.id.endsWith('/esm/lucide-react.js')) return
    const icons = new Map()
    for (const node of context.parse(readFileSync(pkg.id, 'utf8')).body) {
      if (node.type !== 'ExportNamedDeclaration' || !node.source?.value.startsWith('./icons/')) continue
      const file = resolve(dirname(pkg.id), node.source.value).replaceAll('\\', '/')
      for (const spec of node.specifiers)
        if (spec.local.name === 'default') icons.set(spec.exported.name, file)
    }
    return icons
  }

  return {
    name: 'lightmusic-snapshot-icons',
    enforce: 'pre',
    resolveDynamicImport(source, importer) {
      if (source === 'lucide-react') return this.resolve(source, importer, { skipSelf: true })
    },
    async resolveId(source, importer) {
      if (source !== 'lucide-react' || !importer) return
      const body = this.getModuleInfo(importer)?.ast?.body
      const imports = body?.filter((node) => node.source?.value === source)
      if (!imports?.length || imports.some((node) => node.type !== 'ImportDeclaration')) return
      const names = imports.flatMap((node) => node.specifiers.map((s) => s.imported?.name))
      const icons = await (catalog ??= exportsOf(this, importer))
      // 命名空间、工具函数和未知包结构沿用 Vite 默认解析。
      if (!names.length || !names.every((name) => name && icons?.has(name))) return
      const keys = [...new Set(names)].sort()
      const id = '\0snapshot-icons:' + keys.join(',')
      const code = keys.map((key) => 'export { default as ' + key + ' } from ' + JSON.stringify(icons.get(key)))
      modules.set(id, code.join('\n'))
      return id
    },
    load(id) {
      return modules.get(id)
    }
  }
}

// 沿用 electron-vite build 的预设与模式。主进程和渲染进程分开输出，隔离 Vite 全局标志。预加载随主进程构建，限制内存峰值。
async function compile(outDir, targets) {
  process.env.NODE_ENV_ELECTRON_VITE = 'production'
  const { config } = await resolveConfig(
    { build: { outDir, sourcemap: true, minify: false, reportCompressedSize: false } },
    'build',
    'production'
  )
  for (const name of targets) {
    if (!config?.[name]) throw new Error('缺少构建目标 ' + name)
    if (name === 'renderer') config[name].plugins.unshift(snapshotIcons())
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

// 仅编译进程退出自动附加，避免应用调试器加载 Vite 模块图和工作线程，Electron 仍可自动附加。
if (import.meta.main && process.send && process.argv[2] === '--compile') {
  const stop = () => process.exit(1)
  process.once('disconnect', stop)
  try {
    await compilePlayer(process.argv[3])
  } finally {
    process.off('disconnect', stop)
    if (process.connected) process.disconnect()
  }
}

async function buildSnapshot(outDir) {
  if (!process.env.VSCODE_INSPECTOR_OPTIONS) return compilePlayer(outDir)
  const compiler = fork(fileURLToPath(import.meta.url), ['--compile', outDir], {
    windowsHide: true,
    execArgv: [],
    env: { ...process.env, VSCODE_INSPECTOR_OPTIONS: '' }
  })
  const [code] = await once(compiler, 'exit')
  if (code !== 0) throw new Error('调试快照构建失败 ' + code)
}

// 播放器直接导入节拍估算器和社区署名，快照缓存和隔离验收都要跟踪这些舞台目录下的文件。
export function playerBuildInputs() {
  return [
    'src',
    'resources',
    'third-party/folia/inference',
    'third-party/folia/mods/extensions/bpm-style-director/estimator.mjs',
    ...globSync('third-party/folia/mods/community/*/mod.json').sort(),
    'electron.vite.config.ts',
    'scripts/debug-port.ts',
    'scripts/debug-icons.ts',
    'scripts/debug-maps.ts',
    'tsconfig.json',
    'package.json'
  ]
}

// 命中缓存也使用私有文件。源码映射依赖同深度输出目录，避免引用共享 out/ 或上一会话。
export function playerFingerprint(env) {
  const hash = createHash('sha256')
  const feed = (data) => hash.update(String(data.length) + ':').update(data)
  function add(path, entry) {
    feed(path)
    if (!entry && !existsSync(path)) return feed('missing')
    // 文件和链接仍按内容计算摘要，减少冷构建前后每个源文件和资源的两次额外查询。
    const info = !entry || entry.isSymbolicLink() ? statSync(path) : entry
    if (info.isDirectory()) {
      const children = readdirSync(path, { withFileTypes: true })
      children.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      for (const child of children) add(join(path, child.name), child)
    } else feed(readFileSync(path))
  }
  feed(JSON.stringify([realpathSync('.'), process.versions.node, process.platform, process.arch]))
  for (const path of [
    ...playerBuildInputs(),
    'package-lock.json',
    'node_modules/.package-lock.json',
    fileURLToPath(import.meta.url),
    '.env',
    '.env.local',
    '.env.production',
    '.env.production.local'
  ])
    add(path)
  // 调用方未设置 NODE_ENV 时，electron-vite 也会设为 production。
  for (const key of Object.keys(env).sort()) {
    if (/^(?:VITE_|(?:MAIN|PRELOAD|RENDERER)_VITE_|ELECTRON_VITE_)/.test(key))
      feed(JSON.stringify([key, env[key]]))
  }
  return hash.digest('hex')
}

export async function buildPlayer(outDir) {
  const cache = join(realpathSync('.'), '.scratch/cache/debug-player')
  const env = { ...process.env }
  const key = playerFingerprint(env)
  const ready = join(cache, key)
  if (existsSync(ready)) {
    try {
      cpSync(ready, outDir, { recursive: true })
      console.log('轻音调试快照复用已有构建')
      return
    } catch (e) {
      // 并发启动可能已淘汰这一代缓存。
      if (e.code !== 'ENOENT') throw e
    }
  }
  console.log('正在构建轻音主进程、预加载脚本和界面…')
  await buildSnapshot(outDir)
  // 构建期间的编辑不能影响下次 F5 使用的缓存。
  if (key !== playerFingerprint(env)) return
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
  // 保留上一代以便立即切换分支，跳过写入中的缓存和其他启动器的私有快照。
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
      /* 其他快照正在使用或清理这份缓存。 */
    }
  }
}
