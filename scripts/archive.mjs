import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
const base = resolve('dist/win-unpacked'),
  name = 'LightMusic-Electron-win-x64.zip',
  zip = resolve('dist', name)
if (!existsSync(join(base, 'LightMusic.exe'))) throw Error('missing application')
for (const file of readdirSync(base, { recursive: true })) {
  if (
    /\.jar$|\.jre$|^LightMusic Data|config\.lmd|LightMusic-Java|node_modules|library\.json|\.env$/i.test(
      file
    )
  )
    throw Error('unexpected file: ' + file)
}
writeFileSync(join(base, 'portable.flag'), 'Store user data in LightMusic Data beside the executable.\n')
execFileSync('tar.exe', ['-a', '-cf', zip, '-C', base, '.'], { stdio: 'inherit', windowsHide: true })
const hash = createHash('sha256')
for await (const bytes of createReadStream(zip)) hash.update(bytes)
const sum = hash.digest('hex')
writeFileSync(zip + '.sha256', sum + '  ' + name + '\n')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
writeFileSync(zip + '.version', version + ' ' + sum + '\n')
console.log(zip, sum)
