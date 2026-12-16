import { createHash, createPublicKey, generateKeyPairSync, sign, createPrivateKey } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createReadStream, readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import update from '../resources/update.cjs'

// Only encrypted PKCS#8 leaves memory. The private key never goes into the checkout or CI.
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 publisher required')
const home = join(process.env.LOCALAPPDATA, 'LightMusic-Next', 'publisher')
const keyPath = join(home, 'update-ed25519.dpapi')
const configFile = 'resources/update.json'
const config = JSON.parse(readFileSync(configFile, 'utf8'))
const { version, build } = JSON.parse(readFileSync('package.json', 'utf8'))
const pem = { format: 'pem', type: 'spki' }
function protect(bytes, method) {
  const result = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.Security; ' +
        '$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());' +
        '$p=[System.Security.Cryptography.ProtectedData]::' +
        method +
        '($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);' +
        '[Console]::Out.Write([Convert]::ToBase64String($p))'
    ],
    { input: bytes.toString('base64'), windowsHide: true }
  )
  if (result.status !== 0 || !result.stdout.length) throw Error('Windows DPAPI unavailable')
  return Buffer.from(result.stdout.toString(), 'base64')
}
function loadKey() {
  const bytes = protect(readFileSync(keyPath), 'Unprotect')
  try {
    return createPrivateKey({ key: bytes, format: 'der', type: 'pkcs8' })
  } finally {
    bytes.fill(0)
  }
}
if (process.argv[2] === '--init') {
  if (config.publicKey || existsSync(keyPath)) throw Error('A publishing key already exists')
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const bytes = privateKey.export({ type: 'pkcs8', format: 'der' })
  mkdirSync(home, { recursive: true })
  writeFileSync(keyPath, protect(bytes, 'Protect'), { flag: 'wx' })
  bytes.fill(0)
  if (createPublicKey(loadKey()).export(pem) !== publicKey.export(pem)) throw Error('Key check failed')
  config.publicKey = publicKey.export(pem)
  writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n')
  console.log(
    'Public key installed. Encrypted publisher key saved under %LOCALAPPDATA%/LightMusic-Next/publisher.'
  )
} else {
  const key = loadKey()
  if (createPublicKey(key).export(pem) !== config.publicKey) throw Error('Pinned public key does not match')
  const file = 'LightMusic-Electron-win-x64.zip'
  const path = join('dist', file)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  const sha256 = hash.digest('hex')
  if (readFileSync(path + '.sha256', 'utf8').trim() !== sha256 + '  ' + file)
    throw Error('ZIP checksum mismatch')
  const notes = readFileSync('docs/release.md', 'utf8').replaceAll('\r\n', '\n').trim()
  if (!notes.startsWith('# LightMusic Next ' + version + '\n'))
    throw Error('Check release notes and version')
  const body = Buffer.from(
    JSON.stringify({
      appId: build.appId,
      kind: 'electron-portable',
      platform: 'win32',
      arch: 'x64',
      version,
      file,
      size: statSync(path).size,
      sha256,
      notes
    })
  )
  const envelope =
    JSON.stringify({
      payload: body.toString('base64'),
      signature: sign(null, body, key).toString('base64')
    }) + '\n'
  if (!update.authenticate(config, '0.0.0', envelope) || update.authenticate(config, version, envelope))
    throw Error('Invalid release')
  writeFileSync('docs/latest-win-x64.json', envelope)
  console.log('Verified signed Windows feed', version, sha256)
}
