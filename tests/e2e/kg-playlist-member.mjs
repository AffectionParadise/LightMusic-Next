import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-kg-list-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
const w = await app.firstWindow()
w.setDefaultTimeout(6500)
const panel = w.locator('.account-content')
const errors = []
w.on('pageerror', e => errors.push(e.message))
try {
  await w.locator('main').waitFor()
  await app.evaluate(({ ipcMain }) => {
    globalThis.listEdits = []
    ipcMain.removeHandler('source-account')
    const accounts = [{ source: 'KG', phase: 'active', name: 'Guest', checked: Date.now(),
      revision: 2, editPlaylists: true, feeds: ['likes', 'playlists'] }]
    const song = { title: 'Fixture', key: 'recording', kind: 'song', duration: 100 }
    const lists = ['owner', 'saved', 'heart', 'album'].map(key => ({
      key, title: key, kind: 'playlist', editable: key === 'owner'
    }))
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'feed') return { accounts, page: { items: q.feed === 'playlists' ? lists : [song], more: false } }
      if (q.op === 'member') {
        globalThis.listEdits.push(q)
        if (!q.value) return { accounts, error: 'uncertain' }
      }
      return { accounts }
    })
  })
  const win = await app.browserWindow(w)
  for (const en of [false, true]) {
    const t = (c, e) => en ? e : c
    await win.evaluate((b, en) => b.setContentSize(...(en ? [815, 580] : [1366, 768])), en)
    await w.evaluate(en => window.light.send({ type: 'settings', patch: { languageSystem: false,
      language: en ? 'en' : 'zh', reduce: en, appearanceMode: en ? 'light' : 'dark' } }), en)
    await w.reload()
    await w.locator('.account-nav[data-source=KG]').first().click()
    const track = panel.getByText('Fixture', { exact: true })
    const more = panel.getByRole('button', { name: t('更多操作', 'More actions'), exact: true }).last()
    const target = key => panel.locator('[data-item="' + key + '"] button').first()
    const confirm = () => w.locator('[data-answer="confirm"]').last().click()
    await track.waitFor()
    await more.click()
    await w.locator('.popup-menu').getByText(t(/^添加到(云端)?歌单$/, /^Add to (online )?playlist$/)).click()
    await target('owner').waitFor()
    for (const key of ['saved', 'heart', 'album']) assert.ok(await target(key).isDisabled())
    await target('owner').click()
    await w.locator('dialog.decision').getByRole('button', { name: t('取消', 'Cancel'), exact: true }).click()
    await target('owner').click()
    await confirm()
    await track.waitFor()
    await panel.getByRole('button', { name: t('我的歌单', 'My playlists'), exact: true }).first().click()
    await target('owner').click()
    await track.waitFor()
    await more.click()
    await w.locator('.popup-menu').getByText(t('移出歌单', 'Remove from playlist'), { exact: true }).click()
    await confirm()
    await panel.getByText(/平台未确认结果|Result unconfirmed/).first().waitFor()
    assert.ok(await track.isVisible())
    const calls = await app.evaluate(() => globalThis.listEdits)
    assert.equal(calls.length, en ? 4 : 2)
    assert.deepEqual(calls.slice(-2), [true, false].map(value =>
      ({ source: 'KG', revision: 2, op: 'member', list: 'owner', key: 'recording', value })))
    console.log('PASS KG self-owned editing, cancel, ambiguous removal keeps track', en ? 'en' : 'zh')
  }
  assert.deepEqual(errors, [])
} catch (e) {
  console.log((await panel.innerText().catch(() => '')).slice(0, 280))
  throw e
} finally {
  await app.close()
}
