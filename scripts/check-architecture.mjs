import { readdirSync, readFileSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import { posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { styleDependencies } from './styleDependencies.mjs'

// 仅允许源码层之间列出的方向。Folia 面板与播放器复用界面控件。
const allowed = {
  shared: [],
  core: ['shared'],
  services: ['shared', 'core'],
  main: ['shared', 'core', 'services'],
  preload: ['shared', 'core'],
  renderer: ['shared', 'core', 'folia'],
  folia: ['shared', 'core', 'renderer']
}

// 保留已有的纯类型引用。新的跨进程数据形状放在共享层，不能取自具体算法。
const existingCoreTypes = new Set([
  'shared/model.ts', 'shared/bridge.ts', 'shared/folia.ts',
  'shared/playbackTools.ts', 'shared/sceneSource.ts', 'shared/tray.ts'
])

function dependencies(file, source) {
  if (file.endsWith('.css')) return styleDependencies(source)
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  const edges = []
  function visit(node) {
    let spec
    let type = false
    let lazy = false
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      spec = node.moduleSpecifier
      const clause = node.importClause
      const names = clause?.namedBindings?.elements ?? node.exportClause?.elements
      type = !!(node.isTypeOnly || clause?.isTypeOnly ||
        (!clause?.name && names?.length && names.every(item => item.isTypeOnly)))
    } else if (ts.isImportTypeNode(node)) {
      spec = node.argument.literal
      type = true
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      spec = node.moduleReference.expression
      type = node.isTypeOnly
    } else if (ts.isCallExpression(node)) {
      lazy = node.expression.kind === ts.SyntaxKind.ImportKeyword
      if (lazy || (ts.isIdentifier(node.expression) && node.expression.text === 'require')) spec = node.arguments[0]
    }
    if (spec && ts.isStringLiteralLike(spec)) {
      edges.push({ id: spec.text, type, lazy, line: tree.getLineAndCharacterOfPosition(spec.getStart(tree)).line + 1 })
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return edges
}

const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts']
function resolveFile(files, path) {
  if (files.has(path)) return path
  const stem = path.replace(/\.[cm]?jsx?$/, '')
  for (const suffix of extensions) {
    if (files.has(stem + suffix)) return stem + suffix
    if (files.has(path + '/index' + suffix)) return path + '/index' + suffix
  }
}

// 只统计同步加载的模块环。异步导入仍须遵守分层，类型引用不产生运行时依赖。
function checkCycles(graph, errors) {
  const visited = new Set()
  const stack = new Set()
  function walk(file) {
    if (stack.has(file)) {
      const trace = [...stack]
      errors.push('同步循环依赖 ' + trace.slice(trace.indexOf(file)).concat(file).join(' → '))
      return
    }
    if (visited.has(file)) return
    visited.add(file)
    stack.add(file)
    for (const next of graph.get(file)) walk(next)
    stack.delete(file)
  }
  for (const file of graph.keys()) walk(file)
}

export function inspectArchitecture(files) {
  const errors = []
  const graph = new Map()
  const runtime = new Map()
  const nodeModules = new Map()
  const sizes = []
  for (const [file, source] of files) {
    const layer = file.split('/')[0]
    sizes.push({ file, lines: source.trimEnd().split('\n').length })
    graph.set(file, new Set())
    runtime.set(file, new Set())
    if (!Object.hasOwn(allowed, layer)) {
      errors.push(file + ' 缺少源码层归属')
      continue
    }
    for (const { id, type, lazy, line } of dependencies(file, source)) {
      const issue = reason => errors.push(file + ':' + line + ' ' + reason + ' → ' + id)
      if (id === 'electron' || id.startsWith('electron/')) {
        if (!['main', 'preload'].includes(layer)) issue('禁止直接引用 Electron')
        continue
      }
      if (isBuiltin(id) && !type) {
        if (layer === 'core') nodeModules.set(file, id)
        if (['shared', 'renderer', 'preload'].includes(layer)) issue('不可直接加载 Node.js 模块')
      }
      if (!id.startsWith('.')) {
        if (/^renderer\/src\/audio\/(?:signal\.js$|worklet\/)/.test(file) && !type)
          issue('音频线程不能引入外部运行时依赖')
        continue
      }
      const path = posix.join(posix.dirname(file), id.split(/[?#]/, 1)[0])
      const target = path.split('/')[0]
      // 主进程入口仅做装配。会话与偏好只报告结果，消息处理器负责授权和转发。
      if (layer === 'main' && /^main\/index(?:\.[cm]?[jt]s)?$/.test(path))
        issue('主进程模块不能反向引用应用入口')
      if (/^main\/(?:playback|preferences|library|windows|downloads|integrations)\//.test(file) && path.startsWith('main/ipc/'))
        issue('领域模块不能引用消息装配层')
      if (/^renderer\/src\/audio\/(?:signal\.js$|worklet\/)/.test(file) && !path.startsWith('renderer/src/audio/worklet/'))
        issue('音频线程只能引用独立处理模块')
      else if (file.startsWith('renderer/src/audio/') && path.startsWith('renderer/src/ui/'))
        issue('音频模块不能依赖界面控件')
      if (file.startsWith('services/sources/') && /^services\/(?:online|media\/onlineStream)(?:\.[cm]?[jt]s)?$/.test(path))
        issue('音源实现不能依赖聚合搜索与媒体调度入口')
      // 应用外壳负责装配功能。共享控件和订阅即使只用类型，也不能要求某个页面存在。
      if (/^renderer\/src\/(?:features|lib|ui|audio)\//.test(file) && /^renderer\/src\/App(?:\.[cm]?[jt]sx?)?$/.test(path))
        issue('渲染模块不能引用应用入口')
      if (/^renderer\/src\/(?:lib|ui|audio)\//.test(file) && path.startsWith('renderer/src/features/'))
        issue('渲染基础模块不能引用功能页面')
      if (Object.hasOwn(allowed, target) && target !== layer &&
          !allowed[layer].includes(target) && !(type && existingCoreTypes.has(file) && target === 'core')) {
        issue('不允许的跨层依赖')
      }
      if (type || /\?raw(?:&|$)/.test(id)) continue
      const next = resolveFile(files, path)
      if (!next) {
        if (file.endsWith('.css')) issue('找不到样式依赖')
        continue
      }
      if (next.startsWith('services/workers/') && next !== 'services/workers/task.ts') {
        issue('后台任务入口不能作为普通模块加载')
      }
      runtime.get(file).add(next)
      if (!lazy) graph.get(file).add(next)
    }
  }
  checkCycles(graph, errors)

  // 迁移、文件信息等核心算法在 Node.js 中运行。防止界面通过中间模块间接引入它们。
  const visited = new Set()
  function checkBrowser(file, trace) {
    if (visited.has(file)) return
    visited.add(file)
    if (nodeModules.has(file)) errors.push('界面间接加载 Node.js 模块 ' + [...trace, file, nodeModules.get(file)].join(' → '))
    for (const child of runtime.get(file)) checkBrowser(child, [...trace, file])
  }
  for (const file of files.keys()) if (/^(renderer|preload|folia)\//.test(file)) checkBrowser(file, [])
  return { errors, sizes: sizes.sort((a, b) => b.lines - a.lines) }
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('../src/', import.meta.url))
  const files = new Map()
  let styles = 0
  const reportSizes = process.argv.includes('--sizes')
  for (const name of readdirSync(root, { recursive: true })) {
    const file = name.replaceAll('\\', '/')
    if (extensions.includes(posix.extname(name)) || name.endsWith('.css')) {
      if (name.endsWith('.css')) styles++
      files.set(file, readFileSync(root + name, 'utf8'))
    }
  }
  const { errors, sizes } = inspectArchitecture(files)
  console.log('检查 ' + (files.size - styles) + ' 个源码模块和 ' + styles + ' 个样式文件，发现 ' + errors.length + ' 个依赖问题。')
  if (reportSizes) {
    const large = sizes.filter(item => item.lines >= 500)
    console.log('达到 500 行的文件共 ' + large.length + ' 个，其中达到 1000 行的文件有 ' + large.filter(item => item.lines >= 1000).length + ' 个。')
    for (const { file, lines } of large) console.log(lines, 'src/' + file)
  }
  for (const error of errors) console.error(error)
  if (errors.length) process.exitCode = 1
}
