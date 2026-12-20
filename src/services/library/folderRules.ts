import { lstat, open } from 'node:fs/promises'
import { isAbsolute, join, posix, relative, sep } from 'node:path'
import { emptyFolder, ruleLimit, type FolderOptions } from '../../shared/localLibrary'

export function subfolder(root: string, dir: string) {
  const path = relative(root, dir)
  if (!path || path === '..' || path.startsWith('..' + sep) || isAbsolute(path)) return
  return path.split(sep).join('/')
}
export function folderOptions(value: unknown): FolderOptions {
  const fallback = emptyFolder()
  if (!value || typeof value !== 'object') return fallback
  const { watch, rules, ignored, scan } = value as FolderOptions
  return {
    ...(scan && typeof scan.recursive==='boolean' && typeof scan.audioOnly==='boolean' && Number.isInteger(scan.minimum)&&scan.minimum>=0&&scan.minimum<=3600 ?
      {scan:{recursive:scan.recursive,minimum:scan.minimum,audioOnly:scan.audioOnly}}:{}),
    watch: watch === true,
    rules: typeof rules === 'string' && validRules(rules) ? rules : '',
    ignored: Array.isArray(ignored)
      ? ignored
          .filter(
            (path) =>
              typeof path === 'string' &&
              path.length <= 2048 &&
              !path.includes('\\') &&
              !path.includes('\0') &&
              path.split('/').every((part) => part && part !== '.' && part !== '..')
          )
          .slice(0, 128)
      : []
  }
}
export function validRules(text: string) {
  const lines = text.split(/\r?\n/)
  return (
    !text.includes('\0') &&
    text.length <= ruleLimit &&
    lines.length <= 256 &&
    lines.every((line) => line.length <= 512 && (line.match(/\*/g)?.length ?? 0) <= 24)
  )
}
export async function readIgnore(dir: string) {
  const path = join(dir, '.foliaignore')
  const stat = await lstat(path).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (!stat) return
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 4 * ruleLimit) throw Error('Invalid ignore file')
  const file = await open(path, 'r')
  try {
    const info = await file.stat()
    if (!info.isFile() || info.dev !== stat.dev || info.ino !== stat.ino || info.size !== stat.size)
      throw Error('Changed ignore file')
    const buffer = Buffer.alloc(info.size + 1)
    const { bytesRead } = await file.read(buffer)
    const text = buffer.toString('utf8', 0, bytesRead).replace(/^\uFEFF/, '')
    if (bytesRead !== info.size || !validRules(text)) throw Error('Invalid ignore rules')
    return text
  } finally {
    await file.close()
  }
}

// Each file is relative to its own directory. Later matches override earlier
// ones. A skipped directory is never opened to look for negations within it.
export function compileRules(text: string, base = '') {
  if (!validRules(text)) throw Error('Too many ignore rules')
  const normalize = (v: string) => (process.platform === 'win32' ? v.toLowerCase() : v)
  const rules = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && s[0] !== '#')
    .map((line) => {
      const include = line.startsWith('!')
      const raw = (include ? line.slice(1) : line).replaceAll('\\', '/').replace(/^\.\//, '')
      const directory = raw.endsWith('/')
      const pattern = normalize(raw.replace(/^\/+|\/+$/g, ''))
      const anchored = raw.startsWith('/') || pattern.includes('/')
      if (!pattern || /[{}]|[?*+!@]\(/.test(pattern)) throw Error('Unsupported ignore rule')
      return { include, directory, pattern, anchored }
    })
  return (path: string, isDirectory: boolean) => {
    const name = normalize(base ? path.slice(base.length + 1) : path)
    let result: boolean | undefined
    for (const rule of rules) {
      if (rule.directory && !isDirectory) continue
      const file = rule.anchored ? name : posix.basename(name)
      if (file === rule.pattern || posix.matchesGlob(file, rule.pattern)) result = !rule.include
    }
    return result
  }
}
export function excluded(
  path: string,
  isDirectory: boolean,
  ignored: string[],
  layers: ReturnType<typeof compileRules>[]
) {
  if (isDirectory && ignored.includes(path)) return true
  let skip = false
  for (const match of layers) skip = match(path, isDirectory) ?? skip
  return skip
}
