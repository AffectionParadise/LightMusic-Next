import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-qq-collections-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
const w = await app.firstWindow()
w.setDefaultTimeout(6500)
const errors = []
w.on('pageerror', e => errors.push(e.message))
const panel = w.locator('.account-content')
const choose = name => panel.getByRole('button', { name, exact: true }).first().click()
const dialog = w.locator('.cloud-playlist')
const launch = panel.locator('.cloud-playlist-launch')
const card = key => panel.locator('[data-item="' + key + '"]')
const confirm = () => w.locator('[data-answer="confirm"]').last().click()
const requests = () => app.evaluate(() => globalThis.cloudWrites)
try {
  await w.locator('main').waitFor()
  const win = await app.browserWindow(w)
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('source-account')
    const accounts = [{ source: 'QQ', phase: 'active', revision: 1, name: 'Demo', checked: Date.now(),
      feeds: ['playlists', 'likes', 'collection', 'albums'], editPlaylists: true, createPlaylist: true }]
    globalThis.cloudWrites = []
    const lists = [{ key: 'owner', title: 'Demo list', kind: 'playlist', editable: true, trackCount: 1 },
      { key: 'system', title: 'System', kind: 'playlist' }]
    const song = { key: 'song', title: 'Fixture', kind: 'song', subtitle: 'Sample', duration: 100 }
    const pages = { playlists: lists, likes: [song], playlist: [song],
      collection: [{ key: 'list', title: 'Public list', kind: 'playlist', subscription: false }],
      albums: [{ key: 'album', title: 'Album', entity: 'albumId', kind: 'info', subscription: true }] }
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'feed') return { accounts, page: { items: pages[q.feed], more: false } }
      if (['createPlaylist', 'subscribe', 'member'].includes(q.op)) globalThis.cloudWrites.push(q)
      if (q.op === 'createPlaylist') {
        if (q.name === 'Unconfirmed') return { accounts, error: 'uncertain' }
        lists.unshift({ kind: 'playlist', title: q.name, key: 'fresh', editable: true, trackCount: 0 })
      }
      return { accounts }
    })
  })
  for (const [zoom, en] of [[1, false], [1.25, true], [1.5, false], [1.75, true], [2, true]]) {
    const t = (c, e) => en ? e : c
    await win.evaluate(win => { win.webContents.setZoomFactor(1); win.setContentSize(1366, 768) })
    await w.evaluate(en => window.light.send({ type: 'settings', patch: { languageSystem: false, language: en ? 'en' : 'zh',
      reduce: en, appearanceMode: en ? 'light' : 'dark' } }), en)
    await w.reload()
    await w.locator('.account-nav[data-source=QQ]').first().click()
    await choose(t('我的歌单', 'My playlists'))
    await card('owner').waitFor()
    await win.evaluate((win, zoom) => {
      if (zoom > 1) win.setContentSize(690, 490)
      win.webContents.setZoomFactor(zoom)
    }, zoom)
    await launch.click()
    const field = dialog.getByRole('textbox')
    const create = dialog.getByRole('button', { name: t('创建', 'Create'), exact: true })
    await field.fill('long title '.repeat(6))
    assert.ok(await create.isDisabled())
    assert.ok(await field.evaluate(el => {
      const input = el.getBoundingClientRect()
      const clear = el.parentElement.querySelector('.field-clear').getBoundingClientRect()
      return clear.right <= input.right && clear.left >= input.left &&
        parseFloat(getComputedStyle(el).paddingRight) >= input.right - clear.left - 1
    }), 'clear action stays inside the field and away from text')
    const fits = async () => assert.deepEqual(await dialog.evaluate(el => {
      const r = el.getBoundingClientRect()
      if (r.x < -1 || r.y < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) return ['bounds']
      return [el, ...el.querySelectorAll('.row,.body,.clear-field,p,button')]
        .filter(row => row.scrollWidth > row.clientWidth + 1 || (!row.matches('.body') && row.scrollHeight > row.clientHeight + 1))
        .map(row => row.className || row.tagName)
    }), [])
    await fits()
    await field.press('Escape')
    assert.equal(await field.inputValue(), '')
    await w.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    assert.ok(await launch.evaluate(el => document.activeElement === el))
    await launch.click()
    await field.fill(zoom === 1 ? 'New list' : 'Unconfirmed')
    if (process.env.LIGHTMUSIC_PREFERENCE_FRAMES) {
      mkdirSync('.scratch/runs/qq-collections', { recursive: true })
      const bytes = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
      writeFileSync('.scratch/runs/qq-collections/' + zoom + '.png', Buffer.from(bytes, 'base64'))
    }
    const count = (await requests()).length
    await create.click()
    await w.locator('dialog.decision').getByRole('button', { name: t('取消', 'Cancel'), exact: true }).click()
    assert.equal((await requests()).length, count)
    await field.press('Enter')
    await confirm()
    await dialog.getByText(zoom === 1 ? /已在本人歌单/ : /未确认|not confirmed/).waitFor()
    await fits()
    assert.equal((await requests()).length, count + 1)
    await dialog.getByRole('button', { name: t('查看歌单', 'View playlists') }).click()
    await dialog.waitFor({ state: 'detached' })
    await card('fresh').waitFor()
    if (zoom === 1) {
      for (const [label, key, before] of [['收藏歌单', 'list', false], ['收藏专辑', 'album', true]]) {
        await choose(label)
        const button = card(key).locator('.account-subscribe')
        await card(key).hover()
        await button.click()
        await w.locator('dialog.decision').getByRole('button', { name: '取消', exact: true }).click()
        assert.equal(await button.getAttribute('aria-pressed'), String(before))
        for (const state of [!before, before]) {
          await card(key).hover()
          assert.ok(await button.evaluate(el => {
            const r = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          }), 'separate cloud action hit area')
          await button.click()
          await confirm()
          await card(key).locator('.account-subscribe[aria-pressed="' + state + '"]').waitFor()
          assert.deepEqual((await requests()).at(-1), { source: 'QQ', revision: 1, op: 'subscribe', key, value: state })
        }
      }
      await choose('喜欢的歌曲')
      const more = panel.getByRole('button', { name: '更多操作', exact: true }).last()
      await more.click()
      await w.locator('.popup-menu').getByText(/^添加到(云端)?歌单$/).click()
      await card('owner').waitFor()
      const own = card('owner').locator('button').first()
      assert.ok(await card('system').locator('button').first().isDisabled())
      await own.click()
      await confirm()
      await panel.getByText('Fixture', { exact: true }).waitFor()
      await choose('我的歌单')
      await own.click()
      await panel.getByText('Fixture', { exact: true }).waitFor()
      await more.click()
      await w.locator('.popup-menu').getByText('移出歌单', { exact: true }).click()
      await confirm()
      await panel.getByText('Fixture', { exact: true }).waitFor({ state: 'hidden' })
      assert.deepEqual((await requests()).slice(-2), [true, false].map(value =>
        ({ source: 'QQ', revision: 1, op: 'member', list: 'owner', key: 'song', value })))
    }
    console.log('PASS cloud playlist', en ? 'en' : 'zh', zoom, await w.evaluate(() => [innerWidth, innerHeight]))
  }
  assert.equal((await requests()).length, 11)
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(await panel.locator('.tile').first().evaluateAll(rows => rows.flatMap(row => [...row.querySelectorAll('button')].map(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return [el.className, x, y, width, height, getComputedStyle(el).pointerEvents, document.elementFromPoint(x + width / 2, y + height / 2)?.closest('button')?.className]
  }))))
  console.log(await w.evaluate(() => [innerWidth, innerHeight, document.activeElement?.className]))
  console.log(await w.locator('.account-content,.popup-menu,[role=dialog]').evaluateAll(els =>
    els.map(el => [el.className, el.innerText.slice(0, 220)])))
  throw e
} finally {
  await app.close()
}
