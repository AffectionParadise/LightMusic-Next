import { existsSync } from 'node:fs'
import { join } from 'node:path'

// 原地复用已有曲库。重命名使用中的 Chromium 资料目录会中断旧版运行，破坏缓存和封面的绝对路径。
export function defaultProfile(appData: string) {
  const next = join(appData, 'LightMusic-Next')
  const legacy = join(appData, ['LightMusic', 'Electron'].join('-'))
  const hasData = (dir: string) =>
    ['library.json', 'library.json.bak', 'lx-source.json'].some((name) => existsSync(join(dir, name)))
  return !hasData(next) && hasData(legacy) ? legacy : next
}
