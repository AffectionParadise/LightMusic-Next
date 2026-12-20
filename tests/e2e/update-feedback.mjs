// The default test uses the dev build. --packaged runs a disposable Windows
// build against a loopback feed. --live only checks the configured release feed.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { once } from 'node:events'
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import update from '../../resources/update.cjs'

const live = process.argv.includes('--live')
const packaged = live || process.argv.includes('--packaged')
const base = realpathSync(tmpdir())
const root = mkdtempSync(join(base, 'lightmusic-update-menu-'))
const profile = join(root, 'profile')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
delete env.LIGHTMUSIC_CONFIRM
delete env.LIGHTMUSIC_ROLLBACK
const record = join(profile, 'pending-update.json')
let app, server
const bytes = Buffer.alloc(65536, 42)
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const delivery = update.target()
const manifest = (version, notes, channel) => {
  const data = Buffer.from(
    JSON.stringify({
      appId: 'org.lightmusic.desktop.electron',
      platform: process.platform,
      arch: process.arch,
      kind: delivery.kind,
      file: delivery.file,
      version,
      channel,
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      notes:
        notes ??
        [
          '# LightMusic-Next ' + version,
          '## 本次更新',
          '### 播放体验',
          '- **播放队列** 保留歌曲顺序。',
          '- 使用 `Ctrl+K` 打开命令面板。',
          '',
          '[查看逐条提交说明](https://github.com/AffectionParadise/LightMusic-Next/releases/tag/v' +
            version +
            ')',
          '',
          '## 安装与升级',
          '> 请先备份曲库和设置。',
          '',
          '1. 下载更新',
          '2. 重启并安装',
          '',
          '说明'.repeat(280),
          '',
          '[外部网站](https://example.org/) ![图片](https://example.org/cover.png)',
          '',
          '<img src=x onerror="alert(1)">'
        ].join('\n')
    })
  )
  return JSON.stringify({
    payload: data.toString('base64'),
    signature: sign(null, data, privateKey).toString('base64')
  })
}
let checks = 0,
  downloads = 0,
  resumed = 0,
  preview,
  releaseCheck,
  releaseDownload,
  response,
  hold = false,
  badFile = false
async function localFeed(path) {
  server = createServer((req, res) => {
    if (req.url === '/' + delivery.feed) {
      checks++
      const reply = () => (response ? res.end(response) : res.writeHead(503).end())
      if (hold) releaseCheck = reply
      else reply()
    } else if (req.url === '/' + delivery.feed.replace('latest-', 'preview-')) {
      if (preview) res.end(preview)
      else res.writeHead(404).end()
    } else if (req.url === '/' + delivery.file) {
      downloads++
      if (req.headers.range) {
        assert.equal(req.headers.range, 'bytes=32768-65535')
        resumed++
        res.writeHead(206, { 'Content-Range': 'bytes 32768-65535/65536' })
        return res.end(bytes.subarray(32768))
      }
      setTimeout(() => res.write(bytes.subarray(0, bytes.length / 2)), 350)
      releaseDownload = () =>
        res.end(badFile ? Buffer.alloc(bytes.length / 2) : bytes.subarray(bytes.length / 2))
    } else res.writeHead(404).end()
  })
  await new Promise((ok, fail) => server.on('error', fail).listen(0, '127.0.0.1', ok))
  writeFileSync(
    path,
    JSON.stringify({
      url: 'http://127.0.0.1:' + server.address().port + '/' + delivery.feed,
      publicKey: publicKey.export({ format: 'pem', type: 'spki' })
    })
  )
}
try {
  let executablePath
  if (packaged) {
    assert.equal(process.platform, 'win32')
    assert.ok(process.env.PACKAGED_EXE, 'Set PACKAGED_EXE to win-unpacked/LightMusic.exe')
    const source = dirname(realpathSync(process.env.PACKAGED_EXE))
    assert.ok(source.endsWith('win-unpacked'), 'Use a separate unpacked build')
    const copy = join(root, 'app')
    cpSync(source, copy, { recursive: true })
    executablePath = join(copy, 'LightMusic.exe')
    const config = join(copy, 'resources/assets/update.json')
    if (live)
      assert.deepEqual(JSON.parse(readFileSync(config)), JSON.parse(readFileSync('resources/update.json')))
    else {
      await localFeed(config)
      env.LIGHTMUSIC_CONFIRM = randomBytes(16).toString('hex')
    }
  }
  app = await electron.launch({
    executablePath,
    args: [...(packaged ? [] : [resolve('.')]), '--mute-audio', '--disable-audio-output'],
    env
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(9000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  const meta = await app.evaluate(({ app }) => ({ packaged: app.isPackaged, version: app.getVersion() }))
  assert.equal(meta.packaged, packaged)
  const read = () => w.evaluate(() => window.light.initial())
  const button = (name, parent = w) => parent.getByRole('button', { name, exact: true })
  const toast = w.locator('.toast[data-update]:visible')
  const prompt = w.locator('dialog.decision[open]')
  const check = async (en = false) => {
    await button(en ? 'Main menu' : '主菜单').click()
    await w.getByRole('menuitem', { name: en ? 'Check for updates' : '检查更新', exact: true }).click()
    await w.locator('.main-menu:visible').waitFor({ state: 'hidden' })
  }
  const notice = async (kind, text) => {
    const item = toast.filter({ hasText: text })
    await item.waitFor().catch(async (error) => {
      const state = await read()
      console.log('Expected', kind, text, 'received', state.updateFeedback?.kind, state.updateMessage)
      throw error
    })
    assert.equal(await item.getAttribute('data-kind'), kind)
    assert.equal(await item.getAttribute('role'), 'status')
    assert.equal(await item.locator('.toast-message').innerText(), (await read()).updateMessage)
    const feedback = (await read()).updateFeedback
    assert.equal(
      await item.getByRole('button').count(),
      kind === 'error' || feedback.interrupted || feedback.reminder || feedback.percent != null ? 1 : 0
    )
    assert.ok(
      await item.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.left >= 0 &&
          r.top >= 0 &&
          r.right <= innerWidth &&
          r.bottom <= innerHeight &&
          el.scrollWidth <= el.clientWidth + 1
        )
      })
    )
  }
  const settings = async (patch) =>
    w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const about = async () => {
    await button('设置').click()
    await w.locator('.pref-grid nav').getByText('关于', { exact: true }).click()
    await w.locator('.about-music').waitFor()
  }
  const inAbout = w.locator('#update-status')
  await button('主菜单').waitFor()
  await settings({ reduce: true, language: 'zh', followOS: false })
  if (env.LIGHTMUSIC_CONFIRM) {
    await notice('success', '已启动新版 LightMusic ' + meta.version)
    const marker = update.ack(dirname(executablePath), env.LIGHTMUSIC_CONFIRM)
    assert.equal(readFileSync(marker, 'utf8'), meta.version)
    delete env.LIGHTMUSIC_CONFIRM
  }
  await check()
  if (!packaged) {
    await notice('info', '仅支持正式分发版本更新')
    assert.equal(await w.evaluate(() => document.activeElement.getAttribute('aria-label')), '主菜单')
    await toast.waitFor({ state: 'hidden' })
    await check()
    await notice('info', '仅支持正式分发版本更新')
    await about()
    await button('检查更新').click()
    await inAbout.filter({ hasText: '仅支持正式分发版本更新' }).waitFor()
    await w.locator('.update-status[data-kind=info] time[datetime]').waitFor()
    await app.evaluate(() => {
      const real = globalThis.fetch
      let count = 0
      globalThis.fetch = async (url, options) => {
        if (
          !String(url).startsWith(
            'https://api.github.com/repos/AffectionParadise/LightMusic-Next/releases?'
          )
        )
          return real(url, options)
        if (++count === 1) return new Response('', { status: 503 })
        if (count === 2) return Response.json([])
        return Response.json([
          { tag_name: 'v2.0.0', body: '## 预览日志', prerelease: true },
          { tag_name: 'v1.0.0', body: '## 历史日志\n- **曲库**' }
        ])
      }
    })
    await button('历史版本与更新日志').click()
    const history = w.locator('.update-history')
    await history.getByText('无法读取历史版本，请检查网络。').waitFor()
    await button('重试', history).click()
    await history.getByText('暂无历史版本').waitFor()
    await button('重试', history).click()
    await history.getByRole('heading', { name: '预览日志' }).waitFor()
    await history.locator('select').selectOption('1')
    await history.locator('strong').filter({ hasText: '曲库' }).waitFor()
    await button('收起更新日志').click()
    await history.waitFor({ state: 'detached' })
    assert.equal(await toast.count(), 0)
    await w.keyboard.press('Escape')
    await w.locator('.about-music').waitFor({ state: 'detached' })
    await settings({ language: 'en' })
    await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
    const palette = w.locator('dialog.command-palette')
    await palette.getByRole('combobox').fill('Check for updates')
    await palette.locator('[data-command="updates"]').click()
    await notice('info', 'Packaged releases only')
    console.log('PASS dev, repeated same response, focus, about and English palette')
  } else if (live) {
    await w
      .locator('dialog.decision[open], .toast[data-update]:not([data-kind=loading])')
      .first()
      .waitFor({ timeout: 18000 })
    const s = await read()
    console.log('Release feed', meta.version, s.updateFeedback?.kind, s.updateMessage)
    assert.notEqual(s.updateFeedback.kind, 'error', s.updateMessage)
    if (s.updateFeedback.kind === 'prompt') {
      await button('稍后', prompt).click()
      await notice('info', '暂缓下载')
    } else await notice('success', '已经是最新版本')
    assert.equal(existsSync(record), false)
  } else {
    await notice('error', '无法连接更新服务')
    const win = await app.browserWindow(w)
    await win.evaluate((win) => win.setContentSize(690, 490))
    await win.dispose()
    hold = true
    response = manifest(meta.version)
    await button('重试', toast).click()
    await notice('loading', '正在检查更新')
    assert.equal(await toast.getByRole('progressbar').getAttribute('aria-valuenow'), null)
    await check()
    await w.waitForTimeout(3700)
    await notice('loading', '正在检查更新')
    assert.equal(checks, 2)
    releaseCheck()
    hold = false
    await notice('success', '已经是最新版本 · ' + meta.version)
    assert.equal(await toast.getByRole('progressbar').count(), 0)
    console.log('PASS failure, retry, slow response, duplicate requests, current version')
    const next = String(Number(meta.version.split('.')[0]) + 1) + '.0.0'
    response = manifest(next)
    await check()
    await button('下载更新', prompt).waitFor()
    assert.ok((await prompt.innerText()).includes(meta.version + ' → ' + next))
    await prompt.locator('.release-title').filter({ hasText: '64.0 KiB' }).waitFor()
    const notes = prompt.getByRole('article', { name: '更新说明' })
    await notes.getByRole('heading', { name: '本次更新' }).waitFor()
    assert.equal(await notes.locator('strong').innerText(), '播放队列')
    assert.equal(await notes.locator('code').innerText(), 'Ctrl+K')
    assert.equal(await notes.locator('li').count(), 4)
    assert.equal(await notes.locator('img,script,iframe,a').count(), 0)
    assert.equal(await notes.getByRole('link').count(), 1)
    assert.equal(await button('稍后', prompt).evaluate((el) => el === document.activeElement), true)
    await app.evaluate(({ shell }) => {
      shell.openExternal = async (url) => {
        globalThis.openedRelease = url
      }
    })
    await notes.getByRole('link', { name: '查看逐条提交说明' }).click()
    await w.waitForFunction(() => document.activeElement?.getAttribute('role') === 'link')
    assert.equal(
      await app.evaluate(() => globalThis.openedRelease),
      'https://github.com/AffectionParadise/LightMusic-Next/releases/tag/v' + next
    )
    await notes.press('End')
    await w.waitForFunction(() => document.querySelector('.release-notes')?.scrollTop > 0)
    assert.ok(await notes.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    assert.ok(
      await button('下载更新', prompt).evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight)
    )
    assert.equal(await toast.count(), 0)
    await w.keyboard.press('Escape')
    await notice('info', '暂缓下载')
    assert.equal(downloads, 0)
    await about()
    await w.locator('.about-updates [data-value=preview]').click()
    await button('检查更新').click()
    await button('稍后', prompt).click()
    await inAbout.filter({ hasText: '暂缓下载' }).waitFor()
    const candidate = '9.0.0'
    preview = manifest(candidate, '## 测试版变更', 'preview')
    await button('检查更新').click()
    await prompt.getByRole('heading', { name: '测试版变更' }).waitFor()
    await button('跳过此版本', prompt).click()
    await inAbout.filter({ hasText: '已跳过此版本' }).waitFor()
    assert.equal((await read()).prefs.updateReminder, 'preview:' + candidate + ':0')
    await button('检查更新').click()
    await button('明天提醒', prompt).click()
    await inAbout.filter({ hasText: '24 小时' }).waitFor()
    assert.ok(Number((await read()).prefs.updateReminder.split(':').at(-1)) > Date.now())
    await button('恢复提醒').click()
    await button('恢复提醒').waitFor({ state: 'hidden' })
    assert.equal((await read()).prefs.updateReminder, '')
    await w.locator('.about-updates [data-value=stable]').click()
    await w.keyboard.press('Escape')
    await w.locator('.about-music').waitFor({ state: 'detached' })
    console.log('PASS preview selection, missing channel fallback, skip, manual override and deferral')
    const beforeReminder = checks
    await settings({ autoCheckUpdates: false, updateReminder: 'stable:' + next + ':' + (Date.now() + 600) })
    await notice('info', '更新提醒')
    assert.equal(checks, beforeReminder)
    assert.equal((await read()).prefs.updateReminder, '')
    await button('检查更新', toast).click()
    await button('稍后', prompt).click()
    await notice('info', '暂缓下载')
    await settings({ language: 'en', appearanceMode: 'light' })
    response = manifest(next, '')
    await check(true)
    await button('Download', prompt).waitFor()
    assert.equal(await prompt.getByRole('article').count(), 0)
    assert.match(await prompt.innerText(), /After the download is verified/)
    await button('Later', prompt).click()
    await notice('info', 'Download postponed')
    await settings({ language: 'zh' })
    response = manifest(next)
    badFile = true
    await check()
    await button('下载更新', prompt).click()
    await notice('loading', '50%')
    assert.equal(await toast.getByRole('progressbar').getAttribute('aria-valuenow'), '50')
    releaseDownload()
    await notice('error', '更新包校验失败')
    assert.equal(existsSync(record), false)
    badFile = false
    await check()
    await button('下载更新', prompt).click()
    await notice('loading', '50%')
    assert.match(await toast.locator('.update-speed').innerText(), /\/s.*约剩/)
    await button('取消下载', toast).click()
    await notice('info', '已取消下载')
    assert.equal(existsSync(record), false)
    await button('继续下载', toast).click()
    await button('下载更新', prompt).click()
    await button('稍后安装', prompt).waitFor()
    assert.equal(resumed, 1)
    assert.match(await prompt.innerText(), /更新包已通过校验/)
    await notes.locator('blockquote').waitFor()
    await button('稍后安装', prompt).click()
    await notice('success', '再次检查更新可继续安装')
    assert.equal(downloads, 3)
    await check()
    await button('重启并安装', prompt).waitFor()
    assert.equal(downloads, 3)
    // Force a verification failure before extraction. Never run a downloaded executable.
    const { name } = JSON.parse(readFileSync(record, 'utf8'))
    assert.match(name, /^\.lightmusic-[a-zA-Z0-9]{6}$/)
    writeFileSync(join(root, name, delivery.file), Buffer.alloc(bytes.length))
    await button('重启并安装', prompt).click()
    await notice('error', '更新包校验失败')
    // The detached Electron broker has a different filesystem context. It too
    // must accept the real app.asar and reach the damaged package check.
    execFileSync(
      executablePath,
      [
        '-e',
        `
      const assert = require('node:assert/strict')
      const api = require('./resources/assets/update.cjs')
      const config = require('./resources/assets/update.json')
      assert.rejects(api.prepare(process.cwd(), process.argv[1], config, process.argv[2]),
        /更新包校验失败/).catch((error) => { console.error(error); process.exitCode = 1 })
    `,
        join(root, name),
        meta.version
      ],
      {
        cwd: dirname(executablePath),
        env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
        windowsHide: true
      }
    )
    assert.equal(existsSync(join(root, name, 'broker')), false)
    console.log('PASS defer, progress, verification failure, verified reuse, installation recheck')
    const bad = JSON.parse(response)
    bad.signature = Buffer.alloc(64).toString('base64')
    response = JSON.stringify(bad)
    await about()
    const aboutButton = button('检查更新')
    await button('清理更新缓存').click()
    await inAbout.filter({ hasText: '更新缓存已清理' }).waitFor()
    assert.equal(existsSync(join(profile, 'update-cache', 'base.bin')), false)
    assert.equal(existsSync(record), true)
    hold = true
    await Promise.all([once(server, 'request', { signal: AbortSignal.timeout(9000) }), aboutButton.click()])
    await inAbout.filter({ hasText: '正在检查更新' }).waitFor()
    await w.locator('.update-status').getByRole('progressbar').waitFor()
    assert.equal(await aboutButton.getAttribute('aria-disabled'), 'true')
    assert.equal(await toast.count(), 0)
    await w.keyboard.press('Escape')
    await w.locator('.about-music').waitFor({ state: 'detached' })
    await notice('loading', '正在检查更新')
    await about()
    await inAbout.filter({ hasText: '正在检查更新' }).waitFor()
    assert.equal(await toast.count(), 0)
    releaseCheck()
    hold = false
    await inAbout.filter({ hasText: '发布签名无效' }).waitFor()
    await w.locator('.update-status[data-kind=error] time[datetime]').waitFor()
    assert.equal(await w.locator('.update-status').getByRole('progressbar').count(), 0)
    assert.equal(await toast.count(), 0)
    assert.equal(await aboutButton.getAttribute('aria-disabled'), 'false')
    await w.keyboard.press('Escape')
    await w.locator('.about-music').waitFor({ state: 'detached' })
    await settings({ language: 'en', appearanceMode: 'dark' })
    await check(true)
    await notice('error', 'Invalid release signature')
    assert.doesNotMatch(await toast.innerText(), /[\u4e00-\u9fff]|https?:|127\.0\.0\.1/)
    console.log('PASS About status without duplicate notification and narrow English failure')
    await app.close()
    app = await electron.launch({
      executablePath,
      args: ['--mute-audio', '--disable-audio-output'],
      env: { ...env, LIGHTMUSIC_ROLLBACK: '1' }
    })
    const restored = await app.firstWindow()
    await restored
      .locator('.toast[data-update][data-kind=error]')
      .filter({
        hasText: 'Update failed. Still using LightMusic ' + meta.version
      })
      .waitFor()
    console.log('PASS simulated restart acknowledgement and rollback notices')
  }
  assert.deepEqual(errors, [])
} finally {
  server?.closeAllConnections()
  server?.close()
  await app?.close()
  if (dirname(root) === base && realpathSync(root) === root)
    rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
