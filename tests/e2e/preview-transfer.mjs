// The pointer can be cancelled or remain stationary when a different
// window is activated. Preview-only state must end without pointermove.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-previews-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
delete env.ELECTRON_RENDERER_URL
const id = 'track'
const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1)
const en = process.env.LIGHTMUSIC_TEST_LANGUAGE === 'en'
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    history: [id],
    current: id,
    queue: [{ id, key: id }],
    data: {
      [id]: {
        id,
        title: 'Sky',
        artist: 'Day',
        path: join(profile.path, id + '.wav'),
        filename: id + '.wav',
        duration: 80,
        qualityChecked: true
      }
    },
    lists: [{ id: 'local', kind: 'local', title: 'Local', ids: [id] }],
    prefs: {
      autoResume: false,
      hotSearch: false,
      suggest: false,
      onlineLyrics: false,
      autoCheckUpdates: false,
      coverTilt: true,
      coverBounce: false,
      followSystemMotion: false,
      reduce: false,
      languageSystem: false,
      language: en ? 'en' : 'zh',
      annualTabEnabled: true,
      appearanceMode: en ? 'light' : 'dark',
      followOS: false,
      memoryMonitor: true,
      memoryInterval: 1,
      memoryLogEnabled: false
    }
  })
)
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale]
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  await w.locator('main').waitFor()
  const win = await app.browserWindow(w)
  const cdp = await w.context().newCDPSession(w)
  await win.evaluate((b, size) => b.setContentSize(...size), en ? [960, 680] : [1250, 800])
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  const focus = async () => {
    await win.evaluate((b) => b.focusOnWebView())
    await w.waitForFunction(() => document.hasFocus())
  }
  await focus()
  const failures = []
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  console.log('preview viewport', await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
  async function check(name, element, active, position) {
    for (const interrupt of ['blur', 'pointercancel']) {
      await w.mouse.move(6, 6)
      await element.hover(position ? { position } : undefined)
      await w.waitForTimeout(120)
      assert.ok(await active(), name + ' did not respond to hover')
      if (interrupt === 'blur') {
        await win.evaluate((b) => b.blurWebView())
        await w.waitForFunction(() => !document.hasFocus())
      } else await element.dispatchEvent('pointercancel', { pointerType: 'mouse' })
      await w.waitForTimeout(160)
      const stuck = await active()
      console.log(name, interrupt, stuck ? 'FAIL' : 'PASS')
      if (stuck) failures.push(name + ' ' + interrupt)
      await focus()
      await w.mouse.move(6, 6)
    }
  }
  await click(en ? 'Listening report' : '听歌报告')
  await w.locator('[data-range=week]').click()
  await w.locator('.report-date').click()
  const picker = w.locator('dialog.date-picker[open]')
  const day = picker.locator('[data-cell]:enabled').nth(13)
  await check('calendar', day, async () => (await picker.locator('[data-preview]').count()) > 0)
  await w.keyboard.press('Escape')
  await picker.waitFor({ state: 'detached' })
  await click(en ? 'Settings' : '设置')
  await click(en ? 'Developer' : '开发者')
  const plot = w.locator('.dev-monitor .dev-trend svg').first()
  const first = w.locator('.dev-monitor .dev-stats small').first()
  await plot.scrollIntoViewIfNeeded()
  await check('memory', plot, async () => (await first.textContent()).includes(':'))
  await w.keyboard.press('Escape')
  await w.locator('.pref-page').waitFor({ state: 'hidden' })
  await set({ cardMode: 'timed', cardSeconds: 2, cardOnHome: true })
  const card = w.locator('.song-card-bounds .song-card')
  await card.hover()
  await card.dispatchEvent('pointercancel', { pointerType: 'mouse' })
  await w.waitForTimeout(2300)
  const stale = await card.evaluate((e) => !e.hasAttribute('data-expired'))
  if (stale) failures.push('song card')
  console.log('song card', stale ? 'FAIL' : 'PASS')
  await set({ cardMode: 'off' })
  await w.locator('button.open-cover').click()
  const cover = w.locator('.album .cover')
  await cover.waitFor()
  await w.waitForTimeout(650)
  await check('cover', cover, () => cover.evaluate((e) => !!e.style.transform), { x: 42, y: 50 })
  assert.deepEqual(failures, [])
} finally {
  await app.close()
}
