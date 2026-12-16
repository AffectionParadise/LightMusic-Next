import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, readdirSync } from 'node:fs'
const data = 'dist/win-unpacked/LightMusic Data'
if (process.env.npm_lifecycle_event === 'predist:win' && existsSync(data) && readdirSync(data).length) {
  throw new Error('检测到便携版用户数据。请先将 dist/win-unpacked 整体备份到其他目录，再构建。')
}
const require = createRequire(import.meta.url)
execFileSync(process.execPath, [require.resolve('electron/install.js')], {
  stdio: 'inherit',
  windowsHide: true
})
