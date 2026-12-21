import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, readFileSync, writeFileSync, existsSync, readdirSync, renameSync, mkdirSync, mkdtempSync, rmSync, chmodSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { resolve, join, dirname } from 'node:path'
import update from '../resources/update.cjs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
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
// Match only the ONNX files copied by win.extraResources. The inference worker
// needs a real node_modules tree outside app.asar, including DirectML for this CPU.
function mixRuntimeFiles(arch) {
  const root = 'resources/mix-runtime/node_modules'
  const files = new Set([root])
  function add(path) {
    let current = root
    for (const part of path.split('/')) {
      current += '/' + part
      files.add(current)
    }
  }
  for (const dir of ['onnxruntime-node/dist', 'onnxruntime-common/dist/cjs']) {
    add(dir.split('/')[0] + '/package.json')
    for (const file of readdirSync(new URL('../node_modules/' + dir + '/', import.meta.url))) {
      if (file.endsWith('.js')) add(dir + '/' + file)
    }
  }
  add('onnxruntime-common/dist/cjs/package.json')
  for (const file of ['onnxruntime_binding.node', 'onnxruntime.dll', 'DirectML.dll', 'dxcompiler.dll', 'dxil.dll'])
    add('onnxruntime-node/bin/napi-v6/win32/' + arch + '/' + file)
  return files
}
const mixFiles = win ? mixRuntimeFiles(process.arch) : new Set()
for (const file of readdirSync(base, { recursive: true })) {
  const relative = file.replaceAll('\\', '/')
  const native = /(?:^|\/)resources\/app\.asar\.unpacked\/node_modules(?:\/koffi(?:\/.*)?)?$/i.test(
    relative
  )
  if (
    (!native && /node_modules/i.test(file) && !mixFiles.delete(relative)) ||
    /\.jar$|\.jre$|^LightMusic Data|config\.lmd|LightMusic-Java|library\.json|lx-source\.json|\.dpapi$|\.env$/i.test(
      file
    )
  )
    throw Error('unexpected file: ' + file)
}
if (mixFiles.size) throw Error('Missing AutoMix runtime file: ' + mixFiles.values().next().value)
const run = (file, args, options = {}) =>
  execFileSync(file, args, { stdio: 'inherit', windowsHide: true, ...options })
if (mac) {
  if (!process.env.CSC_LINK) run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', base])
  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', base])
  const temp = mkdtempSync(resolve('dist', 'pkg-'))
  const root = join(temp, 'root')
  const component = 'LightMusic.pkg'
  const id = 'org.lightmusic.desktop.electron'
  mkdirSync(root)
  const app = join(root, update.bundle)
  renameSync(base, app)
  try {
    // Never relocate an existing copy from another installation domain.
    writeFileSync(join(temp, 'components.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><array><dict>
  <key>RootRelativeBundlePath</key><string>LightMusic.app</string>
  <key>BundleIsRelocatable</key><false/>
  <key>BundleIsVersionChecked</key><true/>
  <key>BundleHasStrictIdentifier</key><true/>
  <key>BundleOverwriteAction</key><string>upgrade</string>
</dict></array></plist>`)
    run('/usr/bin/pkgbuild', [
      '--root', root, '--identifier', id, '--version', version, '--install-location', '/Applications',
      '--component-plist', join(temp, 'components.plist'), join(temp, component)
    ])
  } finally {
    renameSync(app, base)
  }
  const xml = join(temp, 'distribution.xml')
  writeFileSync(xml, `<?xml version="1.0" encoding="UTF-8"?>
<installer-gui-script minSpecVersion="2">
  <title>LightMusic</title>
  <options customize="never" require-scripts="false" hostArchitectures="${process.arch === 'arm64' ? 'arm64' : 'x86_64'}"/>
  <domains enable_anywhere="false" enable_currentUserHome="true" enable_localSystem="true"/>
  <choices-outline><line choice="app"/></choices-outline>
  <choice id="app" visible="false"><pkg-ref id="${id}"/></choice>
  <pkg-ref id="${id}" version="${version}">#${component}</pkg-ref>
</installer-gui-script>`)
  run('/usr/bin/productbuild', ['--distribution', xml, '--package-path', temp, artifact])
  rmSync(temp, { recursive: true })
} else if (win) {
  if (!existsSync(artifact) || existsSync(join(base, 'portable.flag'))) throw Error('Expected NSIS installer')
} else {
  writeFileSync(join(base, 'portable.flag'), 'LightMusic data is stored under XDG_CONFIG_HOME.\n')
  writeFileSync(join(base, 'lightmusic.png'), readFileSync('resources/logo.png'))
  writeFileSync(join(base, '.lightmusic-installed'), version + '\n')
  const payload = resolve('dist', 'payload-' + key + '.tar.gz')
  const folder = join(dirname(base), update.bundle)
  if (existsSync(folder)) throw Error('Unexpected directory ' + folder)
  renameSync(base, folder)
  try {
    run('/usr/bin/tar', ['-czf', payload, '-C', dirname(folder), update.bundle])
  } finally {
    renameSync(folder, base)
  }
  const digest = createHash('sha256')
  for await (const bytes of createReadStream(payload)) digest.update(bytes)
  const header = readFileSync('scripts/install-linux.sh', 'utf8')
    .replaceAll('\r\n', '\n')
    .replace('@CPU@', process.arch === 'arm64' ? 'aarch64' : 'x86_64')
    .replace('@SHA256@', digest.digest('hex'))
  if (!header.endsWith('__LIGHTMUSIC_PAYLOAD__\n')) throw Error('Invalid installer header')
  writeFileSync(artifact, header)
  await pipeline(createReadStream(payload), createWriteStream(artifact, { flags: 'a' }))
  chmodSync(artifact, 0o755)
  rmSync(payload)
}
const hash = createHash('sha256')
for await (const bytes of createReadStream(artifact)) hash.update(bytes)
const sum = hash.digest('hex')
writeFileSync(artifact + '.sha256', sum + '  ' + name + '\n')
writeFileSync(artifact + '.version', version + ' ' + sum + '\n')
console.log(name, sum)
