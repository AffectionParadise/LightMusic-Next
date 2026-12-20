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
  await w.locator('footer .open-cover').click()
  const back = w.locator('header .collapse')
  for (const [language, label] of [
    ['zh', '返回'],
    ['en', 'Back']
  ]) {
    await w.mouse.move(1, 1)
    await settings({ language })
    await w.locator('header .collapse[aria-label="' + label + '"]').waitFor()
    await back.hover()
    const tip = w.locator('.control-hint:popover-open .hint-copy')
    await tip.filter({ hasText: label }).waitFor()
    assert.equal(await tip.textContent(), label)
  }
  await back.click()
  await back.waitFor({ state: 'detached' })
  console.log('PASS localized player return hint and accessible name')
} finally {
  await app.close()
}
