// Ensure automated runs can render and exchange IPC without foreground windows.
import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'lm-background-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir }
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
          opacity: v.getOpacity(),
          muted: process.argv.includes('--mute-audio')
        }
      )
    }, role)
    assert.deepEqual(win, { focused: false, focusable: false, top: false, opacity: 0, muted: true })
    console.log(role, win)
  }
  await check('main')
  await send('desktop')
  await check('desktop')
  await send('mini')
  await check('mini')
  await send('mini')
  await check('main')
} finally {
  await app.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
}
