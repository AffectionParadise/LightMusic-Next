import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright'

// Pin the two Java originals. Check the actual rendered resource, never visit
// a QR destination or send an image to a remote scanner.
const posters = {
  weixin: '254dd3cda4ac3b7f56505b097029afd6a9f2f450e91ee3a476b0c451391ab891',
  alipay: '2646a9347bd43e2f5c9a15683de498e00f83ab74cd98f07522b23d58ed6e8cf7'
}
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-donation-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=1']
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  await w.waitForSelector('main')
  const errors = []
  w.on('pageerror', (error) => errors.push(error.message))
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const dialog = w.locator('dialog.donation[open]')
  const code = dialog.locator('.donation-code')
  const method = dialog.locator('.segments button')
  const check = async (name) => {
    await dialog.locator('.donation-code:enabled').waitFor()
    await dialog.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
    assert.equal(await dialog.locator('img').count(), 1)
    const src = await dialog.locator('img').evaluate((el) => el.currentSrc)
    assert.equal(createHash('sha256').update(readFileSync(fileURLToPath(src))).digest('hex'), posters[name])
    assert.ok(await dialog.evaluate((el) =>
      [...el.querySelectorAll('.donation-sheet, .donation-body')].every((box) =>
        box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1
      )))
  }
  const menu = w.getByRole('button', { name: '主菜单', exact: true })
  await settings({ language: 'zh', reduce: false, followOS: false, theme: 'default' })
  await menu.click()
  await w.getByRole('menuitem', { name: '捐赠', exact: true }).click()
  await check('weixin')
  assert.equal(await method.first().evaluate((el) => el === document.activeElement), true)
  await w.keyboard.press('ArrowRight')
  await check('alipay')
  await code.press('Enter')
  assert.equal(await code.getAttribute('aria-expanded'), 'true')
  await check('alipay')
  await w.keyboard.press('Escape')
  await dialog.locator('.donation-code[aria-expanded=false]:focus').waitFor()
  const position = await code.boundingBox()
  await dialog.getByRole('button', { name: '隔空碰杯' }).click()
  const art = dialog.locator('.coffee-art[data-cheers=true]')
  await art.waitFor()
  assert.deepEqual(await code.boundingBox(), position)
  await art.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished)))
  assert.deepEqual(await code.boundingBox(), position)
  await method.evaluateAll(([first, second]) => {
    first.click()
    second.click()
    first.click()
  })
  await check('weixin')
  await dialog.locator('img').evaluate((img) => { img.src = 'data:image/png,invalid' })
  await dialog.getByRole('alert').waitFor()
  assert.equal(await dialog.locator('img').count(), 0)
  await dialog.getByRole('button', { name: '重试' }).click()
  await check('weixin')
  await w.mouse.click(4, 4)
  await dialog.waitFor({ state: 'detached' })
  assert.ok(await menu.evaluate((el) => el === document.activeElement))
  console.log('PASS Java payment posters, keyboard, zoom, cheers, switch, retry and outside click')

  await settings({ language: 'en', theme: 'day', appearanceMode: 'light', reduce: true })
  const win = await app.browserWindow(w)
  await win.evaluate((b) => b.setContentSize(690, 490))
  await w.waitForFunction(() => innerWidth <= 692 && innerHeight <= 492)
  await w.locator('header [data-icon=settings]').first().click()
  await w.locator('.pref-grid nav [data-page=about]').click()
  const about = w.locator('.about-donate')
  await about.click()
  await check('weixin')
  await dialog.getByRole('button', { name: 'Alipay' }).click()
  await check('alipay')
  await dialog.locator('.donation-cheers').click()
  assert.equal(await dialog.locator('.coffee-art').evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  await w.keyboard.press('Escape')
  await w.locator('.about-donate:focus').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.about-music').waitFor({ state: 'detached' })
  await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  await w.locator('.command-palette [role=combobox]').fill('donate')
  await w.locator('[data-command=donate]').click()
  await check('weixin')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log('PASS small window, English, reduced motion, About focus and command palette')
} finally {
  await app.close()
}
