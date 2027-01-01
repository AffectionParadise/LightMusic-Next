import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readdirSync } from 'node:fs'
import update from '../resources/update.cjs'
if (process.platform !== process.argv[2]) throw Error('Run this build on the requested target OS')
const { key } = update.target()
const folder = 'dist/' + key.replace('-x64', '') + (process.platform === 'darwin' ? '' : '-unpacked')
for (const path of ['dist', folder, folder + '/LightMusic Data']) {
  if (
    existsSync(path) &&
    (lstatSync(path).isSymbolicLink() || (path.endsWith(' Data') && readdirSync(path).length))
  )
    throw Error('Back up the portable folder or remove its link before packaging: ' + path)
}
if (process.platform !== 'win32')
  for (const name of ['runtime', 'notices'])
    execFileSync(process.execPath, ['scripts/' + name + '.mjs'], { windowsHide: true, stdio: 'inherit' })
