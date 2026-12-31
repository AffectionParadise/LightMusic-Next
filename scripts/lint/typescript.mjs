import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const require = createRequire(import.meta.url)
const cache = join(root, '.scratch/cache/eslint')
const prefix = '// 插件缓存校验值 '

// 缓存只包含开发依赖。规则和目录约束由项目入口每次读取，编辑时不必重新生成插件。
export function cacheKey(inputs) {
  const hash = createHash('sha256')
  for (const input of inputs) hash.update(input).update('\0')
  return hash.digest('hex')
}

function target() {
  const versions = ['typescript-eslint', 'eslint', 'typescript', 'esbuild'].map(
    name => require(name + '/package.json').version
  )
  const key = cacheKey([readFileSync(import.meta.filename), readFileSync(join(root, 'package-lock.json')),
    process.versions.node, ...versions])
  return join(cache, key + '.cjs')
}

function validBundle(file) {
  if (!existsSync(file)) return
  try {
    const data = readFileSync(file)
    const newline = data.indexOf(10)
    if (newline !== Buffer.byteLength(prefix) + 64 || data.toString('utf8', 0, newline) !== prefix + cacheKey([data.subarray(newline + 1)])) return
    return true
  } catch {
    // 安装被中断或本机不兼容时仍然使用原包，不能因此关闭任何规则。
  }
}

export function typescriptLint() {
  let bundled
  try {
    const file = target()
    if (validBundle(file)) bundled = require(file)
  } catch {
    // 锁文件缺失或缓存无法执行时由原包决定能否运行。
  }
  return bundled ?? require('typescript-eslint')
}

export async function prepareLint() {
  const file = target()
  if (validBundle(file)) return
  // 复用项目自己的 TypeScript 和 ESLint 实例，保留规则对宿主解析器、作用域和内置规则的访问。
  const { build } = await import('esbuild')
  const result = await build({
    absWorkingDir: root,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    entryPoints: ['typescript-eslint'],
    external: ['eslint', 'typescript'],
    bundle: true,
    write: false
  })
  const bytes = result.outputFiles[0].contents
  const tmp = file + '.' + randomUUID()
  mkdirSync(dirname(file), { recursive: true })
  try {
    writeFileSync(tmp, Buffer.concat([Buffer.from(prefix + cacheKey([bytes]) + '\n'), bytes]), { flag: 'wx' })
    renameSync(tmp, file)
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp)
  }
}

if (import.meta.main && existsSync(join(root, 'node_modules/typescript-eslint/package.json'))) {
  try {
    await prepareLint()
  } catch (error) {
    console.warn('无法准备 ESLint 插件缓存，继续使用已安装的原包。', error.message)
  }
}
