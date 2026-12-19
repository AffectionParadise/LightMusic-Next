import { execFileSync } from 'node:child_process'
import { listPackage } from '@electron/asar'
import update from '../resources/update.cjs'
import { createHash, generateKeyPairSync, sign, randomBytes } from 'node:crypto'
import {
  writeFileSync,
  statSync,
  existsSync,
  copyFileSync,
  readFileSync,
  createReadStream,
  mkdtempSync,
  mkdirSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { resolve, join, dirname, basename } from 'node:path'
const directory = process.argv.find((arg) => arg.startsWith('--dist-dir='))?.slice('--dist-dir='.length)
const zip = resolve(directory || 'dist', update.artifact)
// Optional Windows release gate. A signed update envelope alone does not
// establish the Authenticode status of either executable.
function checkAuthenticode(file) {
  if (!process.argv.includes('--require-authenticode')) return
  if (process.platform !== 'win32') throw Error('Authenticode acceptance requires Windows')
  const status = execFileSync(
    join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      // A pwsh parent can put PowerShell 7 modules before the system ones.
      String.raw`$ErrorActionPreference='Stop'
        Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
        (Get-AuthenticodeSignature -LiteralPath $env:LIGHTMUSIC_VERIFY_EXE).Status.ToString()`
    ],
    { windowsHide: true, encoding: 'utf8', env: { ...process.env, LIGHTMUSIC_VERIFY_EXE: file } }
  ).trim()
  console.log('Authenticode', basename(file), status)
  if (status !== 'Valid') throw Error('Windows code signing check failed: ' + status)
}
const sha = createHash('sha256')
for await (const piece of createReadStream(zip)) sha.update(piece)
const sum = sha.digest('hex')
if (sum !== readFileSync(zip + '.sha256', 'utf8').split(' ')[0]) throw Error('包校验失败')
checkAuthenticode(zip)
mkdirSync('.scratch/runs', { recursive: true })
const runs = realpathSync('.scratch/runs')
const workspace = mkdtempSync(join(runs, '解压 验收-'))
const target = join(workspace, '轻音')
for (const file of [
  'LightMusic.exe',
  'resources/app.asar',
  'resources/assets/update.cjs',
  'resources/assets/folia/LICENSE',
  'LightMusic Data/fixture.txt'
]) {
  const path = join(target, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, 'prior fixture', { flag: 'wx' })
}
const stage = mkdtempSync(join(workspace, '.lightmusic-'))
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const manifest = Buffer.from(
  JSON.stringify({
    appId: 'org.lightmusic.desktop.electron',
    kind: update.target().kind,
    platform: process.platform,
    arch: process.arch,
    file: basename(zip),
    version,
    size: statSync(zip).size,
    sha256: sum,
    notes: 'Local installation rehearsal'
  })
)
const cfg = { publicKey: publicKey.export({ format: 'pem', type: 'spki' }) }
copyFileSync(zip, join(stage, basename(zip)))
writeFileSync(
  join(stage, 'manifest.json'),
  JSON.stringify({
    payload: manifest.toString('base64'),
    signature: sign(null, manifest, privateKey).toString('base64')
  })
)
await update.extract(stage, cfg, '0.1.0')
const nonce = randomBytes(16).toString('hex')
await update.replace(target, stage, async () => {
  if (readFileSync(join(target, 'LightMusic Data/fixture.txt'), 'utf8') !== 'prior fixture')
    throw Error('原数据未保留')
  const bundled = listPackage(join(target, 'resources/app.asar')).map((file) => file.replaceAll('\\', '/'))
  for (const file of ['/out/folia/index.html', '/out/folia/licenses/folium/catalog.json']) {
    if (!bundled.includes(file)) throw Error('缺少内置动效文件 ' + file)
  }
  if (!bundled.some((file) => /^\/out\/folia\/assets\/fusion-pixel-10px-[\w-]+\.fpx$/.test(file)))
    throw Error('Missing Tune pixel font')
  for (const font of ['ark-pixel', 'boutique-bitmap-9x9', 'fusion-pixel', 'galmuri'])
    statSync(join(target, 'resources/assets/folia/tune', font + '-OFL.txt'))
  console.log('Verified SHA-256 and temporary Ed25519 manifest, extracted NSIS payload')
  const executable = join(target, 'LightMusic.exe')
  checkAuthenticode(executable)
  const guideOnline = process.argv.includes('--guide-online')
  if (guideOnline || process.argv.includes('--guide')) {
    for (const mode of guideOnline ? ['--local', '--online'] : ['--local']) {
      execFileSync(process.execPath, ['tests/e2e/quick-start-live.mjs', '--packaged', mode], {
        stdio: 'inherit',
        env: { ...process.env, PACKAGED_EXE: executable }
      })
    }
  }
  execFileSync(
    process.execPath,
    [
      'tests/e2e/app.mjs',
      '--packaged',
      ...process.argv.slice(2).filter((x) => ['--layout', '--styles', '--wasapi'].includes(x))
    ],
    {
      stdio: 'inherit',
      env: { ...process.env, PACKAGED_EXE: executable, LIGHTMUSIC_CONFIRM: nonce }
    }
  )
  const ack = join(target, '.ready-' + nonce)
  return existsSync(ack) && readFileSync(ack, 'utf8') === version
})
console.log('PASS NSIS payload verified, started, acknowledged and retained original profile')
// Failures retain their artifacts. Only remove the successful test's own temporary tree.
if (dirname(workspace) === runs && realpathSync(workspace) === workspace) {
  rmSync(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
