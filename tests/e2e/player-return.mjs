import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { checkPlayerTitlebar } from '../helpers/player-titlebar.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-return-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const args = [resolve('.'), '--mute-audio', '--disable-audio-output']
const scale = process.env.LIGHTMUSIC_TEST_SCALE
if (scale) args.push('--force-device-scale-factor=' + Number(scale))
const app = await electron.launch({ env, args })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  await w.waitForSelector('main')
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  await settings({ language: 'zh', reduce: true, followOS: false })
  const win = await app.browserWindow(w)
  // A forced scale can shrink Electron's reported display below the initial
  // window size. Keep both tooltip anchors on the test display.
  if (scale) {
    const display = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().bounds)
    const width = display.width < 960 ? 720 : 960
    const height = Math.max(492, Math.min(600, display.height))
    await win.evaluate((b, bounds) => b.setBounds(bounds), { x: 0, y: 0, width, height })
    await w.waitForFunction((width) => Math.abs(innerWidth - width) <= 1, width)
    assert.equal(await w.evaluate(() => devicePixelRatio), Number(scale))
  }
  const cover = w.locator('footer .open-cover')
  const tip = w.locator('.control-hint:popover-open .hint-copy')
  const check = async (control, label) => {
    await w.mouse.move(1, 1)
    await control.hover()
    await tip.filter({ hasText: label }).waitFor()
    assert.equal(await tip.textContent(), label)
    assert.equal(await control.getAttribute('aria-label'), label)
  }
  await check(cover, '打开播放页')
  await settings({ language: 'en' })
  await check(cover, 'Now playing')
  await settings({ language: 'zh' })
  await cover.click()
  const back = w.locator('header .collapse')
  for (const [language, label] of [
    ['zh', '返回'],
    ['en', 'Back']
  ]) {
    await settings({ language })
    await w.locator('header .collapse[aria-label="' + label + '"]').waitFor()
    if (await cover.isVisible()) await check(cover, language === 'zh' ? '收起播放页' : 'Collapse player')
    await check(back, label)
    await checkPlayerTitlebar(app, w)
  }
  await back.click()
  await back.waitFor({ state: 'detached' })
  await settings({ language: 'zh' })
  await check(cover, '打开播放页')
  console.log('PASS localized cover and player return hints and accessible names')
  if (process.platform === 'win32') {
    await win.evaluate((b) => b.setSize(b.getMinimumSize()[0], 540))
    await w.waitForFunction(() => matchMedia('(max-width: 740px)').matches && innerHeight >= 539)
    for (const titlebarSide of ['left', 'right']) {
      await settings({ titlebarSide })
      await w.locator('header[data-controls=' + titlebarSide + ']').waitFor()
      await cover.click()
      await checkPlayerTitlebar(app, w)
      if (titlebarSide === 'left') await back.press('Enter')
      else await back.click()
      await back.waitFor({ state: 'detached' })
    }
    console.log('PASS Windows return button and title bar drag areas, both sides', await w.evaluate(() => devicePixelRatio))
  }
} finally {
  await app.close()
}
