import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
const profile = mkdtempSync(join(tmpdir(), '轻音 线上 '))
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  w.on('pageerror', (e) => console.log('page', e.message))
  w.setDefaultTimeout(18000)
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { autoSwitch: false, skipFailed: false } })
  )
  await click('推荐')
  await w.locator('.tile').first().waitFor()
  for (const source of ['HK', 'BI', 'FA']) {
    await w.locator('select.station').selectOption(source)
    await click('新 MV')
    await w.locator('.resource-song').first().waitFor()
    let decoded = false
    for (let i = 0; i < 3; i++) {
      await w.locator('.resource-song').nth(i).locator('[data-tip="Play"]').click()
      try {
        await w.waitForFunction(
          () =>
            document.querySelector('video')?.videoWidth > 0 &&
            document.querySelector('video')?.currentTime > 0.35,
          null,
          { timeout: 16000 }
        )
        console.log(
          source,
          'decoded',
          await w
            .locator('video')
            .first()
            .evaluate((el) => [el.videoWidth, el.videoHeight])
        )
        decoded = true
      } catch {
        console.log(source, 'unavailable', i)
      }
      const close = w.locator('[data-tip*="关闭视频"]')
      if (await close.isVisible()) {
        await w.locator('.video').first().hover()
        await w.locator('.video:not(.sleep) .videoActions').waitFor()
        await close.click()
        await close.waitFor({ state: 'hidden' })
      }
      if ((await w.getByRole('button', { name: '推荐', exact: true }).isVisible()) === false) break
      if (decoded) break
    }
    if (!decoded) process.exitCode = 1
  }
} finally {
  await app.close()
}
