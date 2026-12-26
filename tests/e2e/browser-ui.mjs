import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { checkControls } from '../helpers/browser-ui.mjs'

using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-control-audit-'))
const prefs = {
  autoCheckUpdates: false,
  hotSearch: false,
  suggest: false,
  onlineLyrics: false,
  reduce: true
}
for (const page of ['annual', 'recommend', 'rank', 'playlist', 'album', 'artist', 'radio', 'mv', 'user'])
  prefs[page + 'TabEnabled'] = true
writeFileSync(join(temp.path, 'library.json'), JSON.stringify({ version: 1, lists: [], data: {}, prefs }))
const env = { ...process.env, LIGHTMUSIC_PROFILE: temp.path, LIGHTMUSIC_TEST_WINDOWS: process.env.LIGHTMUSIC_TEST_WINDOWS || 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  await app.evaluate(() => {
    globalThis.fetch = async () => new Response(null, { status: 503 })
  })
  const win = await app.browserWindow(w)
  assert.equal(await win.evaluate((b) => b.webContents.getLastWebPreferences().disableDialogs), true)
  const nav = w.locator('.library > aside button.nav:not(.playlist-nav)')
  await nav.first().waitFor()
  const pages = await nav.count()
  assert.ok(pages >= 15, pages + ' visible navigation entries')
  for (const [width, height, scale, language, theme] of [
    [1180, 800, 1, 'zh', 'default'],
    [920, 650, 1.25, 'en', 'day'],
    [690, 490, 1.5, 'zh', 'day'],
    [690, 490, 2, 'en', 'default']
  ]) {
    await win.evaluate(
      (b, [width, height, scale]) => {
        b.setSize(width, height)
        b.webContents.setZoomFactor(scale)
      },
      [width, height, scale]
    )
    await w.evaluate((patch) => window.light.send({ type: 'settings', patch }), { language, theme })
    await w.locator(theme === 'day' ? 'main.light' : 'main.dark').waitFor()
    for (const item of await nav.all()) {
      await item.click()
      await item.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
      )
      assert.equal(await item.getAttribute('aria-current'), 'page', await item.getAttribute('aria-label'))
      await checkControls(w, 'navigation ' + (await item.getAttribute('aria-label')) + ' ' + scale)
    }
    await nav.first().click()
    const target = nav.nth(1)
    await nav.first().focus()
    await w.keyboard.press('Tab')
    const ring = () =>
      target.evaluate((el) => [
        el.matches(':focus-visible'),
        getComputedStyle(el).outlineStyle,
        // Chromium snaps the two CSS pixels down to whole device pixels.
        Math.round(parseFloat(getComputedStyle(el).outlineWidth) * devicePixelRatio)
      ])
    assert.deepEqual(await ring(), [true, 'solid', await w.evaluate(() => Math.floor(2 * devicePixelRatio))])
    await target.click()
    assert.equal((await ring())[1], 'none')
    await w.keyboard.press('Shift+Tab')
    await w.keyboard.press('Tab')
    assert.equal((await ring())[1], 'solid')
    assert.equal(await target.getAttribute('data-pointer-focus'), null)
    const selection = await target.evaluate((el) => [
      getComputedStyle(el, '::selection').backgroundColor,
      getComputedStyle(el, '::selection').color
    ])
    assert.notEqual(selection[0], 'rgba(0, 0, 0, 0)')
    assert.notEqual(selection[0], selection[1])
    // Inspect the real IPC confirmation without a downloaded model or a deletion.
    await w.evaluate(() => {
      void window.light.send({ type: 'mixFile', action: 'trash', model: 1 })
    })
    const prompt = w.locator('dialog.decision[open]')
    await prompt.getByText('S-KEY', { exact: true }).waitFor()
    await prompt.locator('[data-answer="cancel"]:focus').waitFor()
    await checkControls(w, 'AutoMix confirmation')
    await w.keyboard.press('Escape')
    await prompt.waitFor({ state: 'hidden' })
    console.log('PASS', pages, 'pages and keyboard/pointer focus at', scale, language, theme)
  }
  await w.emulateMedia({ forcedColors: 'active' })
  await nav.first().focus()
  await w.keyboard.press('Tab')
  assert.ok(
    await nav
      .nth(1)
      .evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'solid')
  )
  await checkControls(w, 'forced colors')
  console.log('PASS forced-color focus')
} finally {
  await app.close()
}
