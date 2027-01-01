import { continueInBackground } from '../helpers/background-window.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { listWindow } from '../helpers/list-return.mjs'
import { showAccountQr } from './account-qr.mjs'

// 使用临时资料，只读取会话和偏好。扫码由本人完成，不记录二维码或个人资料。
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-qq-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, prefs: { autoCheckUpdates: false, language: 'zh', languageSystem: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
const { w, errors, check, resize } = await listWindow(app)

try {
  await w.locator('main').waitFor()
  await resize(1100, 768)
  await showAccountQr(app, w, 'QQ')
  console.log('QR ready')
  let active = false
  for (let i = 0; i < 145; i++) {
    const phase = await w.evaluate(async () => (await window.light.sourceAccount({ op: 'status' })).accounts.find(a => a.source === 'QQ')?.phase)
    if (phase === 'active') {
      active = true
      break
    }
    await w.waitForTimeout(2000)
  }
  assert.ok(active, 'QQ sign-in pending')
  console.log('Signed in')
  await continueInBackground(app, w)
  await w.reload()
  await w.locator('.account-nav[data-source="QQ"]').click()
  await resize(868, 622)
  const session = w.locator('.account-session-toggle')
  await session.press('Space')
  await w.locator('.account-session-scroll .account-session').waitFor()
  await w.locator('.account-session-scroll').click({ trial: true })
  await check('.account-session-scroll', { compact: true })
  await w.keyboard.press('Escape')
  await w.locator('.account-session-toggle[aria-expanded=false]:focus').waitFor()
  await resize(1160, 750)
  await w.locator('.account-tabs button[aria-label="推荐"]').press('Enter')
  const choices = w.locator('.account-content .recommendation-choices')
  const entry = choices.locator('.choice-item[data-tip="猜你喜欢"]')
  if (await entry.isVisible()) await entry.press('Enter')
  else {
    await choices.locator('button[aria-haspopup=menu]').press('ArrowDown')
    await w.getByRole('menuitemradio', { name: '猜你喜欢', exact: true }).press('Enter')
  }
  await w.locator('.qq-preferences-launch:enabled').click()
  await w.locator('.qq-preferences .body > div').first().waitFor()
  await resize(870, 620, 1.75)
  await check('.qq-preferences > .body', { keyboard: true })
  await w.keyboard.press('Escape')
  await w.locator('.qq-preferences-launch:focus').waitFor()
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
