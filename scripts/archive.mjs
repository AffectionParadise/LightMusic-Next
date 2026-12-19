import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, writeFileSync, existsSync, readdirSync, renameSync } from 'node:fs'
import { resolve, join, dirname, basename } from 'node:path'
import update from '../resources/update.cjs'

const win = process.platform === 'win32'
const mac = process.platform === 'darwin'
const key = update.target().key
const name = update.artifact
const artifact = resolve('dist', name)
const base = resolve(
  'dist',
  key.replace('-x64', '') + (mac ? '' : '-unpacked'),
  mac ? 'LightMusic.app' : ''
)
if (!existsSync(join(base, update.exe)))
  throw Error('Missing native executable: ' + base + '/' + update.exe)
for (const file of readdirSync(base, { recursive: true })) {
  const native = /(?:^|\/)resources\/app\.asar\.unpacked\/node_modules(?:\/koffi(?:\/.*)?)?$/i.test(
    file.replaceAll('\\', '/')
  )
  if (
    (!native && /node_modules/i.test(file)) ||
    /\.jar$|\.jre$|^LightMusic Data|config\.lmd|LightMusic-Java|library\.json|lx-source\.json|\.dpapi$|\.env$/i.test(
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
  run('/usr/bin/tar', ['-czf', artifact, '-C', dirname(base), basename(base)], {
    env: { ...process.env, COPYFILE_DISABLE: '1' }
  })
} else if (win) {
  if (!existsSync(artifact) || existsSync(join(base, 'portable.flag'))) throw Error('Expected NSIS installer')
} else {
  writeFileSync(join(base, 'portable.flag'), 'LightMusic data is stored under XDG_CONFIG_HOME.\n')
  writeFileSync(join(base, 'lightmusic.png'), readFileSync('resources/logo.png'))
  writeFileSync(
    join(base, 'install-desktop.sh'),
    readFileSync('scripts/install-desktop.sh', 'utf8').replaceAll('\r\n', '\n'),
    { mode: 0o755 }
  )
  const folder = join(dirname(base), update.bundle)
  if (existsSync(folder)) throw Error('Unexpected directory ' + folder)
  renameSync(base, folder)
  try {
    run('/usr/bin/tar', ['-czf', artifact, '-C', dirname(folder), update.bundle])
  } finally {
    renameSync(folder, base)
  }
}
const hash = createHash('sha256')
for await (const bytes of createReadStream(artifact)) hash.update(bytes)
const sum = hash.digest('hex')
writeFileSync(artifact + '.sha256', sum + '  ' + name + '\n')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
writeFileSync(artifact + '.version', version + ' ' + sum + '\n')
console.log(name, sum)
