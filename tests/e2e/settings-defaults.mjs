import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempSync(join(tmpdir(), 'lm-page-defaults-'))
const shots = resolve('.scratch/runs/settings-defaults')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const samples = {
  appearance: { compact: true, showMotto: true },
  lyrics: { translation: false, deskCountdown: true },
  mini: { miniWidth: 530 },
  desktop: { close: 'exit' },
  playback: { smoothPause: false, pauseFadeMs: 240, mixThreads: 5, pipLock: false, pipSnap: false, rememberPip: false },
  output: { pauseOnDisconnect: true },
  local: { historyPrivate: true },
  sources: { autoUpgrade: false, downloadSwitchAudioOnly: true },
  search: { hotSearchColumns: 3, searchLimit: 40, highlightSearchResults: false },
  downloads: { downloadLyrics: false },
  shortcuts: { shortcutsOn: false },
  network: { mediaTimeout: 29 },
  storage: { cacheLimit: 256 },
  about: { updateChannel: 'preview' },
  developer: { memoryInterval: 5 },
  graphics: { reduce: true },
  general: { autoCheckUpdates: false }
}
const applied = Object.assign({ volume: 0.27, rememberSources: true, rememberLibraryPage: true }, ...Object.values(samples))
const searches = Array.from({ length: 35 }, (_, index) => 'Search ' + index)
writeFileSync(join(profile, 'library.json'), JSON.stringify({ version: 1, lists: [], data: {}, prefs: applied, searches }))
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const errors = []
w.on('pageerror', error => errors.push(error.message))
const button = name => w.getByRole('button', { name, exact: true }).first()
const reset = w.locator('.pref-page-reset')
const prompt = w.locator('dialog.decision[open]')
const snapshot = () => w.evaluate(async () => {
  const { prefs, scenes } = await window.light.initial()
  return { prefs, scenes }
})
const send = command => w.evaluate(c => window.light.send(c), command)
const config = () => w.evaluate(async () => (await window.light.integration({ type: 'status' })).config)
const history = () => w.evaluate(async () => (await window.light.initial()).searches)
const go = async page => {
  await w.locator(`.pref-grid nav [data-page="${page}"]`).click()
  await w.locator(`.pref-page[data-page="${page}"]`).waitFor()
}
const confirm = async () => {
  await prompt.locator('[data-answer="confirm"]').click()
  await prompt.waitFor({ state: 'detached' })
  await w.locator('.pref-page-reset[aria-disabled="true"][aria-busy="false"]').waitFor()
  const active = reset.locator('[role="status"] > [aria-hidden="false"]')
  assert.match((await active.innerText()).trim(), /^(已恢复默认值|恢复本页默认值|Defaults restored|Reset this page|已恢复|恢复|Done|Reset)$/)
}
try {
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  const picture = { source: 'solid', motion: 'still', hue: 0, shade: 36, blur: 19, saturation: 100, brightness: 100 }
  await send({ type: 'picture', key: 'home', value: picture })
  const defaultConfig = await config()
  await w.evaluate(() => window.light.integration({ type: 'configure', patch: { size: 66, translations: false } }))
  const original = await snapshot()
  const originalConfig = await config()
  assert.equal(originalConfig.size, 66)
  assert.equal(original.scenes.home.shade, 36)
  await button('设置').click()
  await go('appearance')
  assert.equal(await reset.locator('.pref-reset-count').textContent(), '2')
  await w.screenshot({ path: join(shots, 'appearance.png') })
  await reset.focus()
  await w.keyboard.press('Enter')
  await prompt.waitFor()
  assert.equal(await prompt.locator('.decision-items li').count(), 2)
  assert.match(await prompt.locator('.decision-items').innerText(), /侧栏显示一言/)
  await w.screenshot({ path: join(shots, 'confirm.png') })
  await w.keyboard.press('Escape')
  await prompt.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.activeElement?.matches('.pref-page-reset'))
  assert.deepEqual(await snapshot(), original)
  assert.ok(await send({ type: 'resetSettingsPage', page: 'appearance', id: '61044893-fd46-4fb1-b180-361f7582993e' }))
  assert.deepEqual(await snapshot(), original)
  await go('engine')
  assert.equal(await reset.count(), 0)
  const search = w.locator('.pref-search input')
  await search.fill('歌词')
  await w.locator('.pref-results').waitFor()
  assert.equal(await reset.count(), 0)
  await search.press('Escape')
  console.log('PASS keyboard cancellation, focus, stale session, read-only page and search')
  await go('themes')
  await reset.click()
  await confirm()
  assert.deepEqual(await snapshot(), { ...original, scenes: {} })
  await send({ type: 'settings', patch: { cardMaterial: 'liquid', cardTint: 2, barStyle: 'aurora' } })
  await w.locator('main[data-card-material="liquid"][data-card-tint="2"]').waitFor()
  await reset.click()
  await confirm()
  await w.locator('main[data-card-material="classic"][data-card-tint="1"]').waitFor()
  assert.equal((await snapshot()).prefs.barStyle, 'frosted')
  assert.deepEqual(await snapshot(), { ...original, scenes: {} })
  await go('connections')
  await reset.click()
  await confirm()
  assert.deepEqual(await config(), defaultConfig)
  console.log('PASS scene-only reset and separate integration store')
  const expected = structuredClone(original.prefs)
  for (const [page, changed] of Object.entries(samples)) {
    await go(page)
    let layout
    if (page === 'sources') {
      const audioOnly = w.getByRole('checkbox', { name: '下载换源时仅替换音频链接' })
      assert(await audioOnly.isChecked())
      await audioOnly.click()
      await w.waitForFunction(async () => !(await window.light.initial()).prefs.downloadSwitchAudioOnly)
      await audioOnly.click()
      await w.waitForFunction(async () => (await window.light.initial()).prefs.downloadSwitchAudioOnly)
      assert.equal((await snapshot()).prefs.downloadSwitch, false)
    }
    if (page === 'graphics') {
      await send({ type: 'settings', patch: { language: 'en', theme: 'day' } })
      expected.language = 'en'
      expected.theme = 'day'
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
        .find(win => win.webContents.getURL().endsWith('#main')).setContentSize(690, 490))
      await button('Reset this page').waitFor()
      await w.screenshot({ path: join(shots, 'narrow.png') })
      assert(await w.locator('.pref-page-heading').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      const win = await app.browserWindow(w)
      await win.evaluate(b => {
        b.setContentSize(920, 720)
        b.webContents.setZoomFactor(2)
      })
      await reset.locator('[aria-hidden="false"] .reset-short').waitFor()
      // 按压会轻微缩放按钮，使用排版坐标检查确认、取消、计数归零和成功反馈收起时的跳变。
      layout = await reset.evaluateHandle(el => {
        const page = el.closest('.pref-content').querySelector('.pref-page')
        const frames = []
        let id
        function measure() {
          frames.push([el.offsetLeft, el.offsetWidth, page.offsetTop, el.scrollWidth - el.clientWidth])
          id = requestAnimationFrame(measure)
        }
        measure()
        return () => {
          cancelAnimationFrame(id)
          return frames
        }
      })
      await reset.press('Enter')
      await prompt.waitFor()
      await w.keyboard.press('Escape')
      await prompt.waitFor({ state: 'detached' })
      await w.waitForFunction(() => document.activeElement?.matches('.pref-page-reset[aria-busy="false"]'))
    }
    assert(await reset.isEnabled(), page + ' unexpectedly at default')
    await reset.click()
    if (page === 'local') assert.match(await prompt.innerText(), /隐私播放/)
    if (page === 'storage') assert.match(await prompt.innerText(), /缓存/)
    if (page === 'search') {
      assert.match(await prompt.innerText(), /无法还原/)
      assert.equal(await prompt.getAttribute('data-danger'), 'true')
      await prompt.locator('[data-answer="cancel"]').click()
      assert.deepEqual(await history(), searches)
      await reset.click()
    }
    await confirm()
    if (layout) {
      await reset.locator('[role="status"] > :last-child[aria-hidden="false"]').waitFor()
      await reset.locator('[role="status"] > :first-child[aria-hidden="false"]').waitFor()
      await reset.evaluate(el => Promise.allSettled(el.getAnimations({ subtree: true }).map(a => a.finished)))
      const frames = await layout.evaluate(stop => stop())
      await layout.dispose()
      assert.ok(frames.length > 2 && frames.every(row => row[3] <= 1))
      for (const column of [0, 1, 2]) {
        const values = frames.map(row => row[column])
        assert.ok(Math.max(...values) - Math.min(...values) <= 1, 'reset layout: ' + column)
      }
      console.log('PASS reset layout at 200%', frames.length, frames[0])
      const win = await app.browserWindow(w)
      await win.evaluate(b => {
        b.webContents.setZoomFactor(1)
        b.setContentSize(690, 490)
      })
    }
    if (page === 'search') assert.deepEqual(await history(), searches.slice(0, 30))
    const { prefs } = await snapshot()
    for (const key of Object.keys(changed)) {
      if (key !== 'smoothPause') assert.notEqual(prefs[key], changed[key], page + '.' + key)
      expected[key] = prefs[key]
    }
    if (page === 'general') {
      assert.equal(prefs.language, 'zh')
      expected.language = 'zh'
    }
    assert.deepEqual(prefs, expected, page + ' changed unrelated settings')
    console.log('PASS', page)
  }
  await button('还原设置').click()
  await w.locator('.backdrop.settings').waitFor({ state: 'detached' })
  assert.deepEqual(await snapshot(), original)
  assert.deepEqual(await config(), originalConfig)
  assert.deepEqual(errors, [])
  console.log('PASS session revert after all 19 page resets')
} catch (error) {
  await w.screenshot({ path: join(shots, 'failure.png') }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
