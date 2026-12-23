// Offline. Exercise the production renderer, account IPC and isolated window after npm run build.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-netease-verification-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  await w.waitForSelector('main')
  await app.evaluate(({ app }) => {
    const state = { sessions: 0, scans: 0, checks: 0, verified: false }
    globalThis.officialTest = state
    app.on('session-created', (ses) => {
      if (ses.isPersistent()) return
      const index = ++state.sessions
      ses.protocol.handle('https', () => new Response('<p>Offline login</p>', {
        headers: { 'content-type': 'text/html' }
      }))
      ses.fetch = async (url) => {
        const { pathname } = new URL(url)
        if (index === 1 && pathname.endsWith('/login/qrcode/unikey'))
          return Response.json({ code: 200, unikey: 'local-test-only' })
        if (index === 1 && pathname.endsWith('/login/qrcode/client/login')) {
          state.scans++
          return Response.json({ code: 8821, message: 'do-not-render', url: 'https://example.invalid/' })
        }
        if (index > 1 && pathname.endsWith('/w/nuser/account/get')) {
          state.checks++
          return Response.json(state.verified
            ? { code: 200, account: { id: 7 }, profile: { userId: 7, nickname: 'Offline' } }
            : { code: 301 })
        }
        throw Error('Unexpected provider request')
      }
    })
  })
  const row = w.locator('.source-account[data-account="NC"]')
  const action = (name) => row.getByRole('button', { name, exact: true })
  const trigger = w.locator('.account-login-trigger')
  const state = () => app.evaluate(() => globalThis.officialTest)
  await trigger.click()
  await action('登录').click()
  await row.locator('.account-qr img').waitFor()
  await action('检查登录').click()
  await action('在官网登录').waitFor()
  assert.match(await row.innerText(), /8821/)
  assert.doesNotMatch(await row.innerText(), /无法验证平台响应|do-not-render|等待扫码/)
  assert.equal(await row.locator('.account-qr').count(), 0)
  assert.equal(app.windows().length, 1)
  await w.keyboard.press('Escape')
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  await w.locator('.pref-side nav button[data-page="sources"]').click()
  await action('在官网登录').focus()
  const popup = app.waitForEvent('window')
  await w.keyboard.press('Enter')
  const web = await popup
  await web.waitForURL('https://music.163.com/#/login')
  assert.equal(await web.evaluate(() => typeof window.light), 'undefined')
  await action('检查登录').click()
  await row.getByText('请在网易云窗口完成登录').waitFor()
  assert.ok((await state()).checks > 0)
  assert.equal((await state()).scans, 1)
  assert.equal(await action('退出账号').count(), 0)
  await web.close()
  await action('在官网登录').waitFor()
  assert.equal(app.windows().length, 1)
  console.log('PASS 8821 stops polling, shares recovery across views and waits for explicit website sign-in')

  await w.keyboard.press('Escape')
  await w.locator('.source-accounts').waitFor({ state: 'detached' })
  const main = await app.browserWindow(w)
  await main.evaluate((win) => win.setSize(690, 490))
  await w.evaluate(() => window.light.send({
    type: 'settings', patch: { language: 'en', appearanceMode: 'light', showTabText: false }
  }))
  await trigger.click()
  await action('Scan again').waitFor()
  assert.ok(await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  const reopened = app.waitForEvent('window')
  await action('Sign in on website').click()
  await (await reopened).waitForURL('https://music.163.com/#/login')
  await app.evaluate(() => { globalThis.officialTest.verified = true })
  await action('Check sign-in').click()
  await action('Sign out').waitFor()
  assert.equal(app.windows().length, 1)
  assert.equal((await state()).sessions, 3)
  assert.equal((await state()).scans, 1)
  assert.doesNotMatch(await row.innerText(), /8821/)
  console.log('PASS cancel, retry in a fresh partition, narrow English layout, verified identity and automatic close')
} finally {
  await app?.close()
  profile.remove()
}
