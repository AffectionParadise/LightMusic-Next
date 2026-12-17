// Move only a standalone nested reference repository, never copy/delete a live checkout.
import { existsSync, lstatSync, realpathSync, renameSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const project = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const from = join(project, 'LightMusic-Java')
const to = join(dirname(project), 'LightMusic-Java')
const head = (cwd) =>
  execFileSync('git', ['--no-optional-locks', 'rev-parse', '--verify', 'HEAD'], {
    cwd,
    encoding: 'utf8',
    windowsHide: true
  }).trim()

if (!existsSync(from)) {
  if (!existsSync(to)) throw new Error('未找到 Java 参考项目')
  console.log('同级 Java 项目', to, head(to))
} else {
  if (existsSync(to)) throw new Error('同级目标已存在，保留两个目录')
  for (const item of [from, join(from, '.git')]) {
    if (!lstatSync(item).isDirectory() || realpathSync(item) !== item)
      throw new Error('只迁移独立的 Java 仓库，跳过链接与 worktree')
  }
  if (!existsSync(join(from, 'pom.xml'))) throw new Error('缺少 Java 项目标识')
  const before = head(from)
  try {
    renameSync(from, to)
  } catch (cause) {
    throw new Error('无法移动 Java 仓库。请检查文件占用及父目录权限，原目录仍可使用。', { cause })
  }
  if (before !== head(to)) throw new Error('请检查迁移后的 Java 版本')
  console.log('Java 参考项目迁移完成', to, before)
}
