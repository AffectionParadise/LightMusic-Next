// Opt-in live check. Run after npm run build. Uses a temporary profile, no playback.
import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'LightMusic 推荐筛选 ')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
let w
try {
  w = await app.firstWindow()
  w.setDefaultTimeout(20000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const src = w.getByLabel('推荐音源', { exact: true }),
    tag = w.getByLabel('筛选推荐分类', { exact: true })
  async function choose(source, name, term) {
    if ((await src.inputValue()) !== source) await src.selectOption(source)
    const button = w.locator('.browse-nav').getByText(name, { exact: true })
    if (!(await button.count())) {
      await w.locator('.browse-nav .browse-more').click()
      await w.getByRole('menuitemradio', { name, exact: true }).click()
    } else await button.click()
    await w.locator('.catalogue-scroll[aria-busy="false"]').waitFor()
    await tag.waitFor()
    const filter = tag.getByRole('button', { name: term, exact: true })
    if (await filter.count()) await filter.click()
    else {
      await tag.getByRole('button', { name: '更多筛选' }).click()
      await w.getByRole('menuitemradio', { name: term, exact: true }).click()
    }
    await w.waitForFunction(
      () => document.querySelector('.catalogue-scroll')?.getAttribute('aria-busy') === 'false'
    )
    assert.equal(await tag.locator('[aria-pressed=true]').innerText(), term)
    const count = await w.locator('.resource-song,.catalogue-scroll .tile').count()
    console.log(
      source,
      name,
      term,
      'visible tags',
      await tag.locator('.choice-item').count(),
      'rows',
      count,
      'title',
      await w.locator('.discoveryTitle strong').first().innerText()
    )
    assert(count > 0)
  }
  await choose('NC', '新歌', '流行')
  const leaders = w.locator('.song-results .resource-song[data-leader]')
  assert.deepEqual(
    await leaders.evaluateAll((rows) => rows.slice(0, 3).map((row) => row.dataset.leader)),
    ['1', '2', '3']
  )
  await w.locator('.catalogue-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await w.locator('.resource-song').nth(30).waitFor()
  assert.equal(await tag.locator('[aria-pressed=true]').innerText(), '流行')
  assert((await w.locator('.resource-song').count()) > 0)
  await choose('KG', '推荐歌单', '学习')
  await choose('KW', '热门歌手', '华语女')
  await choose('ME', '热门电台', '全一期')
  await choose('QQ', '新 MV', '综艺')
  await choose('DB', '电影与游戏', '动作')
  await choose('XM', '热门电台', '新品榜 - 有声书')
  await choose('ALL', '新碟', '华语')
  console.log('errors', errors)
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(
    await w
      ?.locator('main')
      .innerText()
      .then((t) => t.slice(0, 260))
  )
  throw e
} finally {
  await app.close()
}
