// Real anonymous metadata, actual IPC and local favorites in a disposable library.
// No login, media playback or writes to YinYueTai.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { recommendationTab } from '../e2e/recommendation-tab.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-yy-catalogue-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
async function open() {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const page = await app.firstWindow()
  await page.waitForSelector('main')
  return page
}
try {
  let page = await open()
  const discover = (kind, term = '', n = 1) =>
    page.evaluate(([kind, term, n]) => window.light.discover(kind, term, n, 'YY'), [kind, term, n])
  const like = (id, value) =>
    page.evaluate(([id, value]) => window.light.send({ type: 'like', ids: [id], value }), [id, value])
  const bookmark = (id, value) =>
    page.evaluate(
      ([id, value]) => window.light.send({ type: 'favorite', key: 'YY-playlist-' + id, value }),
      [id, value]
    )
  const tag = '本地收藏艺人的 MV'
  assert.equal((await discover('mvTop', tag)).songs.length, 0)
  const seed = (await discover('mv', 'https://share.yinyuetai.com/#/home?id=7054020379878215680')).songs[0]
  assert.ok(seed?.video && seed.source === 'YY')
  await like(seed.id, true)
  const result = await discover('mvTop', tag)
  assert.ok(result.songs.length > 0 && result.songs.every((t) => t.video && t.id !== seed.id))
  console.log('PASS local artist picks', result.songs.length)
  const cards = await discover('recommended')
  const id = cards.items[0].id
  assert.equal(cards.items[0].kind, 'playlist')
  const info = await page.evaluate((id) => window.light.playlistInfo('YY', id), id)
  assert.equal(info?.item.id, id)
  const list = await discover('playlistId', id)
  assert.ok(list.songs.length && list.songs.every((t) => t.video && t.source === 'YY'))
  await bookmark(id, true)
  const saved = async () =>
    page.evaluate(
      (id) =>
        window.light
          .initial()
          .then((s) => s.favorites.some((t) => t.id === id && t.source === 'YY' && t.kind === 'playlist')),
      id
    )
  assert.ok(await saved())
  console.log('PASS playlist details & local bookmark', list.songs.length)
  await page.locator('aside .nav').filter({ hasText: '推荐' }).click()
  await page.getByLabel('推荐音源', { exact: true }).selectOption('YY')
  await recommendationTab(page, '精选悦单')
  await page.locator('.catalogue-scroll .tile').first().waitFor()
  await recommendationTab(page, '热门 MV')
  const filter = page.getByLabel('筛选推荐分类', { exact: true })
  await filter.waitFor()
  const choice = filter.getByRole('button', { name: tag, exact: true })
  if (await choice.isVisible()) await choice.click()
  else {
    await filter.getByRole('button', { name: '更多筛选' }).click()
    await page.getByRole('menuitemradio', { name: tag, exact: true }).click()
  }
  await page.locator('.catalogue-scroll[aria-busy="false"] .resource-song').first().waitFor()
  assert.equal(await filter.locator('[aria-pressed=true]').innerText(), tag)
  console.log('PASS desktop recommendation tabs and local artist filter')
  await page.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const input = page.locator('.lookup-chrome input[role="combobox"]')
  await input.fill('https://share.yinyuetai.com/#/home?id=7054020379878215680')
  await input.press('Enter')
  await page.locator('.resource-song').filter({ hasText: seed.title }).first().waitFor()
  await input.fill('https://share.yinyuetai.com/#/plshatre?id=' + id)
  await input.press('Enter')
  await page.getByText(info.item.name, { exact: true }).first().waitFor()
  assert.ok(info.tracks > list.songs.length)
  const scroll = page.locator('.catalogue-scroll')
  const rows = scroll.locator('.resource-song.video-card')
  await rows.nth(list.songs.length - 1).waitFor()
  for (let i = 0; i < 10 && (await rows.count()) < info.tracks; i++) {
    const before = await rows.count()
    await scroll.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await rows.nth(before).waitFor()
  }
  await scroll.locator('.lazy-tail').waitFor({ state: 'detached' })
  assert.equal(await rows.count(), info.tracks)
  console.log('PASS public MV and playlist share URLs from search, all', info.tracks, 'playlist rows')
  await app.close()
  page = await open()
  assert.ok(await saved())
  const restored = await discover('mvTop', tag)
  assert.ok(restored.songs.length > 0 && restored.songs.every((t) => t.id !== seed.id))
  await like(seed.id, false)
  await bookmark(id, false)
  assert.equal(await saved(), false)
  assert.equal((await discover('mvTop', tag)).songs.length, 0)
  console.log('PASS restart, saved MV & playlist removal, no stale recommendations')
} finally {
  await app?.close().catch(() => {})
  profile.remove()
}
