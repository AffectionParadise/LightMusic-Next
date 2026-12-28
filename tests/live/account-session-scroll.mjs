import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { listWindow } from '../helpers/list-return.mjs'
import { checkAccountScroll, sessionSources } from '../helpers/account-session-scroll.mjs'
import { showAccountQr } from './account-qr.mjs'

// 扫码和确认均由本人完成。状态检查只返回布尔值，不留昵称、凭据和截图。
async function signIn(app, w) {
  await w.locator('main').waitFor()
  for (const source of sessionSources) {
    const row = w.locator('.source-accounts [data-account="' + source + '"]')
    if (source === 'QQ') await showAccountQr(app, w, source)
    else {
      await row.getByRole('button', { name: '登录', exact: true }).click()
      const code = row.locator('.account-qr img')
      await code.waitFor()
      await code.scrollIntoViewIfNeeded()
    }
    console.log('QR ready', source)
    let active = false
    for (let i = 0; i < 150; i++) {
      const phase = await w.evaluate(async source => {
        const status = await window.light.sourceAccount({ op: 'status' })
        return status.accounts.find(item => item.source === source)?.phase
      }, source)
      if (phase === 'active') {
        active = true
        break
      }
      if (i % 15 === 0) console.log('Waiting', source, phase)
      await w.waitForTimeout(2000)
    }
    assert.ok(active, 'Sign-in pending: ' + source)
    console.log('Signed in', source)
  }
  await w.reload()
}

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-pair-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, prefs: { autoCheckUpdates: false, hotSearch: false, autoResume: false, onlineLyrics: false,
    language: 'zh', languageSystem: false, followSystemMotion: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
try {
  const tools = await listWindow(app)
  await tools.resize(1120, 790)
  await signIn(app, tools.w)
  await tools.win.evaluate(win => {
    win.webContents.setBackgroundThrottling(false)
    win.setOpacity(0)
    win.setIgnoreMouseEvents(true)
    win.setSkipTaskbar(true)
  })
  await checkAccountScroll(tools)
} finally {
  await app.close()
}
