import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// 模拟账号和目录服务，禁止写入服务或发起传输。
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-account-actions-'))
const rows = [10, 11, 12, 13, 14].map((id, i) => ({
  key: 'row-' + i, kind: 'song', identity: String(id), title: '样本 ' + id, subtitle: '作者',
  media: { id: 'NC-' + String(id).padStart(64, '0'), resourceId: String(id), format: 'NC' },
  download: i !== 1, unavailable: i === 1, comments: true
}))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, prefs: { reduce: true, autoResume: false, autoCheckUpdates: false, hotSearch: false, suggest: false },
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
    { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] },
    { id: 'mine', kind: 'playlist', title: '测试本地列表', ids: [] }
  ],
  data: {}, queue: [],
  jobs: ['已暂停', '失败'].map((state, i) => ({
    id: String(i + 1).padStart(64, '0'), trackId: rows[i + 2].media.id, state,
    kind: 'music', originalSource: 'NC', actualSource: 'NC', title: 'Job ' + i,
    bytes: 0, total: 0, requested: 'standard'
  }))
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  await w.waitForSelector('main')
  await app.evaluate(({ ipcMain }, items) => {
    const accounts = [{ source: 'NC', name: '样本账号', revision: 2, phase: 'active',
      feeds: ['daily', 'playlists'], likes: true, sync: true, editPlaylists: true }]
    const events = globalThis.events = []
    ipcMain.removeHandler('source-account')
    ipcMain.handle('source-account', async (_, q) => {
      if (q.op === 'feed') {
        const cards = [
          { key: 'public', kind: 'playlist', title: '公开样本', editable: true,
            resource: { kind: 'playlist', id: '88' }, resourceKey: 'playlist-88' },
          { key: 'private', kind: 'playlist', title: '私有样本' }
        ]
        return { accounts, page: { items: q.feed === 'playlists' ? cards : items, more: false } }
      }
      if (q.op !== 'status') events.push(q)
      if (q.op === 'link' && q.target === 'comments') {
        await new Promise(resolve => setTimeout(resolve, 80))
        const item = items.find(row => row.key === q.key)
        return { accounts, discussion: { ...item.media, source: 'NC', title: item.title } }
      }
      if (q.action === 'prepare' && q.keys.includes('row-4')) return { accounts, error: 'network' }
      return { accounts }
    })
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async (_, kind, term, page, source) => {
      events.push({ kind, term, page, source })
      if (term === 'new.song.14') await new Promise(resolve => { globalThis.finishCount = resolve })
      const count = { 'new.song.10': 0, 'new.song.11': 999, 'new.song.12': 1000, 'new.song.14': 8 }
      return { items: [], songs: [], more: false, total: count[term] }
    })
  }, rows)
  await w.reload()
  w.setDefaultTimeout(5500)
  await w.locator('.account-nav[data-source="NC"]').first().click()
  const panel = w.locator('.account-content')
  const row = i => panel.locator('[data-item="row-' + i + '"]')
  await row(0).waitFor()
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('command')
    ipcMain.handle('command', (_, cmd) => { globalThis.events.push(cmd) })
  })
  const events = () => app.evaluate(() => globalThis.events)
  const menu = w.locator('.popup-menu:visible').first()
  const action = name => w.getByRole('menuitem', { name, exact: true }).first()
  const open = async i => {
    await row(i).locator('.resource-more').click()
    await menu.waitFor()
  }
  const close = async () => {
    await w.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
  }
  const idle = () => panel.locator('.account-results[aria-busy=false]').waitFor()
  for (const [i, label] of ['0', '999', '999+'].entries()) {
    await open(i)
    await menu.locator('.comment-count').getByText(label, { exact: true }).waitFor()
    if (i === 1) {
      assert.ok(await action('下载歌曲').isDisabled())
      assert.ok(await action('播放').isDisabled())
      assert.equal(await action('下一首播放').count(), 0)
    }
    await close()
  }
  await open(4)
  assert.equal(await app.evaluate(() => typeof globalThis.finishCount), 'function')
  await close()
  await open(3)
  await app.evaluate(() => globalThis.finishCount())
  await w.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await menu.locator('.comment-count').count(), 0)
  await action('重试下载').click()
  await close()
  await open(2)
  await action('继续下载').click()
  await close()
  assert.deepEqual((await events()).filter(e => e.type).map(e => e.operation || e.type), ['retry', 'resume'])
  console.log('PASS counts, stale reply, missing count and download job actions')
  await open(0)
  await action('歌曲评论').click()
  await w.locator('.comment-panel').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.comment-panel').waitFor({ state: 'hidden' })
  assert.ok(await row(0).locator('.resource-more').evaluate(el => el === document.activeElement))
  await open(0)
  for (const label of ['云端喜欢', '添加到云端歌单', '相关视频', '相关推荐', '仅下载歌词'])
    await action(label).waitFor()
  await action('本地收藏').click()
  await idle()
  await open(0)
  await action('添加到本地歌单').press('ArrowRight')
  await action('测试本地列表').click()
  await idle()
  await menu.waitFor({ state: 'hidden' })
  assert.deepEqual((await events()).filter(e => ['like', 'addTo'].includes(e.type)), [
    { type: 'like', ids: [rows[0].media.id], value: true },
    { type: 'addTo', ids: [rows[0].media.id], list: 'mine' }
  ])
  assert.deepEqual((await events()).filter(e => e.op).map(e => [e.op, e.target ?? e.action, e.key ?? e.keys]),
    [['link', 'comments', 'row-0'], ['tracks', 'prepare', ['row-0']], ['tracks', 'prepare', ['row-0']]])
  await open(4)
  await action('本地收藏').click()
  await idle()
  assert.equal((await events()).filter(e => e.type === 'like').length, 1)
  await open(0)
  await action('相关推荐').click()
  const detail = w.locator('.player-credit-page')
  await detail.waitFor()
  await detail.getByRole('button', { name: '返回', exact: true }).first().click()
  await row(0).waitFor()
  assert.ok((await events()).some(e => e.kind === 'related' && e.term === 'song.10' && e.source === 'NC'))
  assert.ok(await row(0).locator('.resource-more').evaluate(el => el === document.activeElement))
  console.log('PASS local actions, rejected preparation, related target and focus')
  await row(0).locator('.track-name').click()
  await row(1).locator('.track-name').click({ modifiers: ['Control'] })
  await open(0)
  await action('仅下载歌词').waitFor()
  await action('下一首播放 · 1').click()
  await idle()
  assert.deepEqual((await events()).find(e => e.action === 'insert')?.keys, ['row-0'])
  await open(0)
  await action('下载所选 · 1').click()
  await idle()
  assert.deepEqual((await events()).find(e => e.action === 'download')?.keys, ['row-0'])
  await open(0)
  await action('反选当前列表').click()
  assert.deepEqual(await panel.locator('[data-picked=true]').evaluateAll(els => els.map(el => el.dataset.item)),
    ['row-2', 'row-3', 'row-4'])
  await panel.getByRole('button', { name: '收藏', exact: true }).first().click()
  const card = key => panel.locator('[data-item="' + key + '"]')
  for (const key of ['public', 'private', 'public']) {
    await card(key).locator('button').first().press('Shift+F10')
    assert.equal(await action('管理云端歌单').count(), Number(key === 'public'))
    await action('播放全部歌曲').click()
    assert.ok(await card(key).isVisible())
  }
  assert.deepEqual((await events()).filter(e => e.type === 'playDirectory').map(e => e.key),
    ['playlist-88', 'account:private', 'playlist-88'])
  for (const [key, label] of [['public', '管理云端歌单'], ['private', '查看歌曲'], ['private', '']]) {
    const trigger = card(key).locator(label ? '.resource-more' : 'button').first()
    await trigger.press('Enter')
    if (label) await action(label).click()
    await panel.locator('.account-collection-head').waitFor()
    await idle()
    await panel.locator('.account-toolbar .result-back').first().click()
    await trigger.waitFor()
    assert.ok(await trigger.evaluate(el => el === document.activeElement), key + ' ' + label)
  }
  assert.deepEqual(errors, [])
  console.log('PASS restricted batch, invert, public/private play and online management')
} finally {
  if (app) await app.close()
  profile.remove()
}
