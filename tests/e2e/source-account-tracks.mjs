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
      feeds: ['daily', 'recommended', 'likes'],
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
      if (q.op === 'feed') {
        const song = {
          key: 'track-1', kind: 'song', title: '海边来信 · A very long track title',
          subtitle: 'Example Artist', album: 'Example Album', duration: 4123,
          media: { id: 'QQ-11', source: 'QQ', title: 'Demo', artist: 'Sample', duration: 4123, format: 'QQ' }
        }
        const mixes = [{ key: 'mix', kind: 'playlist', title: '推荐歌单' }]
        return { accounts, page: { items: q.feed === 'recommended' ? [...mixes, song] : [song], more: false } }
      }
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
  const panel = w.locator('.account-content')
  await panel.waitFor()
  for (const feed of ['daily', 'recommended']) {
    if (feed === 'recommended') await panel.getByRole('button', { name: '推荐歌单', exact: true }).click()
    const item = panel.locator('[data-feed="' + feed + '"] .account-item.track-line')
    await item.waitFor()
    for (const width of [880, 610, 520, 345, 320, 246]) {
      await panel.evaluate((el, width) => {
        Object.assign(el.style, { flex: 'none', boxSizing: 'content-box', width: width + 'px' })
      }, width)
      const layout = await item.evaluate(el => {
        const rect = selector => el.querySelector(selector).getBoundingClientRect()
        const actions = rect('.track-actions')
        const time = rect('.track-numbers')
        const title = rect('.track-name strong')
        const buttons = [...el.querySelectorAll('.track-actions > button')]
        return {
          fits: el.scrollWidth <= el.clientWidth + 1,
          readable: title.width >= 48,
          controls: buttons.length >= 2 && buttons.every(button => {
            const b = button.getBoundingClientRect()
            return b.width >= 24 && b.left >= actions.left - 1 && b.right <= actions.right + 1 &&
              b.right <= time.left + 1 && b.bottom <= el.getBoundingClientRect().bottom + 1
          }),
          duration: rect('.account-duration').right <= el.getBoundingClientRect().right + 1
        }
      })
      assert.deepEqual(layout, { fits: true, readable: true, controls: true, duration: true }, feed + ' at ' + width)
    }
    await panel.evaluate(el => {
      for (const prop of ['width', 'flex', 'box-sizing']) el.style.removeProperty(prop)
    })
  }
  console.log('PASS account song titles, action targets and durations in ordinary and mixed feeds')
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
