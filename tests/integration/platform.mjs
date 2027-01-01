import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname, resolve } from 'node:path'
import { createHash, sign, generateKeyPairSync, randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import update from '../../resources/update.cjs'

const { platform, arch } = process
const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const { key, file, releaseFile } = update.target()
if (process.env.BUILD_TARGET) assert.equal(key, process.env.BUILD_TARGET)
const zip = resolve('dist', file)
const sha = createHash('sha256')
for await (const chunk of fs.createReadStream(zip)) sha.update(chunk)
const sha256 = sha.digest('hex')
assert.equal(fs.readFileSync(zip + '.sha256', 'utf8').trim(), sha256 + '  ' + file)
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const config = {
  ...JSON.parse(fs.readFileSync('resources/update.json', 'utf8')),
  publicKey: publicKey.export({ format: 'pem', type: 'spki' })
}
function envelope(platform, arch, name) {
  const body = Buffer.from(
    JSON.stringify({
      appId: 'org.lightmusic.desktop.electron',
      kind: update.target(platform, arch).kind,
      platform,
      arch,
      version,
      file: name,
      size: fs.statSync(zip).size,
      sha256,
      notes: 'Native test'
    })
  )
  return JSON.stringify({
    payload: body.toString('base64'),
    signature: sign(null, body, privateKey).toString('base64')
  })
}
const prev = '0.20.0'
assert.equal(releaseFile, 'LightMusic-Next-' + key + { win32: '.exe', darwin: '.pkg', linux: '.run' }[platform])
assert.equal(update.authenticate(config, prev, envelope(platform, arch, file)).file, file)
const signed = envelope(platform, arch, releaseFile)
const manifest = update.authenticate(config, prev, signed)
assert.equal(manifest.version, version)
assert.equal(update.authenticate(config, version, signed), null)
assert.equal(
  update.asset(config, manifest).pathname,
  '/AffectionParadise/LightMusic-Next/releases/download/v' + version + '/' + releaseFile
)
for (const os of ['win32', 'darwin', 'linux'])
  for (const cpu of ['x64', 'arm64']) {
    const name = update.target(os, cpu).file
    if (name !== file) assert.throws(() => update.authenticate(config, prev, envelope(os, cpu, name)))
  }
fs.mkdirSync('.scratch/runs', { recursive: true })
const root = fs.mkdtempSync(resolve('.scratch/runs/平台 验收-'))
const install = join(root, update.bundle || '轻音')
const stage = fs.mkdtempSync(join(root, '.lightmusic-'))
const previous = join(install, 'LightMusic Data', 'proof')
try {
  for (const f of [...update.essential, 'LightMusic Data/proof']) {
    const path = join(install, f)
    fs.mkdirSync(dirname(path), { recursive: true })
    fs.writeFileSync(path, 'old')
  }
  fs.copyFileSync(zip, join(stage, file))
  fs.writeFileSync(join(stage, 'manifest.json'), signed)
  const fresh = await update.extract(stage, config, prev, signed)
  if (platform === 'win32') {
    assert.ok(fs.statSync(join(fresh, 'Uninstall LightMusic.exe')).size > 0)
    assert.equal(fs.existsSync(join(fresh, 'portable.flag')), false)
  }
  if (platform === 'linux') {
    const home = join(root, 'sample-home')
    const env = { ...process.env, HOME: home, XDG_DATA_HOME: join(home, '.local/share'), DISPLAY: '', WAYLAND_DISPLAY: '' }
    for (let i = 0; i < 2; i++) execFileSync('/bin/sh', [zip, '--user'], { env, timeout: 180000 })
    const installed = join(home, '.local/opt/LightMusic')
    assert.ok(fs.statSync(join(installed, update.exe)).isFile())
    assert.ok(fs.readFileSync(join(home, '.local/share/applications/org.lightmusic.desktop.electron.desktop'), 'utf8')
      .includes('Exec="' + join(installed, update.exe) + '"'))
  }
  if (platform === 'darwin') {
    const distribution = fs.readFileSync(join(stage, 'expanded', 'Distribution'), 'utf8')
    for (const name of ['enable_currentUserHome', 'enable_localSystem'])
      assert.match(distribution, new RegExp(name + '="true"'))
  }
  console.log('Extracted', key, version, sha256)
  await assert.rejects(
    update.replace(install, stage, async () => false),
    /启动失败/
  )
  assert.equal(fs.readFileSync(previous, 'utf8'), 'old')
  assert.equal(fs.readFileSync(join(install, update.exe), 'utf8'), 'old')
  fs.renameSync(join(stage, 'failed'), fresh)
  await update.replace(install, stage, async () => {
    const nonce = randomBytes(16).toString('hex')
    const binary = join(install, update.exe)
    assert.equal(fs.readFileSync(previous, 'utf8'), 'old')
    execFileSync(process.execPath, ['tests/e2e/lx-ui.mjs'], {
      windowsHide: true,
      stdio: 'inherit',
      timeout: 180000,
      env: {
        ...process.env,
        PACKAGED_EXE: binary,
        LIGHTMUSIC_CONFIRM: nonce,
        EXPECTED_VERSION: version,
        LIGHTMUSIC_SHOTS: join(root, 'shots')
      }
    })
    return fs.readFileSync(update.ack(install, nonce), 'utf8') === version
  })
  console.log(
    'PASS',
    key,
    'packaged renderer, LX playback, selection, relaunch, signed update and rollback'
  )
} finally {
  if (dirname(root) === resolve('.scratch/runs') && !fs.lstatSync(root).isSymbolicLink())
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
