// 验证真实播放器窗口，含独立文档和菜单层。只用测试专属资料及本地生成的静音图样。
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { checkControls } from '../helpers/browser-ui.mjs'
import { auditFloatingWindow } from '../helpers/floating-recovery.mjs'
import { deskReserve } from '../../src/core/desktop.ts'

const backend = process.env.LIGHTMUSIC_UI_DESKTOP
const args = [resolve('.'), '--mute-audio']
const scale = process.env.LIGHTMUSIC_TEST_SCALE
if (scale) args.push('--force-device-scale-factor=' + scale)
if (backend === 'wayland' || backend === 'x11') args.push('--ozone-platform=' + backend)
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-desktop-controls-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: process.env.LIGHTMUSIC_TEST_WINDOWS || 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: {},
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  prefs: { reduce: true, language: 'zh', autoCheckUpdates: false, hotSearch: false, suggest: false,
    onlineLyrics: false, videoHideMs: 0, videoMode: 'repeat', miniHide: false, miniEdge: 'right', miniPosition: 760 }
}))
const app = await electron.launch({ args, env, timeout: 45000 })
const failures = []
async function test(name, run) {
  try {
    await run()
    console.log('PASS ' + name)
  } catch (error) {
    console.error(error.stack.slice(-850))
    const reason = error.message.split('\n').slice(0, 5).join(' ').slice(0, 265)
    console.log('FAIL ' + name + ' ' + reason)
    failures.push(name + ' ' + reason)
  }
}

const active = '.control-hint:popover-open'
async function quiet(page) {
  await page.waitForTimeout(530)
  assert.equal(await page.locator(active).count(), 0, 'tooltip inside menu')
}
async function hint(page, selector, name) {
  const target = page.locator(selector).first()
  await target.hover()
  const tip = page.locator(active)
  await tip.waitFor()
  assert.equal(await tip.count(), 1)
  const text = await target.getAttribute('data-tip') || await target.getAttribute('aria-label')
  assert.ok(text && (await tip.innerText()).includes(text), 'hint text')
  assert.ok(await tip.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return getComputedStyle(el).pointerEvents === 'none' && rect.left >= 0 && rect.top >= 0 &&
      rect.right <= innerWidth + 0.5 && rect.bottom <= innerHeight + 0.5
  }), 'hint placement')
  await checkControls(page, name)
  await page.mouse.move(2, 2)
}

try {
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  w.setDefaultTimeout(7000)
  const session = await app.evaluate(({ app }) => ({
    platform: process.platform, arch: process.arch, electron: process.versions.electron,
    ozone: app.commandLine.getSwitchValue('ozone-platform'),
    x: Boolean(process.env.DISPLAY), wayland: Boolean(process.env.WAYLAND_DISPLAY)
  }))
  console.log('BACKEND ' + JSON.stringify(session))
  if (backend === 'mac') assert.equal(session.platform, 'darwin')
  if (backend === 'x11' || backend === 'wayland') {
    assert.equal(session.platform, 'linux')
    assert.equal(session.ozone, backend)
    assert.equal(session.x, backend === 'x11')
    assert.equal(session.wayland, backend === 'wayland')
  }
  const send = (command) => w.evaluate((c) => window.light.send(c), command)
  const open = async (action, selector) => {
    const [page] = await Promise.all([app.waitForEvent('window', { timeout: 10000 }), action()])
    page.setDefaultTimeout(7000)
    await page.locator(selector).first().waitFor()
    const win = await app.browserWindow(page)
    assert.equal(await win.evaluate(b => b.webContents.getLastWebPreferences().disableDialogs), true)
    await checkControls(page, selector)
    return page
  }
  await test('main-menu', async () => {
    const selector = 'header button[data-tip="主菜单"]'
    await hint(w, selector, 'main')
    await w.locator(selector).click()
    const row = w.locator('.popup-menu button:visible').first()
    await row.hover()
    await quiet(w)
    await w.keyboard.press('ArrowDown')
    await checkControls(w, 'main popup')
    await w.keyboard.press('Escape')
    await w.locator('.popup-menu').first().waitFor({ state: 'hidden' })
  })
  await test('dynamic-icon', async () => {
    // 指针停止移动后插件仍可能完成图标绘制。
    await w.evaluate(() => {
      const button = document.createElement('button')
      button.id = 'audit-icon'
      button.style.cssText = 'position:fixed;left:80px;top:90px;z-index:9999'
      button.innerHTML = '<svg width="40" height="40"><rect width="40" height="40"/></svg>'
      document.body.append(button)
    })
    const icon = w.locator('#audit-icon')
    try {
      await icon.hover()
      await icon.locator('svg').evaluate(svg => {
        const title = document.createElementNS(svg.namespaceURI, 'title')
        title.textContent = 'Output device'
        svg.prepend(title)
      })
      await w.locator(active).filter({ hasText: 'Output device' }).waitFor()
      assert.equal(await icon.getAttribute('aria-label'), 'Output device')
      await checkControls(w, 'async SVG title')
    } finally {
      await icon.evaluate(el => el.remove())
    }
  })
  await test('picker', async () => {
    await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
    const select = w.locator('.lookup-more select')
    await select.click()
    await w.locator('select:open').waitFor()
    try {
      const style = await select.evaluate((el) => {
        const panel = getComputedStyle(el, '::picker(select)')
        return [getComputedStyle(el).appearance, panel.appearance, parseFloat(panel.borderRadius)]
      })
      assert.deepEqual(style.slice(0, 2), ['base-select', 'base-select'])
      assert.ok(style[2] > 0, 'picker needs themed corners')
      await w.keyboard.press('ArrowDown')
      await quiet(w)
      await checkControls(w, 'picker open')
    } finally {
      await w.keyboard.press('Escape')
    }
    await w.locator('select:open').waitFor({ state: 'detached' })
  })
  for (const [type, selector] of [
    ['mini', 'button[data-tip="展开主窗口"]'],
    ['desktop', 'button[data-tip="缩小字号"]'],
    ['island', '.island-action[data-action="toggle"]']
  ]) {
    await test(type, async () => {
      const page = await open(() => send({ type }), type === 'desktop' ? '.desk-reading' : selector)
      try {
        if (type === 'desktop') {
          await page.locator('.desk-reading').hover()
          await page.locator('.desktop.editing').waitFor()
        }
        await hint(page, selector, type)
        await page.keyboard.press('Tab')
        await checkControls(page, type + ' focus')
        if (type === 'desktop') {
          await send({ type: 'settings', patch: { reduce: false } })
          await page.locator('.desktop:not(.reduce)').waitFor()
          await page.locator('.desk-reading').hover()
          const toggle = page.locator('button[data-tip="显示选项"]')
          await toggle.click()
          const options = page.locator('.desk-choices')
          await options.locator('.segments button').first().hover()
          await quiet(page)
          await checkControls(page, 'desktop options')
          // 收起动画先在渲染端完成，唤醒后不能留下覆盖其他应用的透明面板。
          await app.evaluate(({ powerMonitor }) => powerMonitor.emit('suspend'))
          try {
            await page.keyboard.press('Escape')
            await options.waitFor({ state: 'hidden' })
            assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
            await page.waitForTimeout(220)
          } finally {
            await app.evaluate(({ powerMonitor }) => powerMonitor.emit('resume'))
          }
          await page.waitForFunction(height => {
            const extra = innerHeight - document.querySelector('.desk-reading').offsetHeight
            return Math.abs(extra - height) <= 2
          }, deskReserve(process.platform))
          await send({ type: 'settings', patch: { reduce: true } })
        }
        if (type === 'island') {
          const card = await open(() => page.locator('.island-expand').click(), '[data-mode=wide]')
          await hint(card, '[data-action=position]', 'island card')
          const menu = await open(() => card.locator('[data-action=position]').click(), '.island-position-menu')
          await menu.locator('.island-grid button').first().hover()
          await quiet(menu)
          await menu.keyboard.press('ArrowRight')
          await checkControls(menu, 'island positions')
          const closed = menu.waitForEvent('close')
          await menu.keyboard.down('Escape')
          await closed
          await auditFloatingWindow(app, type, [[page, '.island-expand'], [card, '[data-action=position]']])
        } else await auditFloatingWindow(app, type, [[page, selector]])
      } finally {
        await send({ type })
      }
    })
  }
  await test('video-pip', async () => {
    const file = join(profile.path, 'Control sample.webm')
    // 仅录制本测试的画布，无外部编解码器的主机也可使用。
    const bytes = await w.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 192
      const ctx = canvas.getContext('2d')
      const stream = canvas.captureStream(15)
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
      const data = new Promise((resolve, reject) => {
        recorder.ondataavailable = event => resolve(event.data)
        recorder.onerror = () => reject(Error('test video recording failed'))
      })
      recorder.start()
      try {
        for (let i = 0; i < 55; i++) {
          ctx.fillStyle = '#234'
          ctx.fillRect(0, 0, 320, 192)
          ctx.fillStyle = '#fde'
          ctx.fillRect(i * 5, 76, 40, 40)
          await new Promise(resolve => setTimeout(resolve, 67))
        }
        recorder.stop()
        return Array.from(new Uint8Array(await (await data).arrayBuffer()))
      } finally {
        stream.getTracks().forEach(track => track.stop())
      }
    })
    writeFileSync(file, Buffer.from(bytes))
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, file)
    await w.locator('aside .nav').filter({ hasText: '本地音乐' }).first().click()
    assert.match(await send({ type: 'files' }), /已添加/)
    await w.locator('[data-track="Control sample"]').dblclick()
    await w.waitForFunction(() => document.querySelector('.video video')?.currentTime > 0.1)
    await checkControls(w, 'video')
    const pip = await open(() => w.locator('.video-pip-trigger').click(), '.pip-player')
    await pip.locator('.pip-player').hover()
    await hint(pip, '.pip-head button[data-tip]', 'picture in picture')
    await pip.keyboard.press('Tab')
    await checkControls(pip, 'PiP focus')
    await auditFloatingWindow(app, 'pip', [[pip, '.pip-head button[data-tip]']])
  })
  if (failures.length) throw Error(failures.join(' | '))
} finally {
  await app.close()
}
