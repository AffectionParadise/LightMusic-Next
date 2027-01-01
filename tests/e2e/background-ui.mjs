// 确保无前台窗口时自动测试仍能渲染并收发 IPC。
import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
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
      top: win.isAlwaysOnTop(), hidden: process.platform === 'linux' ? !win.isVisible() : win.getOpacity() === 0
    }))
    assert.deepEqual(state, { parent: true, focusable: false, focused: false, top: false, hidden: true })
    console.log('website', state)
  } finally {
    await child.evaluate(win => win.close())
    await child.dispose()
  }
}

const dir = mkdtempSync(join(tmpdir(), 'lm-background-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir }
delete env.LIGHTMUSIC_TEST_WINDOWS
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (type) => w.evaluate((type) => window.light.send({ type }), type)
  const check = async (role) => {
    const page =
      app.windows().find((p) => p.url().endsWith('#' + role)) ??
      (await app.waitForEvent('window', { timeout: 8000 }))
    await page.waitForLoadState()
    await w.waitForTimeout(500)
    const win = await app.evaluate(({ BrowserWindow }, role) => {
      const v = BrowserWindow.getAllWindows().find((v) => v.webContents.getURL().endsWith('#' + role))
      return (
        v && {
          focused: v.isFocused(),
          focusable: v.isFocusable(),
          top: v.isAlwaysOnTop(),
          hidden: process.platform === 'linux' ? !v.isVisible() : v.getOpacity() === 0,
          muted: process.argv.includes('--mute-audio')
        }
      )
    }, role)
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
} finally {
  await app.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
}
