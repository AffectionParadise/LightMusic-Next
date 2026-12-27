// Run after npm run build. Only the catalogue responses are stubbed.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-credits-'))
const now = Date.now()
const first = {
  id: 'duet', source: 'KW', title: '<em>合唱</em>&nbsp;', artist: '甲\\\\u0026乙', album: '专辑&amp;现场',
  format: 'KW', duration: 120, remote: { id: '123', credits: [{ name: '甲', id: '11' }, { name: '乙', id: '22' }] }
}
const second = { ...first, id: 'group', title: '合作', artist: '甲、乙、丙',
  remote: { id: '456', credits: [...first.remote.credits, { name: '丙', id: '33' }] } }
const ids = [first.id, second.id]
const { id, source, title, album, artist, duration } = first
let app
try {
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
    version: 1, queue: ids.map(id => ({ id, key: 'q-' + id })), current: 'q-duet',
    data: { duet: first, group: second }, history: [id], historyLegacy: [],
    historyLog: [{ id, source, title, album, artist, duration, started: now - 120000, updated: now - 40000,
      ms: 80000, position: 80, covered: 80, key: 'e1', end: 'changed', slots: {} }],
    jobs: [{ id: 'job', trackId: id, originalSource: source, title, album, artist,
      state: '已暂停', kind: 'music', bytes: 0, total: 0 }],
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids }],
    prefs: { language: 'zh', autoCheckUpdates: false, onlineLyrics: false, autoResume: false,
      reduce: true, hotSearch: false, suggest: false, miniLyric: false, output: 'browser' }
  }))
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  const errors = []
  const watch = page => {
    page.setDefaultTimeout(7000)
    page.on('pageerror', error => errors.push(error.message))
  }
  const main = await app.firstWindow()
  watch(main)
  app.on('window', watch)
  await main.locator('main').waitFor()
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('artist-info')
    ipcMain.handle('artist-info', (_, source, id) => ({
      item: { source, id, kind: 'artist', name: source + '-' + id, by: '' }, tags: []
    }))
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', () => ({ items: [], songs: [], more: false }))
  })
  const state = () => main.evaluate(() => window.light.initial())
  const command = (value, page = main) => page.evaluate(cmd => window.light.send(cmd), value)
  const nav = name => main.locator('aside .nav').filter({ hasText: name }).first().click()
  const auxiliary = async name => {
    const url = '#' + name
    const win = app.windows().find(w => w.url().endsWith(url)) ||
      await app.waitForEvent('window', { predicate: async page => {
        await page.waitForURL(/#.+$/)
        return page.url().endsWith(url)
      }, timeout: 7000 })
    return win
  }
  const detail = main.locator('.player-credit-page:visible')
  async function visit(page, selector, who = '乙', code = '22', keyboard = false) {
    const row = page.locator(selector + ':visible').filter({ hasText: who }).first()
    await row.waitFor()
    assert.doesNotMatch(await row.innerText(), /\\+u0026|&nbsp;|<em>/i)
    const button = row.locator('button').filter({ hasText: who }).first()
    if (keyboard) await button.press('Enter')
    else await button.click()
    await detail.waitFor()
    assert.equal(await detail.getAttribute('data-kind'), 'artistId')
    assert.equal(await detail.getAttribute('data-term'), code)
    const header = detail.locator('.playlist-summary[aria-busy=false] .playlist-name h2')
    await header.waitFor()
    assert.equal(await header.innerText(), 'KW-' + code)
    await detail.locator('.result-back:visible').first().click()
    await detail.waitFor({ state: 'hidden' })
    assert.equal((await state()).current, 'q-duet')
    assert.equal((await state()).playing, false)
  }

  const initial = await state()
  const stale = { type: 'trackCredit', session: initial.session + 1, id, slot: 1 }
  assert.ok(await command(stale))
  assert.ok(await command({ ...stale, session: initial.session, id: second.id }))
  assert.equal(await detail.count(), 0)
  await visit(main, '.openSong .song')
  await nav('播放队列')
  await visit(main, '.queue-entry .artists')
  await main.locator('.queue-entry .artists:visible').first().waitFor()
  await nav('播放历史')
  await visit(main, '.hist-song', '乙', '22', true)
  await main.locator('.hist-song:visible').first().click({ button: 'right' })
  await main.getByRole('menuitem', { name: '查看相关内容', exact: true }).hover()
  await main.getByRole('menuitem', { name: '查看歌手', exact: true }).hover()
  await visit(main, '.popup-menu[aria-label="查看歌手"]')
  assert.equal(await main.locator('.popup-menu:visible').count(), 0)
  await nav('我的收藏')
  await visit(main, '.track-line .artists')
  await main.locator('.track-line .more-credits:visible').first().click()
  await visit(main, '.popup-menu', '丙', '33')
  await nav('下载管理')
  await visit(main, '.dl-meta')
  await main.locator('.dl-open').filter({ hasText: '合唱' }).first().click()
  await visit(main, '.dl-detail')
  await main.locator('.queue-trigger:visible').first().click()
  await visit(main, '.queue-panel .qb-now')
  await main.locator('.open-cover:visible').first().click()
  await visit(main, '.album-meta .song')

  await command({ type: 'mini' })
  const mini = await auxiliary('mini')
  await visit(mini, '.mini-strip .song')
  await command({ type: 'mini' })
  const queue = await auxiliary('mini')
  await queue.locator('.mini-strip').waitFor()
  await command({ type: 'miniMenu', panel: 'queue' }, queue)
  await visit(queue, '.mini-entry', '丙', '33')
  await command({ type: 'island' })
  const strip = await auxiliary('island')
  await strip.locator('[data-action=expand]').click()
  await visit(await auxiliary('island-card'), '.island-cover')
  assert.deepEqual(errors, [])
  console.log('Track credits, return navigation and auxiliary window sessions passed')
} finally {
  await app?.close()
  profile.remove()
}
