import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, writeFileSync, existsSync, readdirSync, renameSync } from 'node:fs'
import { resolve, join, dirname, basename } from 'node:path'
import update from '../resources/update.cjs'

const win = process.platform === 'win32'
const mac = process.platform === 'darwin'
const key = update.target().key
const name = update.artifact
const zip = resolve('dist', name)
const base = resolve(
  'dist',
  key.replace('-x64', '') + (mac ? '' : '-unpacked'),
  mac ? 'LightMusic.app' : ''
)
if (!existsSync(join(base, update.exe)))
  throw Error('Missing native executable: ' + base + '/' + update.exe)
for (const file of readdirSync(base, { recursive: true })) {
  if (
    /\.jar$|\.jre$|^LightMusic Data|config\.lmd|LightMusic-Java|node_modules|library\.json|lx-source\.json|\.dpapi$|\.env$/i.test(
      file
    )
  )
    throw Error('unexpected file: ' + file)
}
const run = (file, args, options = {}) =>
  execFileSync(file, args, { stdio: 'inherit', windowsHide: true, ...options })
if (mac) {
  if (!process.env.CSC_LINK) run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', base])
  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', base])
  run('/usr/bin/tar', ['-czf', zip, '-C', dirname(base), basename(base)], {
    env: { ...process.env, COPYFILE_DISABLE: '1' }
  })
} else {
  writeFileSync(
    join(base, 'portable.flag'),
    win
      ? 'Store user data in LightMusic Data beside the executable.\n'
      : 'LightMusic portable distribution. User data is stored under XDG_CONFIG_HOME.\n'
  )
  if (win) run(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', zip, '-C', base, '.'])
  else {
    const icon = readFileSync('resources/logo.ico')
    writeFileSync(join(base, 'lightmusic.png'), icon.subarray(icon.readUInt32LE(18)))
    writeFileSync(
      join(base, 'install-desktop.sh'),
      readFileSync('scripts/install-desktop.sh', 'utf8').replaceAll('\r\n', '\n'),
      { mode: 0o755 }
    )
    const folder = join(dirname(base), update.bundle)
    if (existsSync(folder)) throw Error('Unexpected directory ' + folder)
    renameSync(base, folder)
    try {
      run('/usr/bin/tar', ['-czf', zip, '-C', dirname(folder), update.bundle])
    } finally {
      renameSync(folder, base)
    }
  }
}
const hash = createHash('sha256')
for await (const bytes of createReadStream(zip)) hash.update(bytes)
const sum = hash.digest('hex')
writeFileSync(zip + '.sha256', sum + '  ' + name + '\n')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
writeFileSync(zip + '.version', version + ' ' + sum + '\n')
console.log(name, sum)
