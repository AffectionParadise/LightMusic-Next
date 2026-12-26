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
  const bookmarks = '本地收藏悦单里的 MV'
  const suggestions = await discover('mvTop', bookmarks)
  assert.ok(suggestions.songs.length)
  assert.ok(suggestions.songs.every((t) => t.id !== seed.id && list.songs.some((row) => row.id === t.id)))
  console.log('PASS local playlist picks', suggestions.songs.length)
  console.log('PASS playlist details & local bookmark', list.songs.length)
  await page.locator('aside .nav').filter({ hasText: '推荐' }).click()
  await page.getByLabel('推荐音源', { exact: true }).selectOption('YY')
  await recommendationTab(page, '精选悦单')
  await page.locator('.catalogue-scroll .tile').first().waitFor()
  const filter = page.getByLabel('筛选推荐分类', { exact: true })
  async function choose(name) {
    await filter.waitFor()
    const choice = filter.getByRole('button', { name, exact: true })
    if (await choice.isVisible()) await choice.click()
    else {
      await filter.getByRole('button', { name: '更多筛选' }).click()
      await page.getByRole('menuitemradio', { name, exact: true }).click()
    }
  }
  await app.evaluate(({ app, session }) => {
    const website = session.fromPartition('persist:source-website-YY', { cache: false })
    app.yyReaders = []
    app.on('browser-window-created', (_event, win) => {
      if (win.webContents.session !== website) return
      const prefs = win.webContents.getLastWebPreferences()
      app.yyReaders.push(!win.isVisible() && prefs.sandbox && prefs.contextIsolation && !prefs.nodeIntegration)
    })
  })
  for (const name of ['韩语 · 官网会话', '音悦人 · 官网会话']) {
    await choose(name)
    await page.locator('.catalogue-scroll[aria-busy="false"] .tile').first().waitFor()
    const unique = new Set()
    for (let n = 1; n <= 6; n++) {
      const result = await discover('recommended', name, n)
      assert.ok(result.items.length && !result.failed?.length)
      for (const item of result.items) {
        assert.equal(item.kind, 'playlist')
        assert.equal(item.source, 'YY')
        assert.ok(!unique.has(item.id))
        unique.add(item.id)
      }
      if (!result.more) break
    }
    assert.ok(unique.size)
    console.log('PASS live website channel', name, unique.size)
  }
  assert.deepEqual(await app.evaluate(({ app }) => app.yyReaders), [true, true])
  assert.equal(
    await app.evaluate(
      ({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().filter((w) =>
          w.webContents.getURL().startsWith('https://www.yinyuetai.com/')
        ).length
    ),
    0
  )
  await recommendationTab(page, '热门 MV')
  await choose(tag)
  await page.locator('.catalogue-scroll[aria-busy="false"] .resource-song').first().waitFor()
  assert.equal(await filter.locator('[aria-pressed=true]').innerText(), tag)
  console.log('PASS desktop recommendation tabs and local artist filter')
  await page.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const input = page.locator('.lookup-chrome input[role="combobox"]')
  for (const [kind, keyword, card] of [
    ['playlist', 'KCON', '.tile'],
    ['mv', 'aespa', '.video-card'],
    ['mv', '房东的猫', '.video-card']
  ]) {
    await page.getByLabel('搜索类型', { exact: true }).selectOption(kind)
    await page.getByLabel('搜索音源', { exact: true }).selectOption('YY')
    await input.fill(keyword)
    await input.press('Enter')
    await page
      .locator('.catalogue-scroll ' + card)
      .filter({ hasText: new RegExp(keyword, 'i') })
      .first()
      .waitFor()
    if (keyword === '房东的猫') {
      const results = page.locator('.catalogue-scroll .video-card')
      await results.nth(29).waitFor()
      await results.nth(29).scrollIntoViewIfNeeded()
      await results.nth(30).waitFor()
      console.log('PASS artist search beyond the first 30 rows')
    }
    console.log('PASS keyword search', kind, keyword)
  }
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
  assert.equal((await discover('mvTop', bookmarks)).songs.length, 0)
  assert.equal((await discover('mvTop', tag)).songs.length, 0)
  console.log('PASS restart, saved MV & playlist removal, no stale recommendations')
} finally {
  await app?.close().catch(() => {})
  profile.remove()
}
