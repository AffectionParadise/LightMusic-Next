import { lstat, realpath } from 'node:fs/promises'
import { isAbsolute, normalize } from 'node:path'

export function pathKey(file: string) {
  const path = normalize(file)
  return process.platform === 'linux' ? path : path.toLowerCase()
}

// Keep the resolved path and identity inside the main process. Re-read both after confirmation.
export async function fileIdentity(file: string) {
  if (!isAbsolute(file) || /^[\\/]{2}/.test(file)) return
  const info = await lstat(file, { bigint: true })
  if (!info.isFile() || info.isSymbolicLink()) return
  const actual = await realpath(file)
  if (!isAbsolute(actual) || /^[\\/]{2}/.test(actual)) return
  return {
    file: actual,
    identity: [actual, info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join('/'),
    bytes: Number(info.size)
  }
}
