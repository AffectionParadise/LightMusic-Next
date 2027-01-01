// 确保无前台窗口时自动测试仍能渲染并收发 IPC。
import { _electron as electron } from 'playwright'
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import { resolve } from 'node:path'
import { continueInBackground } from '../helpers/background-window.mjs'
import assert from 'node:assert/strict'

// 使用真实的子窗口和本地空白页，不访问平台。重复打开已有窗口也不能取得焦点。
async function checkWebsite(app, page) {
  await app.evaluate(({ app }) => {
    app.once('browser-window-created', (_, win) => {
      win.loadURL = () => win.webContents.loadURL('about:blank')
    })
  })
  const open = () => page.evaluate(async () => {
    const source = 'KW'
    const state = await window.light.sourceAccount({ op: 'status' })
    const { revision } = state.accounts.find(row => row.source === source)
    const response = await window.light.sourceAccount({ op: 'website', source, revision })
    return response.error
  })
  const opened = app.waitForEvent('window', { timeout: 8000 })
  assert.ok(!await open())
  const website = await opened
  await website.waitForLoadState()
  assert.equal(website.url(), 'about:blank')
  assert.ok(!await open())
  const child = await app.browserWindow(website)
  try {
    const state = await child.evaluate(win => ({
      parent: !!win.getParentWindow(), focusable: win.isFocusable(), focused: win.isFocused(),
      top: win.isAlwaysOnTop(), hidden: !win.isVisible() && !win.webContents.getBackgroundThrottling()
    }))
    assert.deepEqual(state, { parent: true, focusable: false, focused: false, top: false, hidden: true })
    console.log('website', state)
  } finally {
    await child.evaluate(win => win.close())
    await child.dispose()
  }
}

async function checkTools(app, page) {
  const main = await app.browserWindow(page)
  try {
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => window.light.openDeveloperTools())
      await main.evaluate(async win => {
        const { once } = process.getBuiltinModule('node:events')
        const options = { signal: AbortSignal.timeout(6000) }
        if (!win.webContents.devToolsWebContents) await once(win.webContents, 'devtools-opened', options)
      })
      // 再次请求打开已存在的工具，不能把窗口带到前台。
      await page.evaluate(() => window.light.openDeveloperTools())
      await main.evaluate(async win => {
        const { once } = process.getBuiltinModule('node:events')
        const tools = win.webContents.devToolsWebContents
        const closed = once(tools, 'destroyed', { signal: AbortSignal.timeout(6000) })
        win.webContents.closeDevTools()
        await closed
      })
    }
  } finally {
    await main.dispose()
  }
}

async function run(explicit) {
  await using temp = await temporaryProfile('lm-background-')
  const env = { ...process.env, LIGHTMUSIC_PROFILE: temp.path }
  delete env.LIGHTMUSIC_TEST_TRAY
  delete env.LIGHTMUSIC_TEST_WINDOWS
  if (explicit) env.LIGHTMUSIC_TEST_WINDOWS = 'hidden'
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  const args = [resolve('tests/helpers/background-entry.mjs'), '--mute-audio']
  const app = await electron.launch({ args, env })
  await using session = ownApplication(app)
  const w = await session.firstWindow()
  await w.waitForSelector('main')
  const send = (type) => w.evaluate((type) => window.light.send({ type }), type)
  const check = async (role) => {
    const started = performance.now()
    const page =
      app.windows().find((p) => p.url().endsWith('#' + role)) ??
      (await app.waitForEvent('window', { timeout: 8000 }))
    await page.waitForLoadState()
    // 文档加载完成时迷你窗可能尚未交接。复用开窗预算，等本窗显示且上一扇窗已隐藏。
    const win = await app.evaluate(async ({ BrowserWindow }, { role, remaining }) => {
      const find = name => BrowserWindow.getAllWindows().find(v => v.webContents.getURL().endsWith('#' + name))
      const v = find(role)
      if (v && process.platform !== 'linux') {
        const { once } = process.getBuiltinModule('node:events')
        const signal = AbortSignal.timeout(remaining)
        if (!v.isVisible()) await once(v, 'show', { signal })
        const other = role === 'mini' ? find('main') : role === 'main' && find('mini')
        if (other && other.isVisible()) await once(other, 'hide', { signal })
      }
      return (
        v && {
          focused: v.isFocused(),
          focusable: v.isFocusable(),
          top: v.isAlwaysOnTop(),
          hidden: process.platform === 'linux' ? !v.isVisible() : v.isVisible() && v.getOpacity() === 0,
          muted: process.argv.includes('--mute-audio')
        }
      )
    }, { role, remaining: Math.max(0, Math.floor(8000 - (performance.now() - started))) })
    assert.deepEqual(win, { focused: false, focusable: false, top: false, hidden: true, muted: true })
    console.log(role, win)
  }
  await check('main')
  await send('desktop')
  await check('desktop')
  await send('mini')
  await check('mini')
  await send('mini')
  await check('main')
  await checkWebsite(app, w)
  await continueInBackground(app, w)
  await check('main')
  assert.equal(await w.evaluate(async () => (await window.light.initial()).windowing.tray), false)
  if (process.platform === 'win32') {
    const main = await app.browserWindow(w)
    try {
      for (const [type, expected] of [['max', 'max'], ['min', 'min'], ['main', 'max'], ['max', 'normal']]) {
        await send(type)
        const end = performance.now() + 4000
        let state
        do {
          state = await main.evaluate(win =>
            win.isMinimized() ? 'min' : win.isMaximized() ? 'max' : 'normal')
          if (state === expected) break
          await w.waitForTimeout(32)
        } while (performance.now() < end)
        assert.equal(state, expected, type + ' → ' + expected)
        if (expected !== 'min') assert.equal(
          await w.evaluate(async () => !!(await window.light.initial()).maximized), expected === 'max'
        )
      }
    } finally {
      await main.dispose()
    }
  }
  await checkTools(app, w)
  const audit = await app.evaluate(() => globalThis.backgroundAudit)
  assert.ok(audit.created >= 4)
  if (process.platform !== 'linux') assert.ok(audit.shown >= 4)
  assert.deepEqual(audit.failures, [])
  console.log('PASS background windows', audit)
}

const attempts = await Promise.allSettled(process.argv.includes('--parallel') ? [run(false), run(true)] : [run(false)])
const errors = attempts.filter(result => result.status === 'rejected').map(result => result.reason)
if (errors.length) throw new AggregateError(errors, '后台窗口回归失败')
