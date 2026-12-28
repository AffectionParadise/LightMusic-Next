import { mkdir, open, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { exportV4a, v4aTargets } from '../../shared/v4aExport'
import type { Prefs } from '../../shared/model'

// 默认加载器遇到首个缺失文件就中止。创建新目录，只回滚本次独占打开的文件。
export async function saveV4aFolder(parent: string, name: string, prefs: Prefs) {
  const files = v4aTargets.map((target) => exportV4a(prefs, { format: 'xml', name, target }))
  const directory = join(parent, name)
  await mkdir(directory, { mode: 0o700 })
  const created: string[] = []
  try {
    for (const file of files) {
      const path = join(directory, file.filename)
      const handle = await open(path, 'wx', 0o600)
      created.push(path)
      try {
        await handle.writeFile(file.text)
      } finally {
        await handle.close()
      }
    }
  } catch (error) {
    await Promise.allSettled(created.map((path) => unlink(path)))
    await rmdir(directory).catch(() => {})
    throw error
  }
}
