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
    await page.locator('aside .nav').filter({ hasText: '搜索' }).click()
    return page
  }
  let w = await search()
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const input = w.locator('.search-field input')
  const picker = w.locator('.search-page .source-picker select')
  const suggestions = w.locator('#lookup-suggestions [role=option]')
  for (const [source, columns] of [
    ['NC', 2],
    ['KG', 3],
    ['QQ', 2]
  ]) {
    await set({
      rememberSources: false,
      defaultSource: source,
      hotSearch: true,
      hotSearchColumns: columns,
      suggest: false
    })
    await w.waitForFunction(
      (s) => document.querySelector('.search-page .source-picker select').value === s,
      source
    )
    const terms = w.locator('.trending-terms[data-columns="' + columns + '"] button')
    await terms.first().waitFor()
    const rows = await terms.count()
    await set({ hotSearch: false, suggest: true })
    await w.locator('.trending-section').waitFor({ state: 'hidden' })
    await input.fill('春天')
    await suggestions.first().waitFor()
    const count = await suggestions.count()
    await set({ suggest: false })
    await suggestions.first().waitFor({ state: 'hidden' })
    console.log(source, 'columns', columns, 'hot search', rows, 'suggestions', count)
    await input.fill('')
  }
  await set({ rememberSources: true, pageSize: 15, commentPageSize: 10 })
  await picker.selectOption('NC')
  await input.fill('春天')
  await input.press('Enter')
  const area = w.locator('.search-page .scroll:has(.track.item)')
  await area.waitFor()
  const height = () => area.evaluate((e) => e.firstElementChild.style.height)
  console.log('first page', await height())
  assert.equal(await height(), '960px')
  await area.evaluate((e) => {
    e.scrollTop = e.scrollHeight
  })
  await w.waitForFunction(
    () =>
      document.querySelector('.search-page .scroll:has(.track.item)').firstElementChild.style.height ===
      '1920px'
  )
  await area.evaluate((e) => {
    e.scrollTop = 0
  })
  await area.locator('.track.item').first().click({ button: 'right' })
  await w.getByRole('menuitem', { name: '歌曲评论' }).click()
  const comments = w.locator('.comment-panel .body')
  await w.waitForFunction(() => document.querySelectorAll('.comment-row').length === 10)
  await comments.evaluate((e) => {
    e.scrollTop = e.scrollHeight
  })
  await w.waitForFunction(() => document.querySelectorAll('.comment-row').length === 20)
  console.log('PASS catalogue 15/30 comments 10/20')
  await w.keyboard.press('Escape')
  await app.close()
  app = await launch()
  w = await search()
  const state = await w.evaluate(() => window.light.initial())
  assert.equal(state.prefs.pageSize, 15)
  assert.equal(state.prefs.commentPageSize, 10)
  assert.equal(await w.locator('.search-page .source-picker select').inputValue(), 'NC')
  assert.ok(!state.playing)
  console.log('PASS selected source and pagination preserved after restart')
} finally {
  await app.close()
}
