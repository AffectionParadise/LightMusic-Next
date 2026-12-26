import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { open, lstat } from 'node:fs/promises'

// lantudou/bihua 59909dddf12ba3aadffb73dd1ecf71c48e1168b5. Never search paths from the renderer.
const identities = new Map([
  [19608698, '24361ecb2f048fe91a188018644090b2d39f09a239cd771c3ab89d87861c142c'],
  [4009690, '0dff64ec6b9a51b1782b2acebf358476aaa025b1c06fea9df0de388908404825']
])
export async function readStrokes(paths: string[]) {
  if (paths.length !== 2) return
  const ordered = new Map<number, Uint8Array>()
  for (const path of paths) {
    const info = await lstat(path)
    if (!info.isFile() || !identities.has(info.size) || ordered.has(info.size)) return
    const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
    try {
      const stat = await file.stat()
      if (!stat.isFile() || stat.ino !== info.ino || stat.dev !== info.dev || stat.size !== info.size) return
      const data = new Uint8Array(info.size)
      const result = await file.read(data, 0, info.size, 0)
      if (result.bytesRead !== info.size || createHash('sha256').update(data).digest('hex') !== identities.get(info.size)) return
      ordered.set(info.size, data)
    } finally { await file.close() }
  }
  return [...identities.keys()].map(n => ordered.get(n)!)
}
