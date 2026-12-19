import type { Stats } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
export function localTrackId(path: string) {
  return createHash('sha256')
    .update(process.platform === 'win32' ? path.toLowerCase() : path)
    .digest('hex')
}

export function fileInfo(path: string, info: Stats) {
  return {
    filename: basename(path),
    bytes: info.size,
    created: info.birthtimeMs,
    modified: info.mtimeMs,
    accessed: info.atimeMs
  }
}
