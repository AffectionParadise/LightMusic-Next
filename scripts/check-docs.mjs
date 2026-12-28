// 面向 GitHub 文档的离线校验，可在任意目录运行。
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sourceFiles } from './source.mjs'
import { isLiziStage } from '../third-party/folia/inventory.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(file, 'utf8')
const { scripts } = JSON.parse(read(join(root, 'package.json')))
function markdownFiles(directory) {
  return readdirSync(join(root, directory), { recursive: true })
    .filter((name) => name.endsWith('.md'))
    .map((name) => join(directory, name))
}
// 只检查随包模块，本地暂存目录可能包含未安装的预览版本。
const mods = join('third-party', 'folia', 'mods')
const community = join(mods, 'community')
const legacy = JSON.parse(read(join(root, community, 'sources.json')))
const market = JSON.parse(read(join(root, mods, 'market.json')))
const modules = Object.entries({ ...legacy, ...market })
  .filter(([, { source }]) => source !== 'LightMusic')
const docs = [
  'README.md',
  'README.en.md',
  'AGENTS.md',
  'resources/fonts/README.md',
  'resources/legal/NOTICE.md',
  'third-party/folia/README.md',
  'third-party/folia/mods/MARKET-NOTICE.md',
  ...modules.flatMap(([name]) => markdownFiles(join(mods, isLiziStage(name) ? 'lizi' : 'community', name))),
  ...markdownFiles('docs')
]
const packaged = new Set(sourceFiles())
const covered = (file) => {
  const path = file.split(sep).join('/')
  if (packaged.has(path)) return true
  for (const entry of packaged) {
    if (path.startsWith(entry + '/') || entry.startsWith(path + '/')) return true
  }
  return false
}
const anchorCache = new Map()
const issues = []
let links = 0
function anchors(path) {
  if (anchorCache.has(path)) return anchorCache.get(path)
  const result = new Map()
  const body = read(path).replace(/^```[\s\S]*?^```.*$/gm, '')
  for (const match of body.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const heading = match[1]
    const slug = heading
      .trim()
      .toLowerCase()
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
      .replaceAll(' ', '-')
    let name = slug
    for (let i = 1; result.has(name); i++) name = slug + '-' + i
    const next = body.slice(match.index + match[0].length).trimStart().split(/\r?\n/, 1)[0]
    result.set(name, { link: next.match(/\]\(([^)]+)\)/)?.[1] })
  }
  for (const match of body.matchAll(/<(?:a|h[1-6])\b[^>]*?\b(?:name|id)="([^"]+)"[^>]*>/gi)) {
    const after = body.slice(match.index + match[0].length)
    const link = after.match(/^<\/a>\s*\[[^\]]+\]\(([^)]+)\)/)?.[1]
    result.set(match[1], { link, duplicate: result.has(match[1]) })
  }
  anchorCache.set(path, result)
  return result
}

// 旧书签失效时现有文档链接仍可能全部正常，独立保存拆页前的锚点约定。
const bookmarks = JSON.parse(read(join(root, 'tests/fixtures/doc-bookmarks.json')))
for (const [file, entries] of Object.entries(bookmarks)) {
  const path = join(root, file)
  if (!existsSync(path)) {
    issues.push(file + '  Missing original document')
    continue
  }
  const ids = anchors(path)
  for (const [id, target] of Object.entries(entries)) {
    const entry = ids.get(id)
    const fail = (reason) => issues.push(file + '#' + id + '  ' + reason)
    if (!entry) {
      fail('Missing original bookmark')
      continue
    }
    if (entry.duplicate) fail('Ambiguous bookmark')
    if (!target) continue
    // 两文件锚点相同时 GitHub 可能保留原滚动位置。
    if (entry.link?.split('#')[1] === id) fail('Use a distinct fragment in the destination file')
    // 页面别处指向同一节的快捷链接不能替代这里的链接。
    if (entry.link !== target) fail('Expected adjacent link to ' + target)
  }
}

// GFM 在解析行内代码前拆分单元格，竖线要先转义才能保留。
function cellCount(line) {
  const row = line.trim().replace(/\\./g, 'x')
  if (!row.includes('|')) return 0
  return row.replace(/^\||\|$/g, '').split('|').length
}

function checkPanelTags(text, panels, file, line) {
  if (!/^\s*<\/?(?:details|summary)\b/i.test(text)) return
  for (const [, close, node] of text.matchAll(/<(\/?)(details|summary)\b[^>]*>/gi)) {
    const tag = node.toLowerCase()
    const panel = panels.at(-1)
    if (tag === 'summary') {
      if (panel && !close) panel.summary = 'open'
      else if (panel?.summary === 'open') panel.summary = 'closed'
      else issues.push(file + ':' + line + '  Unexpected ' + (close ? '</summary>' : '<summary>'))
    } else if (!close) panels.push({ line })
    else if (!panel) issues.push(file + ':' + line + '  Unexpected </details>')
    else {
      panels.pop()
      if (panel.summary !== 'closed')
        issues.push(file + ':' + panel.line + '  Missing or unclosed <summary>')
    }
  }
}

for (const file of docs) {
  const path = resolve(root, file)
  const included = packaged.has(file.split(sep).join('/'))
  const lines = read(path).split(/\r?\n/)
  const rows = lines.map((line) => line.replace(/^ {0,3}(?:> ?)+/, ''))
  const details = []
  let fence = ''
  let columns = 0
  for (const [index, line] of lines.entries()) {
    const issue = (problem) => issues.push(file + ':' + (index + 1) + '  ' + problem)
    const row = rows[index]
    const marker = row.match(/^\s*(`{3,}|~{3,})(.*)$/)
    if (marker && (!fence || (marker[1].startsWith(fence) && !marker[2].trim()))) {
      fence = fence ? '' : marker[1]
      columns = 0
      continue
    }
    // 历史报告与上游模块指南有各自的命令集。
    if (
      !file.startsWith(community + sep) &&
      !file.split(sep).some((part) => ['planning', 'parity', 'reports'].includes(part))
    ) {
      for (const [, command] of line.matchAll(/\bnpm run ([a-z][\w:-]*)/g)) {
        if (!Object.hasOwn(scripts, command)) issue('Unknown script ' + command)
      }
      for (const [, script] of line.matchAll(/\bnode ((?:tests|scripts)\/[\w./-]+\.[cm]?js)\b/g)) {
        if (!existsSync(join(root, script))) issue('Missing script ' + script)
      }
    }
    if (fence) continue

    if (!/^(?: {4}|\t)/.test(row)) {
      const count = cellCount(row)
      if (!count) columns = 0
      else if (!columns) {
        const separator = rows[index + 1]?.trim()
        if (separator?.includes('|') && /^\|?\s*:?-+:?(?:\s*\|\s*:?-+:?)*\s*\|?$/.test(separator)) {
          columns = cellCount(separator)
        }
      }
      if (columns && count !== columns) {
        const hint = count > columns ? ' Escape literal pipes as \\| even in code.' : ''
        issue(`Table has ${count} cells, expected ${columns}.${hint}`)
      }

      checkPanelTags(row, details, file, index + 1)
    } else columns = 0

    for (const [, markdown, html] of line
      .replace(/`[^`]*`/g, '')
      .matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\b(?:src|href)="([^"]+)"/g)) {
      const ref = markdown || html
      if (/^(?:[a-z]+:|\/\/)/i.test(ref)) continue
      links++
      const [target, anchor] = ref.split('#')
      const dest = target ? resolve(dirname(path), decodeURIComponent(target)) : path
      if (relative(root, dest).startsWith('..' + sep) || !existsSync(dest)) issue('Missing ' + ref)
      else if (included && !covered(relative(root, dest))) issue('Not in source archive ' + ref)
      else if (anchor && dest.endsWith('.md') && !anchors(dest).has(decodeURIComponent(anchor)))
        issue('Missing heading ' + ref)
    }
  }
  for (const panel of details) issues.push(file + ':' + panel.line + '  Unclosed <details>')
  if (fence) issues.push(file + '  Unclosed code fence')
}
if (issues.length) {
  console.error(issues.join('\n'))
  process.exitCode = 1
}
console.log(docs.length + ' documents · ' + links + ' local references · ' + issues.length + ' issues')
