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
  const notes = readFileSync('docs/release.md', 'utf8').replaceAll('\r\n', '\n').trim()
  if (!notes.startsWith('# LightMusic Next ' + version + '\n')) throw Error('Wrong release notes')
  const published = process.argv.includes('--published')
  const pendingApple = process.argv.includes('--pending-apple-silicon')
  if (pendingApple && (!published || version !== '0.20.0'))
    throw Error('Only the approved staged release can omit Apple Silicon')
  let release
  if (published) {
    const endpoint =
      'https://api.github.com/repos/AffectionParadise/LightMusic-Next/releases/tags/v' + version
    const res = await fetch(endpoint, { redirect: 'error', signal: AbortSignal.timeout(30000) })
    if (!res.ok) throw Error('Cannot verify release metadata: ' + res.status)
    release = await res.json()
    if (
      release.draft ||
      release.prerelease ||
      release.tag_name !== 'v' + version ||
      release.html_url !== 'https://github.com/AffectionParadise/LightMusic-Next/releases/tag/v' + version
    )
      throw Error('Unexpected release')
    if (pendingApple) {
      const { file } = update.target('darwin', 'arm64')
      if (release.assets.length !== 12 || release.assets.some((a) => a.name.startsWith(file)))
        throw Error('Recheck the published platforms before signing')
    }
  }
  const signed = []
  for (const platform of ['win32', 'darwin', 'linux'])
    for (const arch of ['x64', 'arm64']) {
      if (pendingApple && platform === 'darwin' && arch === 'arm64') continue
      const { file, feed } = update.target(platform, arch)
      let size, sha256
      if (published) {
        const asset = release.assets.find((a) => a.name === file)
        const expected = new URL('v' + version + '/' + file, config.releaseRoot).href
        if (
          !asset ||
          asset.state !== 'uploaded' ||
          asset.browser_download_url !== expected ||
          !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
        )
          throw Error('Unverified GitHub asset ' + file)
        const sidecar = release.assets.find((a) => a.name === file + '.sha256')
        if (
          !sidecar ||
          sidecar.browser_download_url !== expected + '.sha256' ||
          sidecar.digest !==
            'sha256:' +
              createHash('sha256')
                .update(asset.digest.slice(7) + '  ' + file + '\n')
                .digest('hex')
        )
          throw Error('Checksum file disagrees with GitHub ' + file)
        size = asset.size
        sha256 = asset.digest.slice(7)
      } else {
        const path = join('dist', file)
        const hash = createHash('sha256')
        for await (const chunk of createReadStream(path)) hash.update(chunk)
        sha256 = hash.digest('hex')
        size = statSync(path).size
        if (readFileSync(path + '.sha256', 'utf8').trim() !== sha256 + '  ' + file)
          throw Error('Checksum mismatch: ' + file)
      }
      const body = Buffer.from(
        JSON.stringify({
          appId: build.appId,
          kind: 'electron-portable',
          platform,
          arch,
          version,
          file,
          size,
          sha256,
          notes
        })
      )
      const envelope =
        JSON.stringify({
          payload: body.toString('base64'),
          signature: sign(null, body, key).toString('base64')
        }) + '\n'
      if (
        !update.authenticate(config, '0.0.0', envelope, platform, arch) ||
        update.authenticate(config, version, envelope, platform, arch)
      )
        throw Error('Invalid release')
      signed.push({ feed, envelope })
      console.log('Verified', file, size, sha256)
    }
  for (const { feed, envelope } of signed) writeFileSync(join('docs', feed), envelope)
}
