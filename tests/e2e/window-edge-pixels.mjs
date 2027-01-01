// 仅在本地 Windows 桌面显式运行。使用独立资料、离线登录页和本机 OBS 端口。
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { release } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron as electron } from 'playwright'
import { sample } from '../helpers/hls-sample.mjs'
import { waitForMiniReady } from '../helpers/mini-ready.mjs'
import { scaleArgs } from '../helpers/window-motion-model.mjs'
import { temporaryProfile } from '../helpers/electron-session.mjs'

assert.equal(process.platform, 'win32', '需要 Windows 本地桌面')
const pipMode = Number(release().split('.')[2]) < 22000 ? 'flat' : 'system'
assert(process.argv.includes('--desktop-pixels'), 'Supply --desktop-pixels on a local desktop')
const { checkWindowPixels, frameOrigin } = await import('../helpers/window-edge-pixels.mjs')
const { checkPendingClip } = await import('../helpers/window-region.mjs')
const only = process.argv.find((v) => v.startsWith('--only='))?.slice(7)
const failures = []
let runs = 0
async function run(name, scenario) {
  if (only && name !== only) return
  runs++
  await using profile = await temporaryProfile('lm-edges-')
  const prefs = {
    language: 'zh', playerMaterial: name === 'alpha' ? 'transparent' : 'follow',
    material: 'none', shadow: true, mainTop: name === 'alpha', autoCheckUpdates: false, onlineLyrics: false,
    hotSearch: false, suggest: false, autoResume: false, reduce: true,
    miniWidth: 461, miniHide: false, miniEdge: 'free', deskSize: 32, deskMode: 'next',
    deskBackground: 'soft', deskSimulate: true, lock: false, videoHideMs: 0, videoMode: 'repeat'
  }
  const lists = [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }]
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({ version: 1, data: {}, lists, prefs }))
  const env = {
    ...process.env, LIGHTMUSIC_PROFILE: profile.path,
    LIGHTMUSIC_TEST_WINDOWS: name === 'wallpaper' ? 'hidden' : 'visible'
  }
  delete env.ELECTRON_RUN_AS_NODE
  const args = [resolve('.'), '--mute-audio', '--disable-audio-output', ...scaleArgs(env.LIGHTMUSIC_WINDOW_AUDIT)]
  const app = await electron.launch({ env, args })
  try {
    const main = await app.firstWindow()
    await main.locator('main').waitFor()
    assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseHighContrastColors), false)
    if (name === 'tray' || name === 'island') {
      // 只测绘制。避免后台启动时 Windows 拒绝焦点，导致原生菜单在取样前正常失焦关闭。
      await app.evaluate(({ app }) => {
        app.on('browser-window-created', (_, win) => win.setFocusable(false))
      })
    }
    const send = (cmd) => main.evaluate((c) => window.light.send(c), cmd)
    const patch = (patch) => send({ type: 'settings', patch })
    async function open(action, selector) {
      const [page] = await Promise.all([app.waitForEvent('window', { timeout: 10000 }), action()])
      page.setDefaultTimeout(8000)
      await page.locator(selector).first().waitFor()
      return page
    }
    async function check(page, label, mode = 'alpha') {
      try {
        await delay(450)
        await checkWindowPixels(app, page, label, mode)
      } catch (error) {
        failures.push(label)
        console.error('FAIL', label, error.message)
      }
    }
    await scenario({ app, main, send, patch, open, check, dir: profile.path })
  } catch (error) {
    failures.push(name)
    console.error('FAIL', name, error)
  } finally {
    await app.close()
  }
}

await run('pip', async ({ app, main, dir, send, patch, open, check }) => {
  sample(dir)
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, join(dir, 'sample.mp4'))
  assert.match(await send({ type: 'files' }), /已添加/)
  // 行中心在高缩放下可能是歌手等独立按钮。通过行自身的键盘入口播放，再确认视频确实在推进。
  await main.locator('[data-track="sample"]').press('Enter')
  await main.waitForFunction(() => document.querySelector('.video video')?.currentTime > 0.15)
  await main.getByRole('button', { name: '暂停', exact: true }).first().click()
  await main.waitForFunction(() => document.querySelector('.video video').paused)
  for (const reduce of [true, false]) {
    await patch({ reduce })
    const pip = await open(() => main.locator('.video-pip-trigger').click(), '.pip-player')
    await pip.waitForFunction(() => document.querySelector('.pip-player > canvas')?.width > 300)
    const win = await app.browserWindow(pip)
    assert.equal(await win.evaluate((w) => w.getBackgroundColor().toLowerCase()), '#080a0e')
    // 贴边停靠时客户区外一个物理像素可能已属于任务栏，在屏幕中央测量完整外沿。
    await win.evaluate((w) => w.center())
    const label = reduce ? 'pip instant' : 'pip animated'
    await check(pip, label, pipMode)
    await win.evaluate((w) => w.setContentSize(531, 319))
    await check(pip, label + ' resize', pipMode)
    await pip.close()
  }
})

await run('mini', async ({ app, main, send, patch, check }) => {
  for (const compat of [true, false]) {
    await patch({ miniCompatibility: compat })
    await send({ type: 'mini' })
    const mini = app.windows().find((p) => p.url().endsWith('#mini')) ?? await app.waitForEvent('window')
    await mini.locator('.mini-strip').waitFor()
    await waitForMiniReady(app, main, mini, compat ? (w) => frameOrigin(app, w) : undefined)
    const win = await app.browserWindow(mini)
    const opaque = await win.evaluate((w) => w.getBackgroundColor() === '#101927')
    assert.equal(opaque, compat)
    const label = compat ? 'mini opaque' : 'mini alpha'
    const mode = compat ? 'clip' : 'alpha'
    await check(mini, label, mode)
    await mini.evaluate(() => window.light.send({ type: 'miniMenu', panel: 'queue' }))
    await mini.locator('.mini-drawer').waitFor()
    await check(mini, label + ' drawer', mode)
    await send({ type: 'main' })
    await delay(550)
  }
})

await run('desktop', async ({ app, send, open, check }) => {
  const desk = await open(() => send({ type: 'desktop' }), '.desk-reading')
  await check(desk, 'desktop lyrics')
  // 扩展原生区域时系统可能发出指针离开。用键盘接管浮层，测量后复查，不能把已收起的画面判为通过。
  const retainTools = async (selector) => {
    // 等新区域确实能接收指针，再切到键盘。否则扩窗后的迟到移出会清除键盘模式。
    await desk.locator(selector).hover()
    await desk.keyboard.press('Tab')
    await desk.waitForFunction(() =>
      document.hasFocus() && !!document.querySelector('[data-list-keys] .desktop.editing :focus-visible'))
  }
  const win = await app.browserWindow(desk)
  await win.evaluate(w => w.focus())
  await checkWindowPixels(app, desk, 'desktop toolbar', 'alpha', {
    async layers(sampleLayer) {
      await desk.locator('.desk-reading').hover()
      await desk.locator('.desktop.editing .desk-tools').waitFor()
      await retainTools('.desk-bar')
      const hint = desk.locator('.control-hint:popover-open')
      await hint.waitFor()
      const under = await desk.locator('.desktop').evaluate(el => el.classList.contains('under'))
      assert.equal(await hint.getAttribute('data-side'), under ? 'top' : 'bottom')
      await sampleLayer('desktop toolbar')
      assert(await desk.locator('.desktop.editing .desk-tools').isVisible())
      assert(await hint.isVisible(), '工具栏提示须保留到桌面合成像素取样结束')
      await desk.locator('[data-tip="显示选项"]').press('Enter')
      await retainTools('.desk-choices')
      await sampleLayer('desktop options')
      assert(await desk.locator('.desk-choices').isVisible())
    }
  })
})

await run('island', async ({ send, open, check }) => {
  const strip = await open(() => send({ type: 'island' }), '.island-expand')
  await check(strip, 'island')
  const card = await open(() => strip.locator('.island-expand').click(), '[data-mode=wide]')
  await check(card, 'island card')
  const menu = await open(() => card.locator('[data-action=position]').click(), '.island-position-menu')
  await check(menu, 'island menu')
})

await run('tray', async ({ app, patch, open, check }) => {
  await app.evaluate(({ Tray }) => {
    const original = Tray.prototype.setToolTip
    Tray.prototype.setToolTip = function (tip) {
      globalThis.testTray = this
      Tray.prototype.setToolTip = original
      return original.call(this, tip)
    }
  })
  await patch({ language: 'en' })
  await patch({ language: 'zh' })
  const tray = await open(() => app.evaluate(() => globalThis.testTray.emit('right-click', {})), '.tray-menu')
  await check(tray, 'tray')
})

await run('native', async ({ app, main, open, check, dir }) => {
  // 服务仅绑定本机回环地址，预览关闭就停止。不会读写用户已保存的连接配置。
  const port = createServer()
  await new Promise((done, fail) => port.once('error', fail).listen(0, '127.0.0.1', done))
  const obsPort = port.address().port
  await new Promise((done) => port.close(done))
  const request = (action) => main.evaluate((a) => window.light.integration(a), action)
  await request({ type: 'configure', patch: { obsPort, obs: true } })
  await main.waitForFunction(async () => (await window.light.integration({ type: 'status' })).services.obs === 'active')
  const obs = await open(() => request({ type: 'preview' }), 'body')
  const preview = await app.browserWindow(obs)
  assert.equal(await preview.evaluate((w) => w.getBackgroundColor().toLowerCase()), '#101724')
  await check(obs, 'OBS preview', 'native')
  await obs.close()
  await request({ type: 'configure', patch: { obs: false } })
  // 官方登录与二次确认使用同一系统标题栏。会话只返回本地空白页，不向音源请求登录。
  await app.evaluate(({ app }) => {
    app.on('session-created', (ses) => {
      if (ses.isPersistent()) return
      ses.protocol.handle('https', () => new Response('<p>Offline</p>', {
        headers: { 'content-type': 'text/html' }
      }))
      ses.fetch = async () => Response.json({ code: 301 })
    })
  })
  await main.locator('.account-login-trigger').click()
  const login = main.locator('.source-account[data-account="NC"]').getByRole('button', { name: '在官网登录' })
  const popup = await open(() => login.click(), 'p')
  assert.equal(await popup.locator('p').innerText(), 'Offline')
  const win = await app.browserWindow(popup)
  await win.evaluate((w) => {
    w.setSize(721, 475)
    w.center()
  })
  await check(popup, 'official account', 'native')
  await popup.close()
  // 只构建原有平台窗口工厂，直接走同一份二次确认建窗逻辑，不触发账号收藏操作。
  const { build } = await import('esbuild')
  const file = join(dir, 'platform.cjs')
  await build({
    entryPoints: ['src/main/integrations/platformWindow.ts'], outfile: file,
    bundle: true, platform: 'node', external: ['electron']
  })
  const parent = await app.browserWindow(main)
  const confirm = await open(() => parent.evaluate((w, entry) => {
    const { platformWindow } = process.getBuiltinModule('module').createRequire(entry)(entry)
    const account = platformWindow('QQ', w, () => {}, 'restore')
    account.finish()
    w.confirmation = account.client.confirmFavorite('offline').finally(account.dispose)
  }, file), 'p')
  assert.equal(await confirm.locator('p').innerText(), 'Offline')
  await check(confirm, 'QQ confirmation', 'native')
  await confirm.close()
  await parent.evaluate((w) => w.confirmation)
})

await run('alpha', async ({ app, main, check }) => {
  await check(main, 'main transparent')
  await main.locator('footer .open-cover').click()
  await main.locator('main.full.player-transparent').waitFor()
  await main.waitForFunction(async () => (await window.light.initial()).playerSurface === 'transparent')
  await check(main, 'player transparent')
  await main.locator('header .collapse').click()
  await main.locator('main.full').waitFor({ state: 'detached' })
  const win = await app.browserWindow(main)
  // 125% 下分别覆盖仅高度、仅宽度、宽高同时向外取整的合成表面。
  for (const width of [760, 761, 762, 763]) {
    await win.evaluate((w, n) => w.setSize(n, n - 230), width)
    await check(main, 'transparent resize ' + width, 'soft')
  }
  await checkPendingClip(win, main)
})

await run('wallpaper', async ({ app, main, send, check }) => {
  // 隐藏测试模式跳过桌面外壳挂载，仅把独立壁纸窗口缩到测试区，避免改动真实桌面。
  const created = app.waitForEvent('window')
  const toggle = send({ type: 'wallpaperMode' })
  await main.locator('.decision-actions [data-answer=confirm]').click()
  await toggle
  await main.waitForFunction(async () => (await window.light.initial()).windowing.wallpaper === 'active')
  const stage = await created
  await stage.waitForURL(/#wallpaper$/)
  const win = await app.browserWindow(stage)
  await win.evaluate((w) => {
    w.setBounds({ x: 115, y: 92, width: 563, height: 317 })
    w.setOpacity(1)
    w.showInactive()
  })
  await check(stage, 'wallpaper', 'flat')
})

assert(runs > 0, 'Unknown window group')
assert.deepEqual(failures, [])
