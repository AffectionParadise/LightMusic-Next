import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, dirname, basename } from 'node:path'
const root = realpathSync(tmpdir()),
  profile = mkdtempSync(join(root, 'lm-account-check-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)

  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  await w.locator('.pref-side nav button[data-page="sources"]').click()
  const list = w.locator('.source-accounts')
  await list.locator('[data-account="NC"]').waitFor()
  assert.equal(await list.locator('[data-account]').count(), 6)
  for (const width of [1120, 850]) {
    await app.evaluate(
      ({ BrowserWindow }, width) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('/renderer/index.html'))
          ?.setSize(width, 690),
      width
    )
    await w.waitForTimeout(260)
    const issues = await list.evaluate(
      (el) =>
        Array.from(el.querySelectorAll('.account-line')).filter(
          (row) => row.clientWidth + 1 < row.scrollWidth
        ).length
    )
    assert.equal(issues, 0, 'Overflow at width ' + width)
  }
  const register = list
    .locator('[data-account="KG"]')
    .getByRole('button', { name: '登记设备并登录', exact: true })
  await register.focus()
  await w.keyboard.press('Enter')
  await w.getByText(/轻音将向酷狗提交本次随机标识/).waitFor()
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => document.activeElement?.textContent === '登记设备并登录')
  assert.equal(await list.locator('.account-qr').count(), 0)
  const button = list.locator('[data-account="NC"] button').first()
  await button.focus()
  assert.ok(await button.evaluate((el) => el === document.activeElement))
  await w.keyboard.press('Escape')
  await send({ type: 'settings', patch: { language: 'en' } })
  await w.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await w.locator('.pref-side nav button[data-page="sources"]').click()
  await list.locator('[data-account="NC"]').getByRole('button', { name: 'Sign in' }).waitFor()
  await list
    .locator('[data-account="KG"]')
    .getByRole('button', { name: 'Register device and sign in', exact: true })
    .waitFor()
  console.log('PASS six guest sources, widths, keyboard and English')
  await w.keyboard.press('Escape')
  await send({ type: 'settings', patch: { language: 'zh' } })
  // Renderer-only fixture. No login, cloud call or access to a user profile.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('source-account')
    const accounts = [
      {
        source: 'NC',
        phase: 'active',
        name: '示例账号',
        revision: 2,
        feeds: [
          'daily',
          'fm',
          'recommended',
          'playlists',
          'albums',
          'cloud',
          'recent',
          'recentVideos',
          'recentPlaylists',
          'week',
          'allTime',
          'level',
          'membership',
          'counts'
        ],
        likes: true,
        sync: true,
        sessionControls: true,
        editPlaylists: true
      }
    ]
    globalThis.accountWrites = []
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'renew') return { accounts, error: 'renewDenied' }
      if (q.op === 'logout') {
        globalThis.accountWrites.push(q.op)
        return { accounts: accounts.map((a) => ({ ...a, phase: 'guest', revision: 3, name: undefined })) }
      }
      if (q.op === 'preview')
        return {
          accounts,
          preview: {
            key: 'preview',
            pull: 1,
            push: 1,
            matched: 2,
            missing: 0,
            samples: ['演示歌曲'],
            uploads: ['示例曲目']
          }
        }
      if (q.op === 'feed') {
        if (q.feed === 'cloud') return { accounts, error: 'network' }
        const items =
          q.feed === 'playlists'
            ? [{ title: '自建歌单', kind: 'playlist', editable: true, key: 'list' }]
            : q.feed === 'albums'
              ? []
              : [{ kind: 'song', title: '演示歌曲', subtitle: '演示歌手', key: 'song' }]
        return { accounts, page: { items, more: false } }
      }
      if (q.op !== 'status') globalThis.accountWrites.push(q.op)
      return { accounts }
    })
  })
  await w.locator('aside .nav').filter({ hasText: '我的收藏' }).first().click()
  const entry = w.getByRole('button', { name: '音源账号', exact: true }).first()
  await entry.click()
  const dialog = w.locator('.account-dialog')
  const use = (name) => dialog.getByRole('button', { name, exact: true }).click()
  await use('管理')
  await use('记录')
  await dialog.getByText('最近歌单').waitFor()
  await use('我的')
  await dialog.getByText('账号等级').waitFor()
  await use('续期登录')
  await dialog.getByText('平台未允许续期。已核对当前登录仍有效，失效后请重新登录。').waitFor()
  await use('收藏')
  await use('收藏专辑')
  await dialog.getByText('暂无内容').waitFor()
  await use('我的云盘')
  await dialog.getByText('无法验证平台响应，请稍后重试').waitFor()
  await use('推荐')
  await use('每日推荐')
  await use('添加到歌单')
  await use('添加到此歌单')
  const prompt = w.locator('dialog.decision[open]')
  await prompt.getByRole('button', { name: '添加到云端歌单' }).click()
  await dialog.getByText('已回读歌单曲目').waitFor()
  await use('预览收藏同步')
  await use('添加到云端喜欢 · 1')
  await prompt.getByRole('button', { name: '取消' }).click()
  assert.deepEqual(await app.evaluate(() => globalThis.accountWrites), ['member'])
  await use('我的')
  await use('结束平台会话')
  await prompt.getByRole('button', { name: '取消' }).click()
  assert.deepEqual(await app.evaluate(() => globalThis.accountWrites), ['member'])
  await use('结束平台会话')
  await prompt.getByRole('button', { name: '结束平台会话' }).click()
  await dialog.getByText('平台会话已结束，本地已退出').waitFor()
  assert.deepEqual(await app.evaluate(() => globalThis.accountWrites), ['member', 'logout'])
  assert.equal(await w.evaluate(() => document.activeElement?.textContent), '登录')
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.activeElement?.textContent === '音源账号')
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('source-account')
    const accounts = [
      {
        source: 'QQ',
        phase: 'active',
        name: '演示账号',
        revision: 1,
        likes: true,
        sync: true,
        feeds: [
          'fm',
          'radar',
          'home',
          'recommended',
          'likes',
          'playlists',
          'collection',
          'albums',
          'videos',
          'artists',
          'following',
          'followers'
        ]
      }
    ]
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'feed')
        return {
          accounts,
          page: { items: [{ kind: 'song', key: 'test', title: '演示歌曲' }], more: false }
        }
      if (q.op === 'preview')
        return {
          accounts,
          preview: {
            key: 'preview',
            pull: 0,
            push: 1,
            matched: 0,
            missing: 0,
            samples: [],
            uploads: ['演示歌曲']
          }
        }
      if (q.op !== 'status') throw Error('unexpected write')
      return { accounts }
    })
  })
  await entry.click()
  await use('管理')
  await use('猜你喜欢')
  await dialog.getByText('去官网喜欢').waitFor()
  await use('雷达推荐')
  await use('首页推荐歌单')
  assert.equal(await dialog.getByRole('button', { name: '记录', exact: true }).count(), 0)
  await use('收藏')
  await use('收藏歌单')
  await use('喜欢的歌曲')
  await dialog.getByText('去官网取消喜欢').waitFor()
  await use('预览收藏同步')
  await use('前往官网喜欢 · 1')
  await prompt.getByRole('button', { name: '取消' }).click()
  await use('我的')
  await use('我的粉丝')
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.activeElement?.textContent === '音源账号')
  console.log('PASS QQ account sections, manual sync cancellation and focus return')
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('source-account')
    const accounts = [
      {
        source: 'KG',
        phase: 'active',
        name: '演示账号',
        revision: 1,
        likes: true,
        sync: true,
        canRenew: true,
        sessionControls: false,
        feeds: [
          'daily',
          'recommended',
          'dailyHistory',
          'fm',
          'likes',
          'videos',
          'likedVideos',
          'purchases',
          'purchasedAlbums',
          'recent',
          'membership'
        ]
      }
    ]
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'status') return { accounts }
      if (q.op === 'renew') return { accounts, error: 'renewUnchanged' }
      if (q.op === 'preview') return { accounts, error: 'listRestricted' }
      if (q.op === 'feed') return { accounts, page: { items: [], more: false } }
      throw Error('unexpected account operation')
    })
  })
  await entry.click()
  await use('管理')
  await use('风格推荐')
  await use('历史日推')
  await use('私人 FM')
  await use('收藏')
  await use('已购专辑')
  await use('赞过的视频')
  await use('预览收藏同步')
  await dialog.getByText(/酷狗未授权读取歌单成员/).waitFor()
  await use('我的')
  await use('会员状态')
  await use('续期登录')
  await dialog.getByText(/无法确认有效期是否延长/).waitFor()
  assert.equal(await dialog.getByRole('button', { name: '结束平台会话' }).count(), 0)
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  console.log('PASS Kugou feeds, restricted sync and renewal feedback')
  console.log('PASS simulated empty and failed lists, playlist confirmation, cancelled sync, focus return')
} finally {
  if (app) await app.close().catch(() => {})
  if (dirname(realpathSync(profile)) === root && basename(profile).startsWith('lm-account-check-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
