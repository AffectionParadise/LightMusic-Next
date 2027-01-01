// 只在 GitHub 托管的一次性机器上运行。启动检查需要真实发行包资料。
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron as electron } from 'playwright'
import update from '../../resources/update.cjs'

process.on('uncaughtExceptionMonitor', (error) => {
  const reason = error.message
    .replace(/https?:\/\/\S+/g, '[URL]')
    .replace(/\s+/g, ' ')
    .slice(0, 550)
  console.error('::error::' + reason.replaceAll('%', '%25'))
})

assert.equal(process.env.GITHUB_ACTIONS, 'true')
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
const require = createRequire(import.meta.url)
const { version } = require('../../package.json')
const { feed, key } = update.target()
assert.equal(key, process.env.BUILD_TARGET)
const config = { ...require('../../resources/update.json') }
config.url = new URL(feed, config.url).href
const expected = readFileSync(join('docs', feed), 'utf8').trim()
// 纯代码推送时可能在首份新版更新源发布前运行此脚本。
if (update.inspectRelease(config, expected).legacy) {
  assert.equal(update.authenticate(config, version, expected), null)
  console.log(key, 'verified the previous signed feed. Awaiting the first new-format release.')
  process.exit(0)
}
const current = update.authenticate(config, '0.0.0', expected)
assert.equal(current.version, version)
if (process.env.PREVIOUS_SHA) assert.match(process.env.PREVIOUS_SHA, /^[a-f0-9]{40}$/)
// 发布标签先于新更新源发布，其中仍是上一份已签名稳定更新源。
const ref = process.env.PREVIOUS_SHA || 'v' + version
const response = await fetch(config.url.replace('/main/', '/' + ref + '/'), {
  redirect: 'error',
  signal: AbortSignal.timeout(30000)
})
assert.equal(response.status, 200)
const previous = await response.text()
const { manifest: before, legacy: manual } = update.inspectRelease(config, previous)
assert.ok(update.authenticate(config, before.version, expected))
console.log(key, 'upgrading', before.version, 'to', version)

const root = mkdtempSync(join(process.env.RUNNER_TEMP, 'lightmusic-'))
const install = join(root, update.bundle || 'LightMusic')
const assets = join(install, process.platform === 'darwin' ? 'Contents/Resources' : 'resources', 'assets')
// 旧客户端固定使用旧包名。先真实首次安装并从该安装发现更新，再对后续版本走完整升级流程。
if (manual) {
  assert.throws(() => update.authenticate(config, '0.0.0', previous), /旧格式/)
  const stage = await update.download(install, config, before.version, expected)
  renameSync(await update.extract(stage, config, before.version, expected), install)
  const installed = require(join(assets, 'update.cjs'))
  const pinned = JSON.parse(readFileSync(join(assets, 'update.json'), 'utf8'))
  pinned.url = new URL(feed, pinned.url).href
  assert.deepEqual(pinned, config)
  await launch(version, {}, async () => {
    for (let attempt = 0; ; attempt++) {
      const live = await installed.check(pinned, version)
      if (live.envelope.trim() === expected) {
        assert.equal(live.m, null)
        break
      }
      if (attempt >= 20) throw Error('The public update feed has not refreshed')
      await delay(15000)
    }
  })
  console.log('PASS', key, 'manual format migration, real download, launch and new feed check')
  process.exit(0)
}
const initial = await update.download(install, config, '0.0.0', previous)
renameSync(await update.extract(initial, config, '0.0.0', previous), install)
const legacy = require(join(assets, 'update.cjs'))
const pinned = JSON.parse(readFileSync(join(assets, 'update.json'), 'utf8'))
pinned.url = new URL(feed, pinned.url).href
assert.deepEqual(pinned, config)
assert.deepEqual(legacy.authenticate(pinned, before.version, expected), current)

// 等待未改写的公开网址同步到 main，再测应用启动计时器。
for (let attempt = 0; ; attempt++) {
  const live = await legacy.check(pinned, before.version)
  if (live.envelope.trim() === expected) break
  if (attempt >= 20) throw Error('The public update feed has not refreshed')
  await delay(15000)
}
const token = randomBytes(16).toString('hex')
async function launch(release, env, test) {
  const app = await electron.launch({
    executablePath: join(install, update.exe),
    args: ['--mute-audio', '--disable-gpu'],
    env: { ...process.env, ...env, LIGHTMUSIC_TEST_WINDOWS: 'hidden' },
    timeout: 45000
  })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('main')
    const info = await app.evaluate(({ app, BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) window.hide()
      return [app.getVersion(), app.getPath('userData'), process.platform, process.arch]
    })
    assert.deepEqual([info[0], ...info.slice(2)], [release, process.platform, process.arch])
    await test(page, info[1])
  } finally {
    await app.close()
  }
}

let profile, stage, envelope
await launch(before.version, {}, async (page, dir) => {
  profile = dir
  writeFileSync(join(profile, 'upgrade-proof'), token, { flag: 'wx' })
  // 旧客户端只在启动 12 秒后读一次主动启用设置。慢速机器的界面可能更晚就绪。先测默认通知，
  // 保存启用状态后另行真实启动。
  const initial = await page.evaluate(() => window.light.initial())
  assert.equal(initial.prefs.autoCheckUpdates, true)
  assert.equal(initial.prefs.autoDownloadUpdates, false)
  for (let attempt = 0; ; attempt++) {
    const message = await page.evaluate(async () => (await window.light.initial()).updateMessage)
    if (/发现新版本|Update available/i.test(message)) {
      assert.ok(message.includes(version))
      break
    }
    if (attempt >= 90 || /失败|failed/i.test(message)) throw Error('No startup notification: ' + message)
    await delay(500)
  }
  assert.equal(existsSync(join(profile, 'pending-update.json')), false)
  const enabled = await page.evaluate(async () => {
    await window.light.send({ type: 'settings', patch: { autoDownloadUpdates: true } })
    const { prefs } = await window.light.initial()
    return prefs.autoCheckUpdates && prefs.autoDownloadUpdates
  })
  assert.equal(enabled, true)
})
console.log('Default startup notification and automatic download opt-in passed')
await launch(before.version, {}, async (page, dir) => {
  assert.equal(resolve(dir), resolve(profile))
  const prefs = await page.evaluate(async () => (await window.light.initial()).prefs)
  assert.equal(prefs.autoCheckUpdates, true)
  assert.equal(prefs.autoDownloadUpdates, true)
  const record = join(profile, 'pending-update.json')
  for (let i = 0; !existsSync(record); i++) {
    const message = await page.evaluate(async () => (await window.light.initial()).updateMessage)
    if (i % 10 === 0) console.log('Startup check', message)
    if (i > 660 || /失败|failed/i.test(message)) throw Error('No verified download: ' + message)
    await delay(1000)
  }
  const pending = JSON.parse(readFileSync(record, 'utf8'))
  assert.match(pending.name, /^\.lightmusic-[a-zA-Z0-9]{6}$/)
  stage = join(root, pending.name)
  envelope = pending.envelope
  assert.equal(envelope.trim(), expected)
  assert.deepEqual(await legacy.verifyStage(stage, pinned, before.version, envelope), current)
})
console.log('Startup discovery, signature, real download and SHA-256 passed', current.sha256)
await legacy.extract(stage, pinned, before.version, envelope)
await legacy.replace(install, stage, async () => {
  await launch(version, { LIGHTMUSIC_CONFIRM: token }, async (page, dir) => {
    assert.equal(resolve(dir), resolve(profile))
    assert.equal(readFileSync(join(dir, 'upgrade-proof'), 'utf8'), token)
    const state = await page.evaluate(() => window.light.initial())
    assert.equal(state.prefs.autoDownloadUpdates, true)
    // 每次轮询等待 IPC 完成，waitForFunction 会把 Promise 对象本身视为真。
    for (let attempt = 0; ; attempt++) {
      const message = await page.evaluate(async () => (await window.light.initial()).updateMessage)
      // 启动确认也会在定时检查前显示版本。
      if (/已经是最新版本|Up to date|失败|failed/i.test(message) || attempt >= 90) {
        assert.match(message, /已经是最新版本|Up to date/)
        assert.ok(message.includes(version))
        console.log(message)
        break
      }
      await delay(500)
    }
  })
  return readFileSync(legacy.ack(install, token), 'utf8') === version
})
console.log('PASS', key, 'startup update, replacement, data, acknowledgement and second check')
