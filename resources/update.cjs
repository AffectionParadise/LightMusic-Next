'use strict'
const fs = require('node:fs')
const { pipeline } = require('node:stream/promises')
const { join, dirname, basename, resolve } = require('node:path')
const { execFile, execFileSync, spawn } = require('node:child_process')
const { createHash, createPublicKey, verify, randomBytes } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const windows = process.platform === 'win32'
const mac = process.platform === 'darwin'
function target(platform = process.platform, arch = process.arch) {
  const system = { win32: 'win', linux: 'linux', darwin: 'mac' }[platform]
  if (!system || !['arm64', 'x64'].includes(arch)) throw Error('Unsupported desktop target')
  const key = system + '-' + arch
  const suffix = key + { win32: '.exe', darwin: '.pkg', linux: '.run' }[platform]
  return {
    key,
    file: 'LightMusic-Next-' + suffix,
    releaseFile: 'LightMusic-Next-' + suffix,
    kind: { win32: 'electron-nsis', darwin: 'electron-pkg', linux: 'electron-run' }[platform],
    feed: 'latest-' + key + '.json'
  }
}
const artifact = target().file
const data = 'LightMusic Data'
const bundle = mac ? 'LightMusic.app' : windows ? '' : 'LightMusic'
const exe = mac ? 'Contents/MacOS/LightMusic' : windows ? 'LightMusic.exe' : 'lightmusic'
const resources = mac ? 'Contents/Resources' : 'resources'
const essential = [
  exe,
  ...(mac ? ['Contents/Info.plist'] : windows ? [] : ['portable.flag']),
  resources + '/app.asar',
  resources + '/assets/folia/LICENSE',
  resources + '/assets/update.cjs'
]
const freshPath = (stage) => join(stage, 'fresh', bundle)
const ack = (dir, nonce) => join(windows ? dir : dirname(dir), '.ready-' + nonce)
const must = (ok, msg) => {
  if (!ok) throw Error(msg)
}
function source(config) {
  const url = new URL(config.url)
  must(
    (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')) &&
      !url.username &&
      !url.password,
    '更新地址不受信任'
  )
  return url
}
function version(s) {
  must(typeof s === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s), '无效版本')
  return s.split('.').reduce((a, b) => a * 1000000n + BigInt(b), 0n)
}
// Identify signed pre-migration releases for the one-time manual upgrade.
// Only authenticate() may return a manifest for download or staging.
function inspectRelease(config, envelope, platform = process.platform, arch = process.arch) {
  const key = createPublicKey(config.publicKey)
  const { payload, signature } = JSON.parse(envelope)
  const body = Buffer.from(payload, 'base64')
  must(
    key.asymmetricKeyType === 'ed25519' && verify(null, body, key, Buffer.from(signature, 'base64')),
    '发布签名无效'
  )
  const m = JSON.parse(body)
  const delivery = target(platform, arch)
  const priorFile =
    ['LightMusic', 'Electron', delivery.key].join('-') + (platform === 'win32' ? '.zip' : '.tar.gz')
  const legacy =
    m.kind === 'electron-portable' &&
    (m.file === priorFile ||
      (platform !== 'win32' && m.file === 'LightMusic-Next-' + delivery.key + '.tar.gz'))
  must(
    m.appId === 'org.lightmusic.desktop.electron' &&
      m.platform === platform &&
      m.arch === arch &&
      (legacy || (m.file === delivery.file && m.kind === delivery.kind)),
    '更新平台或类型不匹配'
  )
  must(
    /^[a-f0-9]{64}$/.test(m.sha256) &&
      Number.isSafeInteger(m.size) &&
      m.size > 0 &&
      m.size < 1024 ** 3 &&
      typeof m.notes === 'string' &&
      m.notes.length <= 8000,
    '发布清单无效'
  )
  must(m.channel === undefined || ['stable', 'preview'].includes(m.channel), '发布清单无效')
  must((m.channel ?? 'stable') === (config.channel ?? 'stable'), '更新通道不匹配')
  must(m.blocks === undefined || (typeof m.blocks === 'string' && /^[a-f0-9]{64}$/.test(m.blocks)), '发布清单无效')
  version(m.version)
  return { manifest: m, legacy }
}
function authenticate(config, current, envelope, platform = process.platform, arch = process.arch) {
  const { manifest, legacy } = inspectRelease(config, envelope, platform, arch)
  if (version(manifest.version) <= version(current)) return null
  must(!legacy, '旧格式发行包不支持自动安装')
  return manifest
}
function asset(config, m) {
  const filename = target(m.platform, m.arch).file
  if (!config.releaseRoot) return new URL(filename, source(config))
  const root = new URL(config.releaseRoot)
  must(
    root.origin === 'https://github.com' &&
      !root.username &&
      !root.password &&
      /^\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+\/releases\/download\/$/.test(root.pathname),
    '无效分发仓库'
  )
  return new URL('v' + m.version + '/' + filename, root)
}
async function request(url, signal, release = false, range) {
  const headers = range ? { Range: range, 'Accept-Encoding': 'identity' } : undefined
  let res = await fetch(url, { redirect: 'manual', signal, headers })
  if (release && [301, 302, 303, 307, 308].includes(res.status)) {
    await res.body?.cancel()
    const target = new URL(res.headers.get('location') || '', url)
    must(
      url.origin === 'https://github.com' &&
        !target.username &&
        !target.password &&
        ['https://release-assets.githubusercontent.com', 'https://objects.githubusercontent.com'].includes(
          target.origin
        ),
      '非法下载重定向'
    )
    res = await fetch(target, { redirect: 'error', signal, headers })
  }
  return res
}
async function read(url, max, receive, ms) {
  const res = await request(url, AbortSignal.timeout(ms))
  if (res.status !== 200 || !res.body) {
    await res.body?.cancel()
    throw Error(res.status === 404 ? '未发布更新清单' : '更新服务器不可用')
  }
  let bytes = 0
  for await (const buf of res.body) {
    bytes += buf.length
    must(bytes <= max, '响应超限')
    await receive(buf)
  }
  return bytes
}
async function check(config, current) {
  const chunks = []
  await read(source(config), 32768, (b) => chunks.push(b), 15000)
  const envelope = Buffer.concat(chunks).toString()
  return { envelope, m: authenticate(config, current, envelope) }
}
function blockFile(feed) {
  return feed.replace(/\.json$/, '.blocks.json')
}
async function download(install, config, current, envelope, progress = () => {}, options = {}) {
  const m = authenticate(config, current, envelope)
  must(m, '已是最新版本')
  const stage = fs.mkdtempSync(join(dirname(install), '.lightmusic-'))
  const target = join(stage, artifact)
  try {
    const url = source(config)
    url.pathname = blockFile(url.pathname)
    await require('./update-transfer.cjs').transfer(target, m, asset(config, m), url, request, progress, options)
    fs.writeFileSync(join(stage, 'manifest.json'), envelope, { flag: 'wx' })
    if (options.cache) await verifyStage(stage, config, current, envelope)
    options.signal?.throwIfAborted()
    return stage
  } catch (error) {
    await fs.promises.unlink(target).catch(() => {})
    await fs.promises.unlink(join(stage, 'manifest.json')).catch(() => {})
    await fs.promises.rmdir(stage).catch(() => {})
    throw error
  }
}
function layout(base) {
  // Electron virtualizes app.asar as a directory, including in the detached
  // ELECTRON_RUN_AS_NODE broker where process.type is undefined.
  const disk = process.versions.electron ? require('original-fs') : fs
  must(
    essential.every((f) => disk.statSync(join(base, f)).isFile()),
    '不完整的 Electron 安装'
  )
}
async function verifyStage(stage, config, current, expected) {
  const zip = join(stage, artifact)
  const record = join(stage, 'manifest.json')
  must(
    fs.lstatSync(stage).isDirectory() &&
      fs.lstatSync(record).isFile() &&
      fs.lstatSync(record).size <= 32768,
    '暂存目录无效'
  )
  const envelope = fs.readFileSync(record, 'utf8')
  must(!expected || expected === envelope, '暂存版本已更改')
  const m = authenticate(config, current, envelope)
  must(m && fs.lstatSync(zip).isFile() && fs.statSync(zip).size === m.size, '无效文件长度或版本')
  const sum = createHash('sha256')
  for await (const b of fs.createReadStream(zip)) sum.update(b)
  must(sum.digest('hex') === m.sha256, '更新包校验失败')
  return m
}
async function extract(stage, config, current, expected) {
  await verifyStage(stage, config, current, expected)
  if (mac) {
    // Expand only the verified product package. Never invoke the privileged installer for an update.
    const expanded = join(stage, 'expanded')
    const fresh = freshPath(stage)
    execFileSync('/usr/sbin/pkgutil', ['--expand-full', join(stage, artifact), expanded], {
      timeout: 240000
    })
    fs.mkdirSync(dirname(fresh))
    fs.renameSync(join(expanded, 'LightMusic.pkg', 'Payload', bundle), fresh)
    return checkBundle(fresh)
  }
  if (!windows) {
    const file = join(stage, artifact)
    const fd = await fs.promises.open(file, 'r')
    const header = Buffer.alloc(16384)
    try {
      await fd.read(header)
    } finally {
      await fd.close()
    }
    const marker = '\n__LIGHTMUSIC_PAYLOAD__\n'
    const index = header.indexOf(marker)
    must(index > 0 && header.subarray(0, 10).toString() === '#!/bin/sh\n', '无效安装程序')
    const payload = 'payload.tar.gz'
    await pipeline(
      fs.createReadStream(file, { start: index + marker.length }),
      fs.createWriteStream(join(stage, payload), { flags: 'wx' })
    )
    try {
      return unpackArchive(stage, payload)
    } finally {
      fs.unlinkSync(join(stage, payload))
    }
  }
  const fresh = freshPath(stage)
  must(!fs.existsSync(fresh), '暂存目录已使用')
  const installer = join(stage, artifact)
  const handle = await fs.promises.open(installer, 'r')
  try {
    const header = Buffer.alloc(2)
    await handle.read(header)
    must(header.toString() === 'MZ', '无效安装程序')
  } finally {
    await handle.close()
  }
  await new Promise((ok, fail) => {
    execFile(
      installer,
      ['/S'],
      {
        cwd: stage,
        timeout: 240000,
        windowsHide: true,
        env: { ...process.env, LIGHTMUSIC_STAGE: '1' }
      },
      (error) => (error ? fail(error) : ok())
    )
  })
  layout(fresh)
  must(!fs.existsSync(join(fresh, 'portable.flag')), '无效安装类型')
  return fresh
}
function unpackArchive(stage, zip = artifact) {
  // Keep the archive name relative for Windows paths containing non-ASCII characters.
  const tar = windows ? join(process.env.SystemRoot, 'System32', 'tar.exe') : '/usr/bin/tar'
  const run = (args) =>
    execFileSync(tar, args, {
      cwd: stage,
      windowsHide: true,
      encoding: 'utf8',
      timeout: 180000,
      maxBuffer: 16 * 1024 ** 2
    })
  const paths = new Set()
  for (let f of run(['-tf', zip]).split(/\r?\n/)) {
    f = f.replace(/^\.\//, '').replace(/\/$/, '')
    if (!f || (bundle && f === bundle)) continue
    if (bundle) {
      must(f.startsWith(bundle + '/'), '无效应用目录')
      f = f.slice(bundle.length + 1)
    }
    must(
      !f.includes('\\') &&
        !f.includes(':') &&
        !f.split('/').some((x) => !x || /[. ]$/.test(x)) &&
        !/^LightMusic Data(\/|$)|\.jar$/i.test(f) &&
        !paths.has(windows ? f.toLowerCase() : f),
      '无效安装路径'
    )
    paths.add(windows ? f.toLowerCase() : f)
  }
  must(
    essential.every((f) => paths.has(windows ? f.toLowerCase() : f)),
    '安装包缺少 Electron 文件'
  )
  must(run(['-tvf', zip]).split(/\r?\n/).every((l) => !l || /^[-d]/.test(l)), '安装包含链接')
  const fresh = freshPath(stage)
  fs.mkdirSync(join(stage, 'fresh'))
  run(['-xf', zip, '-C', 'fresh'])
  return checkBundle(fresh)
}
function checkBundle(fresh) {
  must(fs.lstatSync(fresh).isDirectory(), '无效应用目录')
  layout(fresh)
  if (!windows) {
    fs.accessSync(join(fresh, exe), fs.constants.X_OK)
    const base = fs.realpathSync(fresh)
    for (const item of fs.readdirSync(fresh, { withFileTypes: true, recursive: true })) {
      if (item.isSymbolicLink())
        must(
          mac &&
            join(item.parentPath, item.name).startsWith(fresh + '/Contents/Frameworks/') &&
            !fs.readlinkSync(join(item.parentPath, item.name)).startsWith('/') &&
            fs.realpathSync(join(item.parentPath, item.name)).startsWith(base + '/Contents/Frameworks/'),
          '无效应用链接'
        )
    }
    if (mac)
      execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh], { timeout: 90000 })
  }
  return fresh
}
function validate(install, stage) {
  must(
    dirname(install) === dirname(stage) &&
      /^\.lightmusic-[a-zA-Z0-9]{6}$/.test(basename(stage)) &&
      install !== stage,
    '无效更新目录'
  )
  for (const dir of [install, stage])
    must(!fs.lstatSync(dir).isSymbolicLink() && fs.statSync(dir).isDirectory(), '安装目录不能是链接')
  layout(install)
}
async function move(from, to) {
  must(!fs.existsSync(to), '目标已存在')
  for (let i = 0; ; i++) {
    try {
      return fs.renameSync(from, to)
    } catch (e) {
      if (i >= 24 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e
      await delay(250)
    }
  }
}
async function replace(install, stage, confirm) {
  validate(install, stage)
  const fresh = freshPath(stage),
    old = join(stage, 'previous')
  layout(fresh)
  must(!fs.existsSync(join(fresh, data)), '安装包包含用户数据')
  await move(install, old)
  let live = false,
    carried = false
  try {
    await move(fresh, install)
    live = true
    if (fs.existsSync(join(old, data))) {
      await move(join(old, data), join(install, data))
      carried = true
    }
    must(await confirm(install), '新版本启动失败')
  } catch (error) {
    if (carried) await move(join(install, data), join(old, data))
    if (live) await move(install, join(stage, 'failed'))
    await move(old, install)
    throw error
  }
}
function start(install, nonce) {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  if (nonce) env.LIGHTMUSIC_CONFIRM = nonce
  else env.LIGHTMUSIC_ROLLBACK = '1'
  const child = spawn(join(install, exe), [], {
    cwd: install,
    env,
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  })
  child.on('error', () => {})
  child.unref()
  return child
}
async function confirm(install) {
  const nonce = randomBytes(16).toString('hex')
  const child = start(install, nonce)
  for (let n = 0; n < 180; n++) {
    await delay(250)
    if (!child.pid || child.exitCode !== null) return false
    const marker = ack(install, nonce)
    if (fs.existsSync(marker)) {
      try {
        fs.unlinkSync(marker)
      } catch {}
      return true
    }
  }
  child.kill()
  return false
}
async function prepare(install, stage, config, current, expected) {
  validate(install, stage)
  await extract(stage, config, current, expected)
  const broker = join(stage, 'broker')
  fs.mkdirSync(broker)
  if (windows)
    for (const file of fs.readdirSync(install)) {
      if (file === exe || /\.(dll|bin|dat)$/i.test(file))
        fs.copyFileSync(join(install, file), join(broker, file), fs.constants.COPYFILE_EXCL)
    }
  fs.copyFileSync(__filename, join(broker, 'update.cjs'), fs.constants.COPYFILE_EXCL)
  const child = spawn(
    windows ? join(broker, exe) : join(install, exe),
    [join(broker, 'update.cjs'), install, String(process.pid)],
    {
      cwd: broker,
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    }
  )
  await new Promise((ok, fail) => {
    child.once('spawn', ok)
    child.once('error', fail)
  })
  child.unref()
}
async function broker() {
  const install = resolve(process.argv[2]),
    stage = dirname(__dirname),
    pid = Number(process.argv[3])
  validate(install, stage)
  for (let i = 0; i < 240; i++) {
    try {
      process.kill(pid, 0)
    } catch {
      try {
        await replace(install, stage, confirm)
      } catch (err) {
        if (fs.existsSync(join(install, exe)) && !fs.existsSync(join(stage, 'previous'))) start(install)
        throw err
      }
      return
    }
    await delay(250)
  }
  throw Error('等待退出超时')
}
if (require.main === module)
  broker().catch((e) => {
    fs.writeFileSync(join(__dirname, 'failure.log'), String(e.message))
    process.exitCode = 1
  })
module.exports = {
  target,
  artifact,
  exe,
  bundle,
  essential,
  freshPath,
  ack,
  inspectRelease,
  authenticate,
  check,
  blockFile,
  request,
  download,
  clearCache: dir => require('./update-transfer.cjs').prepareCache(dir),
  verifyStage,
  extract,
  unpackArchive,
  replace,
  prepare,
  asset
}
