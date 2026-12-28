import {
  accessSync,
  existsSync,
  constants,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync
} from 'node:fs'
import { isAbsolute, join } from 'node:path'

// 此路径仅取自本机，不从导入歌单或设置备份读取。文件清理限于应用自有子目录。
export function cacheLocation(profile: string) {
  const config = join(profile, 'media-directory.json')
  const fallback = join(profile, 'media-cache')
  function directory(parent: string) {
    if (!parent) return fallback
    if (!isAbsolute(parent) || !lstatSync(parent).isDirectory()) throw Error('Invalid folder')
    const child = join(parent, 'LightMusic Media Cache')
    try {
      mkdirSync(child)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    if (!lstatSync(child).isDirectory()) throw Error('Invalid cache directory')
    accessSync(child, constants.W_OK)
    return child
  }
  let active = fallback
  let unavailable = false
  try {
    active = directory(JSON.parse(readFileSync(config, 'utf8')))
  } catch {
    unavailable = existsSync(config)
  }
  mkdirSync(active, { recursive: true })
  let next = active
  const info = () => ({ active, next, unavailable, custom: next !== fallback })
  return {
    info,
    choose(parent: string) {
      const path = directory(parent)
      writeFileSync(config, JSON.stringify(parent))
      next = path
      unavailable = false
    }
  }
}
