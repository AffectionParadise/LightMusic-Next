'use strict'
const fs = require('node:fs')
const { join, dirname, basename, resolve } = require('node:path')
const { execFileSync, spawn } = require('node:child_process')
const { createHash, createPublicKey, verify, randomBytes } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const artifact = 'LightMusic-Electron-win-x64.zip'
const data = 'LightMusic Data'
const exe = 'LightMusic.exe'
const essential = [
  exe,
  'portable.flag',
  'resources/app.asar',
  'resources/assets/folia/LICENSE',
  'resources/assets/update.cjs'
]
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
function authenticate(config, current, envelope) {
  const key = createPublicKey(config.publicKey)
  const { payload, signature } = JSON.parse(envelope)
  const body = Buffer.from(payload, 'base64')
  must(
    key.asymmetricKeyType === 'ed25519' && verify(null, body, key, Buffer.from(signature, 'base64')),
    '发布签名无效'
  )
  const m = JSON.parse(body)
  must(
    m.appId === 'org.lightmusic.desktop.electron' &&
      m.kind === 'electron-portable' &&
      m.platform === process.platform &&
      m.arch === process.arch &&
      m.file === artifact,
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
  return version(m.version) > version(current) ? m : null
}
async function read(url, max, receive, ms) {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(ms) })
  must(res.status === 200 && res.body, '更新服务器不可用')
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
async function download(install, config, current, envelope) {
  const m = authenticate(config, current, envelope)
  must(m, '已是最新版本')
  const stage = fs.mkdtempSync(join(dirname(install), '.lightmusic-'))
  const file = await fs.promises.open(join(stage, artifact), 'wx')
  const sum = createHash('sha256')
  try {
    const bytes = await read(
      new URL(artifact, source(config)),
      m.size,
      async (b) => {
        sum.update(b)
        await file.writeFile(b)
      },
      300000
    )
    must(bytes === m.size && sum.digest('hex') === m.sha256, '更新包校验失败')
    await file.sync()
  } finally {
    await file.close()
  }
  fs.writeFileSync(join(stage, 'manifest.json'), envelope, { flag: 'wx' })
  return stage
}
function layout(base) {
  must(
    essential.every((f) => fs.statSync(join(base, f)).isFile()),
    '不完整的 Electron 安装'
  )
}
async function extract(stage, config, current) {
  const zip = join(stage, artifact)
  const m = authenticate(config, current, fs.readFileSync(join(stage, 'manifest.json'), 'utf8'))
  must(m && fs.statSync(zip).size === m.size, '无效文件长度或版本')
  const sum = createHash('sha256')
  for await (const b of fs.createReadStream(zip)) sum.update(b)
  must(sum.digest('hex') === m.sha256, '更新包校验失败')
  const tar = join(process.env.SystemRoot, 'System32', 'tar.exe')
  const run = (args) =>
    execFileSync(tar, args, {
      windowsHide: true,
      encoding: 'utf8',
      timeout: 180000,
      maxBuffer: 16 * 1024 ** 2
    })
  const paths = new Set()
  for (let f of run(['-tf', zip]).split(/\r?\n/)) {
    f = f.replace(/^\.\//, '').replace(/\/$/, '')
    if (!f) continue
    must(
      !f.includes('\\') &&
        !f.includes(':') &&
        !f.split('/').some((x) => !x || /[. ]$/.test(x)) &&
        !/^LightMusic Data(\/|$)|\.jar$/i.test(f) &&
        !paths.has(f.toLowerCase()),
      '无效安装路径'
    )
    paths.add(f.toLowerCase())
  }
  must(
    essential.every((f) => paths.has(f.toLowerCase())),
    '安装包缺少 Electron 文件'
  )
  must(
    run(['-tvf', zip])
      .split(/\r?\n/)
      .every((l) => !l || /^[-d]/.test(l)),
    '安装包含链接'
  )
  const fresh = join(stage, 'fresh')
  fs.mkdirSync(fresh)
  run(['-xf', zip, '-C', fresh])
  layout(fresh)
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
  const fresh = join(stage, 'fresh'),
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
    if (fs.existsSync(join(install, '.ready-' + nonce))) return true
  }
  child.kill()
  return false
}
async function prepare(install, stage, config, current) {
  validate(install, stage)
  await extract(stage, config, current)
  const broker = join(stage, 'broker')
  fs.mkdirSync(broker)
  for (const file of fs.readdirSync(install)) {
    if (file === exe || /\.(dll|bin|dat)$/i.test(file))
      fs.copyFileSync(join(install, file), join(broker, file), fs.constants.COPYFILE_EXCL)
  }
  fs.copyFileSync(__filename, join(broker, 'update.cjs'), fs.constants.COPYFILE_EXCL)
  const child = spawn(join(broker, exe), [join(broker, 'update.cjs'), install, String(process.pid)], {
    cwd: broker,
    windowsHide: true,
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  })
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
module.exports = { authenticate, check, download, extract, replace, prepare }
