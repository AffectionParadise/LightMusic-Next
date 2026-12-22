import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// No real login, service write or playback. With two active sources the
// player menu must still address the original track, even after browsing QQ.
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-account-song-'))
const track = {
  id: 'NC-11',
  title: 'Demo',
  artist: 'Sample',
  duration: 125,
  format: 'NC',
  source: 'NC',
  remote: { id: '11' }
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    prefs: {
      autoResume: false,
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      onlineLyrics: false,
      reduce: true
    },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    data: { [track.id]: track },
    queue: [{ id: track.id, key: 'k1' }],
    current: 'k1',
    jobs: ['QQ', 'NC', 'KG'].map((originalSource, i) => ({
      id: String(i + 1).padStart(64, '0'),
      kind: 'music',
      state: '失败',
      issue: i === 2 ? 'permission' : 'source',
      originalSource,
      actualSource: 'KG',
      bytes: 0,
      total: 0,
      title: 'Blocked-' + i,
      subfolder: 'DemoFolder',
      requested: 'standard'
    }))
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  await w.waitForSelector('main')
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('source-account')
    const accounts = ['QQ', 'NC'].map((source, i) => ({
      source,
      revision: 8 + i,
      phase: 'active',
      name: 'Account ' + source,
      feeds: ['daily', 'likes'],
      likes: true,
      sync: true,
      comments: false,
      sessionControls: false,
      editPlaylists: false
    }))
    globalThis.trackOps = []
    let liked = false
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'status') return { accounts }
      if (q.op === 'feed') return { accounts, page: { items: [], more: false } }
      if (q.op !== 'trackLike') throw Error('unexpected write')
      globalThis.trackOps.push([q.source, q.revision, q.song, q.value ?? 'read'])
      if (q.value !== undefined) liked = q.value
      return { accounts, liked }
    })
  })
  await w.evaluate(() => window.light.send({ type: 'musicAccounts' }))
  await w.locator('.source-accounts [data-account="NC"]').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.source-accounts').waitFor({ state: 'hidden' })
  await w.locator('aside .account-nav[data-source="QQ"]').click()
  await w.locator('.account-content').waitFor()
  const prompt = w.locator('dialog.decision[open]')
  const open = async () => {
    await w.locator('.track-more:visible').first().click()
    await w.getByRole('menuitem', { name: /网易云.*云端喜欢/ }).click()
    await prompt.waitFor()
    assert.match(await prompt.innerText(), /Account NC/)
  }
  const ops = () => app.evaluate(() => globalThis.trackOps)
  await open()
  await prompt.getByRole('button', { name: '取消', exact: true }).click()
  const read = ['NC', 9, '11', 'read']
  assert.deepEqual(await ops(), [read])
  await open()
  await prompt.getByRole('button', { name: '添加到云端喜欢', exact: true }).click()
  await w.getByText('已核对云端喜欢状态').waitFor()
  await open()
  await prompt.getByRole('button', { name: '取消云端喜欢', exact: true }).click()
  await prompt.waitFor({ state: 'detached' })
  assert.deepEqual(await ops(), [read, read, ['NC', 9, '11', true], read, ['NC', 9, '11', false]])
  console.log('PASS original source, cancelled confirmation, cloud like and unlike with simulated IPC')

  await w.locator('aside .nav').filter({ hasText: '下载管理' }).first().click()
  const menu = w.locator('.popup-menu.dl-menu')
  const row = (index) => w.locator('.job').filter({ hasText: 'Blocked-' + index })
  const context = async (index) => {
    await row(index).locator('.job-name').click({ button: 'right' })
    await menu.waitFor()
  }
  const accounts = menu.getByRole('menuitem', { name: '检查音源账号' })
  await context(2)
  assert.equal(await accounts.count(), 0)
  await w.keyboard.press('Escape')
  await context(0)
  assert.match(await menu.innerText(), /QQ.*DemoFolder/)
  await accounts.click()
  await w.locator('.source-accounts').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.source-accounts').waitFor({ state: 'hidden' })
  for (let i = 0; i < 3; i++) await row(i).locator('input').check()
  await context(1)
  const summary = await menu.innerText()
  assert.match(summary, /网易云.*× 1/)
  assert.match(summary, /QQ.*× 1/)
  assert.doesNotMatch(summary, /酷狗.*×/)
  assert.equal(await w.locator('.job input:checked').count(), 3)
  console.log('PASS source failures by original source, separate folder and file permission exclusion')
} finally {
  if (app) await app.close().catch(() => {})
  profile.remove()
}
