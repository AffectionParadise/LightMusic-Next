import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

// Java 项目可选，兼容已有工作区的旧目录布局。
export function javaRoot() {
  if (process.env.LIGHTMUSIC_JAVA_ROOT) return resolve(process.env.LIGHTMUSIC_JAVA_ROOT)
  const nested = resolve('LightMusic-Java')
  return existsSync(nested) ? nested : resolve('..', 'LightMusic-Java')
}
