import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { zipSync } from 'fflate'
import update from '../../resources/update.cjs'
const root = mkdtempSync(join(tmpdir(), '升级 验证-'))
const install = join(root, '轻音')
const version = '0.2.0'
const paths = [
  'LightMusic.exe',
  'resources/app.asar',
  'resources/assets/folia/LICENSE',
  'resources/assets/update.cjs',
  'portable.flag'
]
for (const f of [...paths, 'LightMusic Data/library.json']) {
  const file = join(install, f)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, 'original')
}
const make = (files) => Buffer.from(zipSync(Object.fromEntries(files.map((f) => [f, Buffer.from('new')]))))
const archive = make(paths)
let body = archive
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
function manifest(extra = {}) {
  const data = Buffer.from(
    JSON.stringify({
      appId: 'org.lightmusic.desktop.electron',
      kind: 'electron-nsis',
      platform: 'win32',
      arch: 'x64',
      version: '0.3.0',
      notes: 'test',
      file: 'LightMusic-Next-win-x64.exe',
      sha256: createHash('sha256').update(body).digest('hex'),
      size: body.length,
      ...extra
    })
  )
  return JSON.stringify({
    payload: data.toString('base64'),
    signature: sign(null, data, privateKey).toString('base64')
  })
}
const server = createServer((req, res) => res.end(req.url === '/latest' ? manifest() : body))
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const config = {
  url: 'http://127.0.0.1:' + server.address().port + '/latest',
  publicKey: publicKey.export({ format: 'pem', type: 'spki' })
}
const current = () => readFileSync(join(install, 'LightMusic.exe'), 'utf8')
const profile = () => readFileSync(join(install, 'LightMusic Data/library.json'), 'utf8')
try {
  const { m, envelope } = await update.check(config, version)
  assert.equal(m.version, '0.3.0')
  const feed = JSON.parse(readFileSync(new URL('../../resources/update.json', import.meta.url), 'utf8'))
  assert.equal(
    update.asset(feed, m).href,
    'https://github.com/AffectionParadise/LightMusic-Next/releases/download/v0.3.0/' + m.file
  )
  assert.throws(() =>
    update.asset({ releaseRoot: 'https://github.com.example.org/x/y/releases/download/' }, m)
  )
  const originalFetch = globalThis.fetch
  try {
    const seen = []
    globalThis.fetch = async (url) => {
      seen.push(new URL(url).origin)
      return seen.length === 1
        ? Response.redirect('https://release-assets.githubusercontent.com/test')
        : new Response(archive)
    }
    let percent = 0
    const local = await update.download(
      install,
      { ...config, releaseRoot: feed.releaseRoot },
      version,
      envelope,
      (p) => (percent = p)
    )
    assert.equal(percent, 100)
    assert.deepEqual(seen, ['https://github.com', 'https://release-assets.githubusercontent.com'])
    assert.equal((await update.verifyStage(local, config, version, envelope)).version, m.version)
    await assert.rejects(
      update.verifyStage(local, config, version, manifest({ version: '0.4.0' })),
      /暂存版本/
    )
    globalThis.fetch = async () => Response.redirect('https://example.org/?next=github.com')
    await assert.rejects(
      update.download(install, { ...config, releaseRoot: feed.releaseRoot }, version, envelope),
      /重定向/
    )
    await assert.rejects(update.check(config, version), /不可用/)
    console.log('PASS release URL, allowed GitHub redirect, rejected redirect, signed stage and progress')
  } finally {
    globalThis.fetch = originalFetch
  }
  assert.equal(update.authenticate(config, '1.0.0', envelope), null)
  const legacy = manifest({
    file: ['LightMusic', 'Electron', 'win-x64.zip'].join('-'),
    kind: 'electron-portable'
  })
  for (const platform of ['linux', 'darwin']) {
    for (const arch of ['x64', 'arm64']) {
      const { key, file, kind } = update.target(platform, arch)
      const previous = manifest({ platform, arch, file: 'LightMusic-Next-' + key + '.tar.gz', kind: 'electron-portable' })
      assert.equal(update.inspectRelease(config, previous, platform, arch).legacy, true)
      assert.throws(() => update.authenticate(config, version, previous, platform, arch), /旧格式/)
      const valid = manifest({ platform, arch, file, kind })
      assert.equal(update.authenticate(config, version, valid, platform, arch).file, file)
      assert.throws(() => update.authenticate(config, version, manifest({ platform, arch, file, kind: 'electron-portable' }), platform, arch), /类型/)
    }
  }
  assert.equal(update.inspectRelease(config, legacy).legacy, true)
  assert.equal(update.authenticate(config, '0.3.0', legacy), null)
  assert.throws(() => update.authenticate(config, version, legacy), /旧格式/)
  for (const patch of [
    { kind: 'java' },
    { kind: 'electron-portable' },
    { file: 'LightMusic-Next-win-x64.zip' },
    { arch: 'arm64' },
    { platform: 'linux' },
    { file: '../file.zip' },
    { version: '0.3.x' }
  ])
    assert.throws(() => update.authenticate(config, version, manifest(patch)))
  assert.throws(() =>
    update.authenticate(
      config,
      version,
      JSON.stringify({
        ...JSON.parse(envelope),
        payload: JSON.parse(manifest({ notes: 'tamper' })).payload
      })
    )
  )
  body = Buffer.alloc(archive.length)
  await assert.rejects(update.download(install, config, version, envelope), /校验/)
  for (const files of [['Java.jar'], [...paths, '../escape'], [...paths, 'LightMusic Data/library.json']]) {
    body = make(files)
    const stage = await update.download(install, config, version, manifest())
    await assert.rejects(update.extract(stage, config, version), /无效安装程序/)
    assert.throws(() => update.unpackArchive(stage))
    assert.ok(!existsSync(join(root, 'escape')))
  }
  body = archive
  const download = () => update.download(install, config, version, envelope)
  const bad = await download()
  writeFileSync(join(bad, m.file), Buffer.alloc(body.length))
  await assert.rejects(update.extract(bad, config, version), /校验/)
  assert.equal(current(), 'original')
  console.log(
    'PASS local Ed25519 source, type, arch, version, traversal, invalid signature and two integrity checks'
  )
  const staged = async () => {
    const s = await download()
    await update.verifyStage(s, config, version, envelope)
    update.unpackArchive(s)
    return s
  }
  await assert.rejects(
    update.replace(install, await staged(), async () => false),
    /启动失败/
  )
  assert.equal(current(), 'original')
  assert.equal(profile(), 'original')
  const success = await staged()
  await update.replace(install, success, async () => current() === 'new' && profile() === 'original')
  assert.equal(current(), 'new')
  assert.equal(profile(), 'original')
  assert.equal(readFileSync(join(success, 'previous', 'LightMusic.exe'), 'utf8'), 'original')
  console.log('PASS failed boot rollback, verified replacement and profile preservation')
} finally {
  server.close()
}
