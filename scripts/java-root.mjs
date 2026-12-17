import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

// The Java project is optional. Preserve the old layout for existing checkouts.
export function javaRoot() {
  if (process.env.LIGHTMUSIC_JAVA_ROOT) return resolve(process.env.LIGHTMUSIC_JAVA_ROOT)
  const nested = resolve('LightMusic-Java')
  return existsSync(nested) ? nested : resolve('..', 'LightMusic-Java')
}
