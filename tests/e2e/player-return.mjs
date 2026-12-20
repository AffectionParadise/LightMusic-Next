import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-return-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  await w.waitForSelector('main')
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  await settings({ language: 'zh', reduce: true, followOS: false })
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
  }
  await back.click()
  await back.waitFor({ state: 'detached' })
  await settings({ language: 'zh' })
  await check(cover, '打开播放页')
  console.log('PASS localized cover and player return hints and accessible names')
} finally {
  await app.close()
}
