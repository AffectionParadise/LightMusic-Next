import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const script = /\.[cm]?[jt]sx?$/
const code = /\.(?:cs|java|cpp|h|css|html|svg|xml|csproj|ps1|sh|py|ya?ml|nsh|hsp)$/
const directives = /^(?:prettier-ignore|@(?:ts-check|ts-nocheck|ts-ignore|ts-expect-error)|[#@]__PURE__|wgsl|glsl|\/\s*<reference\b[^>]*>|SPDX-License-Identifier:\s*\S+)$/

// 按语法树中的词元间隙取注释，避免把网址、正则、JSX 文本或模板数据当作说明。
function scriptComments(file, source, add) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  function visit(node) {
    if (ts.isJSDoc(node) || ts.isJsxText(node)) return
    if (node.kind >= ts.SyntaxKind.FirstNode) {
      for (const child of node.getChildren(tree)) visit(child)
      return
    }
    if (node.pos === node.getStart(tree)) return
    ts.forEachLeadingCommentRange(source, node.pos, add)
    ts.forEachTrailingCommentRange(source, node.pos, add)
  }
  visit(tree)
}

// 其他语言按仓库实际使用的注释语法检查。跳过引号内的文本，保留脚本首行解释器声明。
function otherComments(file, source, add) {
  const tags = /\.(?:html|svg|csproj|xml)$/.test(file)
  if (tags) {
    for (const m of source.matchAll(/<!--[\s\S]*?-->/g)) add(m.index, m.index + m[0].length)
    if (!file.endsWith('.html')) return
    for (const m of source.matchAll(/<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const offset = m.index + m[0].indexOf('>') + 1
      const collect = (a, b) => add(offset + a, offset + b)
      if (m[1].toLowerCase() === 'script') scriptComments('inline.js', m[2], collect)
      else otherComments('inline.css', m[2], collect)
    }
    return
  }
  const pattern = file.endsWith('.css')
    ? /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(\/\*[\s\S]*?\*\/)/g
    : /\.(?:ps1|sh|py|ya?ml)$/.test(file) || file === '.gitattributes' || file === '.gitignore'
      ? /"(?:\\.|[^"\\\r\n])*"|'[^'\r\n]*'|(?<!\S)(#(?!\!).*)/g
      : /\.(?:nsh|hsp)$/.test(file)
        ? /"[^"\r\n]*"|(;.*)/g
        : /"(?:\\.|[^"\\\r\n])*"|'[^'\r\n]*'|(\/\/.*|\/\*[\s\S]*?\*\/)/g
  for (const m of source.matchAll(pattern)) if (m[1]) add(m.index, m.index + m[0].length)
}

export function inspectComments(file, source) {
  const ranges = new Map()
  const collect = (start, end) => { ranges.set(start, end) }
  if (script.test(file)) scriptComments(file, source, collect)
  else otherComments(file, source, collect)
  const lines = new Set()
  for (const [start, end] of ranges) {
    const body = source.slice(start, end).replace(/^(?:\/\/|\/\*+|<!--|#|;)|(?:\*\/|-->)$/g, '')
    for (const [index, row] of body.split(/\r?\n/).entries()) {
      const text = row.trim().replace(/^\*\s*/, '')
      if (!/\p{L}/u.test(text) || /\p{Script=Han}/u.test(text) || directives.test(text)) continue
      lines.add(source.slice(0, start).split('\n').length + index)
    }
  }
  return { count: ranges.size, lines: [...lines] }
}

// 仅排除 Electron Vite 在仓库根目录短暂写入的毫秒时间戳配置。读取前它也可能已经消失。
export function temporaryViteConfig(file) {
  return /^electron\.vite\.config\.\d{13}\.mjs$/.test(file)
}

// 源码归档也能离线检查，不依赖 Git 索引，避免遗漏尚未暂存的新文件。
function* files(dir = '') {
  const roots = ['.github', 'scripts', 'src', 'resources', 'tests', 'docs', 'third-party']
  for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
    const file = dir ? dir + '/' + item.name : item.name
    if (temporaryViteConfig(file)) continue
    if (item.isDirectory()) {
      if (!dir && !roots.includes(item.name)) continue
      if (dir === 'third-party' && item.name !== 'folia') continue
      if (dir === 'third-party/folia') continue
      if (['node_modules', 'bin', 'obj'].includes(item.name)) continue
      yield* files(file)
    } else if (item.isFile() && (script.test(file) || code.test(file) || ['.gitignore', '.gitattributes'].includes(file))) {
      yield file
    }
  }
}

if (import.meta.main) {
  let total = 0, count = 0, failed = 0
  for (const file of files()) {
    const result = inspectComments(file, readFileSync(join(root, file), 'utf8'))
    total++
    count += result.count
    for (const line of result.lines) {
      console.error(file + ':' + line + ' 请用中文说明此处的意图或约束。')
      failed++
    }
  }
  console.log('检查 %d 个文件、%d 条注释，%d 行需要复核。', total, count, failed)
  if (failed) process.exitCode = 1
}
