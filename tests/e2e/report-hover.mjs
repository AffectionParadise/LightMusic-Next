// Focus return must not pin hover fills on controls in scrollable report sections.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { watchHover } from '../helpers/hover-return.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-metrics-'))
const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1)
const path = join(profile.path, 'test.wav')
writeFileSync(path, guideWave())
const track = { id: 'A', artist: 'Sample', title: 'One' }
const listening = { ...track, slots: {} }
const historyLog = Array.from({ length: 22 }, (_, i) => {
  const date = new Date()
  date.setDate(date.getDate() - 22 + i)
  date.setHours(10, 0, 0, 0)
  const started = date.getTime()
  const slot = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000 * 4 + 1
  const ms = 90000
  listening.slots[slot] = ms
  return { ...track, slots: { [slot]: ms }, key: 'e' + (i + 1), started, updated: started + ms, ms,
    duration: 90, covered: 90, position: 90, end: 'ended' }
})
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, listening: [listening], history: ['A'], historyLegacy: [], historyLog,
  data: { A: { ...track, path, format: 'WAV', duration: 24 } },
  lists: [{ id: 'local', kind: 'local', title: 'Local', ids: ['A'] },
    { id: 'liked', kind: 'collection', title: 'Saved', ids: [] }],
  jobs: [{ id: '1'.repeat(64), state: '失败', actualSource: 'NC', title: 'Sample', kind: 'music', bytes: 0 }],
  prefs: { language: 'zh', annualTabEnabled: true, autoCheckUpdates: false, onlineLyrics: false,
    appearanceMode: scale > 1 ? 'light' : 'dark', followOS: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(5000)
  await w.locator('main').waitFor()
  const win = await app.browserWindow(w)
  const cdp = await w.context().newCDPSession(w)
  const focus = enabled => cdp.send('Emulation.setFocusEmulationEnabled', { enabled })
  await focus(true)
  const open = name => w.locator('aside').getByRole('button', { name, exact: true }).click()
  async function check(selector, sizes = [[1280, 860], [800, 610]]) {
    const button = w.locator(selector).first()
    for (const size of sizes) {
      const actual = await win.evaluate((b, size) => {
        b.setContentSize(...size)
        return b.getContentSize()
      }, size)
      await w.waitForFunction(([x, y]) => Math.abs(innerWidth - x) < 2 && Math.abs(innerHeight - y) < 2, actual)
      assert.equal(await w.evaluate(() => devicePixelRatio), scale)
      await button.waitFor()
      console.log(selector, actual, scale)
      await button.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const exit = await watchHover(button)
      await button.press('Tab')
      await w.keyboard.press('Shift+Tab')
      assert.ok(await button.evaluate(el => el.matches(':focus-visible')))
      await focus(false)
      await win.evaluate(b => b.blurWebView())
      await w.waitForFunction(() => !document.hasFocus())
      await win.evaluate(b => b.focusOnWebView())
      await focus(true)
      await w.waitForFunction(() => document.hasFocus())
      await exit()
      assert.ok(await button.evaluate(el => el === document.activeElement))
      await w.keyboard.press('Tab')
    }
    await win.evaluate(b => b.setContentSize(1280, 860))
  }
  await win.evaluate(b => b.setContentSize(1280, 860))
  await open('播放历史')
  await w.getByRole('button', { name: '近 7 天', exact: true }).click()
  // Short history panes replace the period bars with a header shortcut.
  // Verify both layouts and let focus return to the visible control.
  await check('.hist-periods button:enabled', [[1280, 860], [800, 780]])
  await check('.hist-report-alt:enabled', [[800, 610]])
  await open('下载管理')
  await check('.dl-heading .dl-order:visible')
  await open('听歌报告')
  await w.locator('[data-range=all]').click()
  await w.locator('.report-weekdays [data-value=matrix]').click()
  await check('.week-matrix .insight-single:enabled')
} finally {
  await app.close()
}
