// Run after npm run build. All launches share this test's temporary profile.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { recommendationTab } from './recommendation-tab.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-browse-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const file = join(profile.path, 'library.json')
const ids = Array.from({ length: 220 }, (_, i) => i.toString(16).padStart(64, '0'))
const data = Object.fromEntries(ids.map((id, i) => [id, {
  id, path: join(profile.path, id + '.wav'), filename: i + '.wav', title: '样本 ' + i,
  artist: '乐手 ' + i, album: '专辑 ' + i, duration: 150, format: 'WAV',
  addedAt: i + 1, coverChecked: true, qualityChecked: true
}]))
writeFileSync(file, JSON.stringify({
  version: 1, data,
  jobs: [{ id: ids[0], title: '样本', state: '已完成', kind: 'music', bytes: 1, total: 1 }],
  prefs: { reduce: true, rememberLibraryPage: true, rememberSources: true, autoCheckUpdates: false,
    followOS: false, language: 'zh', hotSearch: false, suggest: false, onlineLyrics: false },
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] },
    { id: 'saved-playlist', kind: 'local', title: '样本歌单', ids }
  ]
}))
const errors = []
let app, w
const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
const button = (name) => w.getByRole('button', { name, exact: true }).first()
const nav = (name) => w.locator('aside .nav').filter({ hasText: name }).first().click()
const shot = async (name) => {
  if (!env.LIGHTMUSIC_SHOTS) return
  mkdirSync(env.LIGHTMUSIC_SHOTS, { recursive: true })
  await w.screenshot({ path: join(env.LIGHTMUSIC_SHOTS, 'memory-' + name + '.png') })
}
const launch = async () => {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  w = await app.firstWindow()
  w.setDefaultTimeout(7500)
  w.on('pageerror', (e) => errors.push(e.message))
  await w.locator('main').waitFor()
  await w.locator('aside .nav').first().waitFor()
}
const restart = async () => {
  await app.close()
  app = undefined
  await launch()
}
const general = async () => {
  await button('设置').click()
  await w.locator('.pref-grid nav [data-page=general]').click()
  await w.locator('.startup-preview').waitFor()
}
const close = async () => {
  await w.keyboard.press('Escape')
  await w.locator('.pref-grid').waitFor({ state: 'hidden' })
}
const rows = () => w.locator('.scroll:has([data-row])').first()
try {
  await launch()
  await nav('样本歌单')
  await rows().waitFor()
  const y = await rows().evaluate((node) => (node.scrollTop = 1345, node.scrollTop))
  assert.ok(y > 0)
  await w.waitForFunction(() => document.querySelector('[data-row="20"]'))
  await nav('下载管理')
  await w.locator('.dl-tabs button').filter({ hasText: '已完成' }).click()
  await nav('样本歌单')
  await rows().waitFor()
  assert.ok(Math.abs(await rows().evaluate((n) => n.scrollTop) - y) <= 1, 'switch back to playlist')
  await restart()
  await rows().waitFor()
  assert.match(await w.locator('aside .nav[aria-current=page]').first().innerText(), /样本歌单/)
  assert.ok(Math.abs(await rows().evaluate((n) => n.scrollTop) - y) <= 1, 'restart playlist scroll')
  await nav('下载管理')
  assert.match(await w.locator('.dl-tabs [aria-pressed=true]').innerText(), /已完成/)
  console.log('PASS real restart: playlist position and Downloads tab')
  await general()
  assert.match(await w.locator('.startup-preview').innerText(), /下载管理/)
  await shot('startup')
  await button('固定页面').click()
  await w.locator('[data-pref=fixedPage] select').selectOption('discover')
  await w.locator('[data-pref=fixedSource] select').selectOption('KG')
  await w.locator('[data-pref=fixedSection] select').selectOption('rank')
  await w.locator('.startup-preview').filter({ hasText: '榜单' }).waitFor()
  await w.locator('[data-pref=fixedSection] select').selectOption('kgSheetsId')
  await w.locator('.startup-preview').filter({ hasText: '曲谱目录' }).waitFor()
  await w.locator('[data-pref=fixedPage] select').selectOption('liked')
  await w.locator('[data-pref=fixedSection] select').selectOption('album')
  await w.locator('.startup-preview').filter({ hasText: '专辑' }).waitFor()
  await shot('fixed')
  await close()
  await restart()
  await w.locator('.favorite-tabs [aria-current]').filter({ hasText: '专辑' }).waitFor()
  await button('设置').click()
  await w.locator('.pref-page[data-page=general]').waitFor()
  await w.locator('[data-pref=fixedPage] select').selectOption('downloads')
  await w.locator('[data-pref=fixedSection] select').selectOption('all')
  await close()
  await restart()
  assert.match(await w.locator('.dl-tabs [aria-pressed=true]').innerText(), /全部/)
  await general()
  await button('默认首页').click()
  await close()
  await restart()
  await rows().waitFor()
  assert.match(await w.locator('aside .nav[aria-current=page]').first().innerText(), /本地音乐/)
  console.log('PASS fixed Favorites / Albums, settings category, default local page')
  await settings({ rememberLibraryPage: true })
  await nav('搜索')
  await w.locator('.lookup-more select').selectOption('album')
  await w.locator('.lookup-field input').fill('private-draft-test')
  await restart()
  await w.locator('.search-page').waitFor()
  assert.equal(await w.locator('.lookup-field input').inputValue(), '')
  assert.equal(await w.locator('[data-kind=album][aria-pressed=true]').count(), 1)
  await settings({ rememberSearchText: true })
  await w.locator('.lookup-field input').fill('saved-draft-test')
  await restart()
  assert.equal(await w.locator('.lookup-field input').inputValue(), 'saved-draft-test')
  assert.equal(await w.locator('.lookup-term').count(), 0)
  console.log('PASS draft opt-in without automatic search')
  const hasPrivatePlayback = await w.evaluate(async () => 'historyPrivate' in (await window.light.initial()).prefs)
  if (hasPrivatePlayback) {
    await settings({ historyPrivate: true })
    await nav('下载管理')
    await w.locator('.dl-tabs button').filter({ hasText: '全部' }).click()
    await settings({ historyPrivate: false })
    await restart()
    await w.locator('.search-page').waitFor()
    await nav('下载管理')
    assert.match(await w.locator('.dl-tabs [aria-pressed=true]').innerText(), /已完成/)
    console.log('PASS private navigation excluded')
  }
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('recommendation-tags')
    ipcMain.handle('recommendation-tags', () => ({ tags: [], failed: [] }))
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async (_, kind, term, page, source) => {
      if (kind === 'singers') {
        if (globalThis.holdFilter === term) {
          globalThis.holdFilter = undefined
          await new Promise((resolve) => { globalThis.releaseFilter = resolve })
        }
        const items = Array.from({ length: 90 }, (_, i) => ({
          source, kind: 'artist', id: String(i + 1), name: (term || '默认') + '-' + i, by: ''
        }))
        return { items, songs: [], more: false }
      }
      return {
        items: [{ source, kind: 'album', id: '42', name: kind + ':' + term, by: '' }],
        songs: [], more: false, kg: { tags: [{ id: '9', name: '流行' }] }
      }
    })
  })
  const ready = () => w.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  await nav('推荐')
  const station = w.locator('select.station')
  await station.selectOption('KG')
  await ready()
  await recommendationTab(w, '曲谱目录')
  await ready()
  await w.getByLabel('乐器', { exact: true }).selectOption('3')
  await ready()
  await w.getByLabel('曲谱风格').selectOption('9')
  await ready()
  await button('推荐曲谱').click()
  await ready()
  await station.selectOption('QQ')
  await ready()
  await station.selectOption('KG')
  await ready()
  await w.locator('.tile').filter({ hasText: 'rec_3_9' }).waitFor()
  await w.locator('.tile button').first().click()
  await ready()
  await w.keyboard.press('Alt+ArrowLeft')
  await w.locator('.tile').filter({ hasText: 'rec_3_9' }).waitFor()
  await w.reload()
  await w.locator('.tile').filter({ hasText: 'rec_3_9' }).waitFor()
  assert.equal(await station.inputValue(), 'KG')
  console.log('PASS provider switching, nested controls, detail Back and renderer reload')
  await settings({ pageSize: 30 })
  await station.selectOption('QQ')
  await recommendationTab(w, '热门歌手')
  await ready()
  const group = w.locator('.recommendation-filters')
  const pickFilter = (name) => group.getByRole('button', { name, exact: true }).click()
  const pane = w.locator('.catalogue-scroll')
  const tiles = pane.locator('.tile')
  await app.evaluate(() => { globalThis.holdFilter = '男' })
  await pickFilter('男')
  await group.locator('[aria-pressed=true]').filter({ hasText: '男' }).waitFor()
  assert.equal(await tiles.count(), 0, 'pending selection must not show rows for the old filter')
  await pickFilter('组合')
  await ready()
  await app.evaluate(() => globalThis.releaseFilter())
  await tiles.first().filter({ hasText: '组合-0' }).waitFor()
  assert.equal(await group.locator('[aria-pressed=true]').innerText(), '组合')
  const firstEnd = await pane.evaluate((n) => (n.scrollTop = n.scrollHeight, n.scrollTop))
  await tiles.nth(42).waitFor()
  const deep = await pane.evaluate((n, y) => (n.scrollTop = y + 300, n.scrollTop), firstEnd)
  assert.ok(deep > firstEnd + 1)
  await w.reload()
  await tiles.nth(42).filter({ hasText: '组合-42' }).waitFor()
  assert.ok(Math.abs(await pane.evaluate((n) => n.scrollTop) - deep) <= 1)
  await app.evaluate(() => { globalThis.holdFilter = '女' })
  await pickFilter('女')
  await w.locator('.catalogue-scroll[aria-busy=true]').waitFor()
  await w.reload()
  await tiles.first().filter({ hasText: '女-0' }).waitFor()
  await app.evaluate(() => globalThis.releaseFilter())
  assert.equal(await group.locator('[aria-pressed=true]').innerText(), '女')
  assert.equal(await pane.evaluate((n) => n.scrollTop), 0, 'different filters have independent scroll positions')
  console.log('PASS pending filter, late response, deep scroll and filter isolation')
  await general()
  await w.locator('.browse-management select').selectOption('online.')
  await w.locator('.browse-management button').click()
  await button('确认清除').click()
  await w.locator('.browse-management [role=status]').filter({ hasText: '已清除' }).waitFor()
  const cleared = await w.evaluate(() => JSON.parse(localStorage.getItem('lightmusic.browse.v1')))
  assert.ok(cleared.some((row) => row.key === 'downloads.group'))
  assert.ok(!cleared.some((row) => row.key.startsWith('online.')))
  await w.locator('.browse-management select').selectOption('')
  await w.locator('.browse-management button').click()
  await button('确认清除').click()
  await w.locator('.browse-management [role=status]').filter({ hasText: '已清除' }).waitFor()
  await restart()
  await rows().waitFor()
  await nav('搜索')
  assert.equal(await w.locator('.lookup-field input').inputValue(), '')
  assert.equal(Object.keys(JSON.parse(readFileSync(file, 'utf8')).data).length, ids.length)
  await settings({ language: 'en', followOS: false })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('index.html')).setSize(900, 640))
  await button('Settings').click()
  await w.locator('.pref-grid nav [data-page=general]').click()
  await button('Fixed').click()
  await w.locator('[data-pref=fixedPage] select').selectOption('discover')
  await w.locator('.startup-preview').filter({ hasText: 'Discover' }).waitFor()
  await shot('english')
  assert.ok(await w.locator('.pref-page[data-page=general]').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await close()
  assert.deepEqual(errors, [])
  console.log('PASS clearing memory leaves all library records intact')
} catch (error) {
  if (w && !w.isClosed()) await shot('failed')
  console.log('Page errors', errors)
  throw error
} finally {
  await app?.close()
  profile.remove()
}
