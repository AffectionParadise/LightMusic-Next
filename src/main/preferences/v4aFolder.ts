import { mkdir, open, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { exportV4a, v4aTargets } from '../../shared/v4aExport'
import type { Prefs } from '../../shared/model'

// The stock loader aborts on the first missing file. Create a fresh directory
// and roll back only files this invocation opened exclusively.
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
