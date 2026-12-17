import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Reuse an existing library in place. Renaming an open Chromium profile
// would interrupt older builds and break absolute cache and artwork paths.
export function defaultProfile(appData: string) {
  const next = join(appData, 'LightMusic-Next')
  const legacy = join(appData, ['LightMusic', 'Electron'].join('-'))
  const hasData = (dir: string) =>
    ['library.json', 'library.json.bak', 'lx-source.json'].some((name) => existsSync(join(dir, name)))
  return !hasData(next) && hasData(legacy) ? legacy : next
}
