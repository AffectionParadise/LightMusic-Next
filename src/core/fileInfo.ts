import type { Stats } from 'node:fs'
import { basename } from 'node:path'
export function fileInfo(path: string, info: Stats) {
  return {
    filename: basename(path),
    bytes: info.size,
    created: info.birthtimeMs,
    modified: info.mtimeMs,
    accessed: info.atimeMs
  }
}
