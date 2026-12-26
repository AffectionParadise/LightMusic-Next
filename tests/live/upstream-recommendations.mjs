// Run after build. No signed-in sessions, playback or downloads.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { recommendationTab } from '../e2e/recommendation-tab.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-upstream-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (error) => errors.push(error.name))
  w.setDefaultTimeout(17000)
  await w.waitForSelector('main')
  await w.locator('aside .nav').filter({ hasText: '推荐' }).first().click()
  const root = w.locator('.discover-page:visible')
  const source = root.locator('select.station')
  const tags = root.getByLabel('筛选推荐分类', { exact: true })
  const active = root.locator('.browse-nav [aria-current]')
  const ready = () => root.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  for (const [site, title, term] of [
    ['FS', '新歌', '翻唱精选 · 民谣'],
    ['FS', '热门歌曲', '原创榜'],
    ['FS', '推荐歌单', '首页热门歌单'],
    ['KW', '新歌', '首页新单曲'],
    ['KW', '新 MV', '首页热门 MV'],
    ['MG', '推荐歌单', '首页精选歌单'],
    ['NC', '热门电台', '分类精选电台'],
    ['DB', '新碟', '豆瓣新碟榜'],
    ['QS', '热门歌曲'],
    ['QS', '新歌']
  ]) {
    console.log('opening', site, title, term || '')
    if ((await source.inputValue()) !== site) await source.selectOption(site)
    await ready()
    if ((await active.innerText()) !== title) await recommendationTab(w, title)
    await ready()
    if (term) {
      await tags.waitFor()
      const option = tags.getByRole('button', { name: term, exact: true })
      if (await option.isVisible()) await option.click()
      else {
        await tags.locator('.browse-more').click()
        await w.getByRole('menuitemradio', { name: term, exact: true }).press('Enter')
      }
      await tags.locator('[aria-pressed=true]').filter({ hasText: term }).waitFor()
      await ready()
    }
    const rows = root.locator('.catalogue-scroll [data-result-id]')
    await rows.first().waitFor()
    assert.equal(await source.inputValue(), site)
    const ids = await rows.evaluateAll((list) => list.map((el) => el.dataset.resultId))
    assert.ok(ids.length && ids.every(Boolean))
    console.log('PASS', site, title, ids.length)
  }
  assert.deepEqual(errors, [])
} finally {
  await app?.close()
  profile.remove()
}
