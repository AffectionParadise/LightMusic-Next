import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-account-avatars-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  // Use the bundled theme image and a missing local art handle. No remote accounts or images.
  const image =
    'data:image/jpeg;base64,' + readFileSync('resources/theme/images/autumn.jpg').toString('base64')
  await app.evaluate(({ ipcMain }, image) => {
    ipcMain.removeHandler('source-account')
    const accounts = ['NC', 'KG', 'QQ', 'QS', 'BI', 'MG', 'KW'].map((source) => ({
      source,
      revision: 1,
      phase: source === 'KW' ? 'public' : 'guest',
      feeds: []
    }))
    ipcMain.handle('source-account', (_, q) => {
      const row = accounts.find((a) => a.source === q.source)
      if (q.op === 'login') {
        if (row.source === 'NC') Object.assign(row, { phase: 'pending', revision: 2 })
        else
          Object.assign(row, {
            phase: 'active',
            revision: 2,
            name: row.source === 'KG' ? '秋日' : '海边',
            avatar: row.source === 'KG' ? 'light://art/avatar-account-missing' : undefined
          })
      } else if (q.op === 'check') {
        Object.assign(row, {
          phase: 'active',
          revision: 3,
          name: '听风' + '音乐'.repeat(30),
          checked: Date.now(),
          avatar: image
        })
      } else if (q.op === 'disconnect') {
        Object.assign(row, {
          phase: 'guest',
          revision: 4,
          name: undefined,
          avatar: undefined,
          checked: undefined
        })
      } else if (q.op !== 'status') throw Error('Unexpected request')
      return { accounts }
    })
  }, image)
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  await w.locator('.pref-side nav button[data-page="sources"]').click()
  const section = w.locator('.source-accounts')
  const row = (source) => section.locator('[data-account="' + source + '"]')
  const action = (source, name) => row(source).getByRole('button', { name, exact: true })
  await row('NC').waitFor()
  const count = async () => await section.locator('.account-avatar').count()
  assert.equal(await count(), 0)
  await action('NC', '登录').click()
  await action('NC', '检查登录').waitFor()
  assert.equal(await count(), 0)
  await action('NC', '检查登录').click()
  const portrait = row('NC').locator('.account-avatar img[data-ready]')
  await portrait.waitFor()
  assert.ok(await portrait.evaluate((img) => img.naturalWidth > 0))
  await action('KG', '登录').click()
  await row('KG').locator('.account-avatar').waitFor()
  await row('KG').locator('.account-avatar img').waitFor({ state: 'detached' })
  assert.equal(await row('KG').locator('.account-avatar').innerText(), '秋')
  await action('QQ', '登录').click()
  await row('QQ').locator('.account-avatar').waitFor()
  assert.equal(await row('QQ').locator('.account-avatar').innerText(), '海')
  assert.equal(await count(), 3)
  for (const [language, appearanceMode, width] of [
    ['zh', 'dark', 1120],
    ['en', 'light', 850]
  ]) {
    await app.evaluate(
      ({ BrowserWindow }, width) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().includes('/renderer/index.html'))
          .setSize(width, 720),
      width
    )
    await w.evaluate((patch) => window.light.send({ type: 'settings', patch }), {
      language,
      appearanceMode,
      followOS: false
    })
    await action('NC', language === 'zh' ? '退出账号' : 'Sign out').waitFor()
    await section.scrollIntoViewIfNeeded()
    await w.waitForFunction(
      () =>
        [...document.querySelectorAll('.source-account .track-mark img')].filter(
          (img) => img.getClientRects().length && img.naturalWidth > 0
        ).length === 7
    )
    await w.waitForTimeout(250)
    const layout = await section.evaluate((container) => {
      const rows = Array.from(container.querySelectorAll('.account-line'))
      const visible = rows.filter((row) =>
        [...row.querySelectorAll('.track-mark img')].some(
          (img) => img.getClientRects().length && img.naturalWidth > 0
        )
      ).length
      const overflow = rows.filter((row) => row.scrollWidth > row.clientWidth + 1)
      const overlapping = rows.filter((row) => {
        const a = row.querySelector('.login-status').getBoundingClientRect()
        const b = row.querySelector('button').getBoundingClientRect()
        return a.right > b.left && a.bottom > b.top
      })
      return [visible, overflow.length, overlapping.length]
    })
    assert.deepEqual(layout, [7, 0, 0])
    if (process.env.LIGHTMUSIC_SHOTS) {
      mkdirSync(process.env.LIGHTMUSIC_SHOTS, { recursive: true })
      await w.screenshot({
        path: join(process.env.LIGHTMUSIC_SHOTS, 'settings-avatars-' + language + '.png')
      })
    }
  }
  await action('NC', 'Sign out').click()
  await action('NC', 'Sign in').waitFor()
  assert.equal(await row('NC').locator('.account-avatar').count(), 0)
  assert.equal(await row('NC').getByText(/听风/).count(), 0)
  assert.equal(await count(), 2)
  console.log(
    'PASS seven source marks, pending and active sign-in, portrait loading, missing and broken images, long names, narrow English, light and dark, sign-out'
  )
} finally {
  try {
    await app?.close()
  } finally {
    profile.remove()
  }
}
