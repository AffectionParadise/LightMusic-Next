// Real, anonymous catalogue and UI. Never starts a track or logs search results.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-public-catalogue-'))
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [],
    queue: [],
    prefs: {
      reduce: true,
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      autoResume: false,
      languageSystem: false,
      language: 'zh'
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
let app = await launch()
try {
  const search = async () => {
    const page = await app.firstWindow()
    await page.locator('main').waitFor()
    if (!(await page.locator('.search-page').count()))
      await page.locator('aside .nav').filter({ hasText: '搜索' }).click()
    return page
  }
  let w = await search()
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const input = w.locator('.search-field input')
  const suggestions = w.locator('#lookup-suggestions [role=option]')

  await set({
    rememberSources: false,
    defaultSource: 'QS',
    hotSearch: true,
    hotSearchColumns: 3,
    suggest: false,
    pageSize: 15,
    searchLimit: 1,
    rememberSearchText: true
  })
  await w.waitForFunction(
    () => document.querySelector('.search-page .source-picker select')?.value === 'QS'
  )
  const terms = w.locator('.trending-terms[data-columns="3"] button')
  await terms.first().waitFor()
  assert.ok(await terms.count())
  console.log('QS trends', await terms.count())
  await set({ hotSearch: false, suggest: true })
  await w.locator('.trending-section').waitFor({ state: 'hidden' })
  await input.fill('春天')
  await suggestions.first().waitFor()
  console.log('QS suggestions', await suggestions.count())
  await set({ suggest: false })
  await suggestions.first().waitFor({ state: 'hidden' })
  await input.press('Enter')
  const area = w.locator('.search-page .scroll:has(.track.item)')
  await area.waitFor()
  assert.equal(await area.evaluate((e) => e.firstElementChild.style.height), '960px')
  for (const size of [1920, 2880]) {
    await area.evaluate((e) => {
      e.scrollTop = e.scrollHeight
    })
    await w.waitForFunction(
      (px) =>
        document.querySelector('.search-page .scroll:has(.track.item)')?.firstElementChild.style.height ===
        px,
      size + 'px'
    )
  }
  console.log('PASS QS 15, 30, 45')
  await input.fill('夏天')
  await input.press('Enter')
  await w.locator('.lookup-term[data-tip="夏天"]').waitFor()
  await w.locator('.lookup-busy').waitFor({ state: 'hidden' })
  await area.waitFor()
  assert.deepEqual(await w.evaluate(async () => (await window.light.initial()).searches), ['夏天'])
  await input.fill('本机草稿')
  await w.waitForTimeout(550)
  await app.close()
  app = await launch()
  w = await search()
  const first = await w.evaluate(() => window.light.initial())
  assert.equal(first.prefs.defaultSource, 'QS')
  assert.equal(first.prefs.pageSize, 15)
  assert.equal(first.prefs.searchLimit, 1)
  assert.equal(first.prefs.hotSearchColumns, 3)
  assert.equal(first.prefs.suggest, false)
  assert.equal(first.prefs.hotSearch, false)
  assert.deepEqual(first.searches, ['夏天'])
  assert.equal(await w.locator('.lookup-field input').inputValue(), '本机草稿')
  assert.equal(await w.locator('.lookup-term').count(), 0)
  assert.ok(!first.playing)
  console.log('PASS draft without autosubmit and latest term only')
  await set({ searchLimit: 0 })
  await w.locator('.lookup-field input').fill('停用后草稿')
  await w.waitForTimeout(550)
  await app.close()
  app = await launch()
  w = await search()
  const last = await w.evaluate(() => window.light.initial())
  assert.equal(last.prefs.searchLimit, 0)
  assert.deepEqual(last.searches, [])
  assert.equal(await w.locator('.lookup-field input').inputValue(), '')
  console.log('PASS zero limit clears history and disables drafts')
} finally {
  await app.close()
}
