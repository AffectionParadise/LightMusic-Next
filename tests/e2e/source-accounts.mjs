import assert from 'node:assert/strict'
import { matrix, labels, overrides } from './account-fixtures.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, dirname, basename } from 'node:path'
const root = realpathSync(tmpdir()),
  profile = mkdtempSync(join(root, 'lm-account-check-'))
const desktop = process.env.LIGHTMUSIC_UI_DESKTOP
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: desktop ? 'visible' : 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  const args = [resolve('.'), '--mute-audio']
  if (desktop === 'wayland' || desktop === 'x11') args.push('--ozone-platform=' + desktop)
  app = await electron.launch({ env, args })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)

  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  await w.locator('.pref-side nav button[data-page="sources"]').click()
  const list = w.locator('.source-accounts')
  await list.locator('[data-account="NC"]').waitFor()
  assert.equal(await list.locator('[data-account]').count(), 19)
  for (const width of [1120, 850]) {
    await (await app.browserWindow(w)).evaluate((win, width) => win.setSize(width, 690), width)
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
  await list.locator('[data-account="NC"]').getByRole('button', { name: 'Sign in on website', exact: true }).waitFor()
  await list
    .locator('[data-account="KG"]')
    .getByRole('button', { name: 'Register device and sign in', exact: true })
    .waitFor()
  await list.locator('[data-account="MG"]').getByRole('button', { name: 'Sign in on website' }).waitFor()
  await list.locator('[data-account="XM"]').getByRole('button', { name: 'Sign in on website' }).waitFor()
  for (const source of ['ME', 'FS', 'LZ', 'QI', 'DT', 'DB', 'KW', 'HK', 'GG', 'HF', 'FA'])
    await list.locator('[data-account="' + source + '"]').getByRole('button', { name: 'Sign in on website' }).waitFor()
  for (const source of ['KW', 'HK', 'GG', 'HF', 'FA'])
    await list.locator('[data-account="' + source + '"]').getByRole('button', { name: 'Legacy website session' }).waitFor()
  for (const source of ['YY'])
    await list.locator('[data-account="' + source + '"]').getByRole('button', { name: 'Manage website session' }).waitFor()
  console.log('PASS installed account and website entries, widths, keyboard and English')
  await w.keyboard.press('Escape')
  await send({ type: 'settings', patch: { language: 'zh' } })
  // 仅用于渲染进程的样本，不登录、不访问云端或用户资料。
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind, term, page, source) => ({
      kind,
      term,
      page,
      source,
      items: [],
      songs: [],
      failed: []
    }))
    ipcMain.removeHandler('source-account')
    const accounts = [
      {
        source: 'NC',
        phase: 'guest',
        revision: 1,
        feeds: [
          'daily',
          'fm',
          'recommended',
          'likes',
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
      if (q.op === 'login') {
        Object.assign(accounts[0], { phase: 'pending', revision: 2 })
        return { accounts }
      }
      if (q.op === 'check' && q.revision === 2) {
        Object.assign(accounts[0], { phase: 'active', name: '示例账号', revision: 3 })
        return { accounts }
      }
      if (q.op === 'renew') return { accounts, error: 'renewDenied' }
      if (q.op === 'logout') {
        globalThis.accountWrites.push(q.op)
        Object.assign(accounts[0], { phase: 'guest', revision: 4, name: undefined })
        return { accounts }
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
        if (q.feed === 'cloud' && !globalThis.triedCloud) {
          globalThis.triedCloud = true
          return { accounts, error: 'network' }
        }
        const items =
          q.feed === 'playlists'
            ? [{ title: '自建歌单', kind: 'playlist', editable: true, key: 'list' }]
            : q.feed === 'albums'
              ? []
              : Array.from({ length: 12 }, (_, index) => ({
                  kind: 'song',
                  title: index === 0 ? '演示歌曲' : '测试歌曲'.repeat(15),
                  subtitle: '演示歌手',
                  album: '演示专辑',
                  duration: 184,
                  key: 'song' + index
                }))
        return { accounts, page: { items, more: false } }
      }
      if (q.op === 'likeStatus') return { accounts, liked: q.key === 'song0' }
      if (q.op !== 'status') globalThis.accountWrites.push(q.op)
      return { accounts }
    })
  })
  const nav = (source) => w.locator('aside .account-nav[data-source="' + source + '"]')
  const openSettings = async (source, login = false) => {
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    await w.locator('.pref-side nav button[data-page="sources"]').click()
    const row = list.locator('[data-account="' + source + '"]')
    if (login) {
      await row.getByRole('button', { name: source === 'NC' ? '在官网登录' : '登录', exact: true }).click()
      await row.getByRole('button', { name: '检查登录', exact: true }).waitFor()
      assert.equal(await nav(source).count(), 0)
    } else {
      await row.getByRole('button', { name: '退出账号', exact: true }).waitFor()
      assert.equal(await row.locator('button').count(), 1)
    }
    assert.equal(await list.locator('.account-items,.account-preview,.segments').count(), 0)
    await w.keyboard.press('Escape')
    await list.waitFor({ state: 'hidden' })
    await nav(source).waitFor()
  }
  const panel = w.locator('.account-content')
  async function dailyMix() {
    await panel.getByRole('button', { name: '每日推荐', exact: true, pressed: true }).waitFor()
    await panel.locator('.account-tools strong').getByText('推荐歌曲', { exact: true }).waitFor()
  }
  const use = async (name) => {
    const button = panel.getByRole('button', { name, exact: true })
    if (!(await button.count()) && (await panel.getByRole('button', { name: '更多筛选' }).count())) {
      await panel.getByRole('button', { name: '更多筛选' }).click()
      await w.locator('.popup-menu').getByText(name, { exact: true }).click()
    } else await button.click()
  }
  const checkLayout = async () => {
    const bad = await panel.evaluate((el) =>
      [el, ...el.querySelectorAll('.account-heading,.account-tools,.account-item,.recommendation-choices')]
        .filter((row) => row.scrollWidth > row.clientWidth + 1)
        .map((row) => row.className)
    )
    assert.deepEqual(bad, [])
  }
  assert.equal(await w.locator('aside .account-nav').count(), 0)
  await openSettings('NC', true)
  await openSettings('NC')
  await w.locator('aside .nav').filter({ hasText: '推荐' }).first().click()
  await w.getByRole('button', { name: '个性推荐', exact: true }).click()
  await dailyMix()
  await w.keyboard.press('Alt+ArrowLeft')
  await w.waitForFunction(() => document.activeElement?.textContent === '个性推荐')
  await w.locator('aside .nav').filter({ hasText: '我的收藏' }).first().click()
  const entry = w.getByRole('button', { name: '云端收藏', exact: true })
  await entry.click()
  await panel.getByText('演示歌曲', { exact: true }).waitFor()
  assert.equal(await panel.locator('.account-tools b').textContent(), '喜欢的歌曲')
  assert.equal(await panel.locator('.account-duration').first().textContent(), '03:04')
  const credits = panel.locator('.account-item').first().locator('.track-credits')
  assert.deepEqual(await credits.allTextContents(), ['演示歌手', '演示专辑'])
  assert.equal(await credits.filter({ visible: true }).count(), 2)
  await checkLayout()
  await send({
    type: 'settings',
    patch: { language: 'en', appearanceMode: 'light', followOS: false, showTabText: false }
  })
  await w.locator('main.light aside.icons-only .account-nav').waitFor()
  await panel.getByRole('button', { name: 'Unlike', exact: true }).first().waitFor()
  await checkLayout()
  await panel.getByRole('button', { name: 'More actions' }).last().focus()
  await w.waitForFunction(() => {
    const current = document.activeElement
    if (!current?.closest('.account-item')) return false
    const scroll = current.closest('.account-results')
    return (
      current.getBoundingClientRect().bottom <=
      scroll.getBoundingClientRect().bottom - parseFloat(getComputedStyle(scroll).scrollPaddingBottom)
    )
  })
  await send({ type: 'settings', patch: { language: 'zh', appearanceMode: 'dark', showTabText: true } })
  await panel.getByRole('button', { name: '我的歌单' }).waitFor()
  await use('我的歌单')
  await panel.locator('.account-items .tile > button:first-child').first().click()
  await panel.locator('.account-tools b').getByText('歌单曲目').waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await panel.getByText('自建歌单', { exact: true }).waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await w.waitForFunction(() => document.activeElement?.textContent === '云端收藏')
  await w.locator('aside .nav').filter({ hasText: '播放历史' }).first().click()
  await w.getByRole('button', { name: '云端记录', exact: true }).click()
  await panel.locator('.account-tools b').getByText('最近播放').waitFor()
  await use('最近歌单')
  await w.keyboard.press('Alt+ArrowLeft')
  await nav('NC').click()
  await dailyMix()
  await use('记录')
  await use('我的')
  await panel.locator('.account-tools b').getByText('账号等级').waitFor()
  await use('登录状态')
  await use('续期登录')
  await panel.getByText('平台未允许续期。已核对当前登录仍有效，失效后请重新登录。').waitFor()
  await use('收藏')
  await use('收藏专辑')
  await panel.getByText('暂无内容').waitFor()
  await use('我的云盘')
  await panel.getByText('无法验证平台响应，请稍后重试').waitFor()
  await use('刷新')
  await panel.getByText('演示歌曲', { exact: true }).waitFor()
  await use('推荐')
  await use('每日推荐')
  await dailyMix()
  await panel.locator('.account-tabs button[aria-pressed=true] svg').first().waitFor()
  assert.equal(await panel.locator('.account-tabs .page-tab-content svg:visible').count(), 1)
  const firstSong = panel.locator('.account-item').first()
  assert.equal(await firstSong.locator('.account-album').textContent(), '演示专辑')
  await firstSong.getByRole('button', { name: '云端喜欢', exact: true }).click()
  const cancelLike = w.locator('dialog.decision[open]')
  await cancelLike.getByRole('button', { name: '取消云端喜欢', exact: true }).waitFor()
  await cancelLike.getByRole('button', { name: '取消', exact: true }).click()
  await firstSong.getByRole('button', { name: '取消云端喜欢', exact: true }).waitFor()
  assert.deepEqual(await app.evaluate(() => globalThis.accountWrites), [])
  await panel.getByRole('button', { name: '更多操作' }).first().click()
  await w.getByRole('menuitem', { name: /^添加到(?:云端)?歌单$/ }).click()
  await panel.locator('.account-items .tile').getByRole('button', { name: /添加到此歌单/ }).click()
  const prompt = w.locator('dialog.decision[open]')
  await prompt.getByRole('button', { name: '添加到云端歌单' }).click()
  await panel.getByText('已回读歌单曲目').waitFor()
  await dailyMix()
  await use('收藏')
  await use('我的歌单')
  await use('预览收藏同步')
  await use('返回')
  await panel.getByText('自建歌单', { exact: true }).waitFor()
  await use('预览收藏同步')
  await use('添加到云端喜欢 · 1')
  await prompt.getByRole('button', { name: '取消' }).click()
  assert.deepEqual(await app.evaluate(() => globalThis.accountWrites), ['member'])
  await use('我的')
  await use('登录状态')
  await use('结束平台会话')
  await prompt.getByRole('button', { name: '取消' }).click()
  assert.deepEqual(await app.evaluate(() => globalThis.accountWrites), ['member'])
  await use('结束平台会话')
  await prompt.getByRole('button', { name: '结束平台会话' }).click()
  await w.getByText('平台会话已结束，本地已退出').waitFor()
  assert.deepEqual(await app.evaluate(() => globalThis.accountWrites), ['member', 'logout'])
  await panel.waitFor({ state: 'detached' })
  await nav('NC').waitFor({ state: 'detached' })
  assert.equal(await w.locator('.account-link').count(), 0)
  console.log('PASS sign-in, sidebar, shortcuts, playlist navigation and logout')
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
      },
      { source: 'KG', phase: 'active', name: '另一账号', revision: 1, feeds: ['daily', 'likes'] }
    ]
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'feed' && q.source === 'KG')
        return {
          accounts,
          page: { items: [{ kind: 'song', key: 'other', title: '另一首歌曲' }], more: false }
        }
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
  await openSettings('QQ')
  await w.locator('aside .nav').filter({ hasText: '我的收藏' }).first().click()
  await entry.focus()
  await w.keyboard.press('ArrowDown')
  const chooser = w.getByRole('menu', { name: '云端收藏' })
  await chooser.getByText(/另一账号/).waitFor()
  assert.equal(await chooser.getByRole('menuitem').count(), 2)
  await chooser.getByText(/演示账号/).click()
  await panel.getByRole('button', { name: '去官网取消喜欢', exact: true }).waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await w.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '云端收藏')
  await nav('QQ').click()
  await use(overrides.QQ.fm)
  await panel.getByRole('button', { name: '去官网喜欢', exact: true }).waitFor()
  await use(overrides.QQ.radar)
  await use('首页推荐歌单')
  assert.equal(await panel.getByRole('button', { name: '记录', exact: true }).count(), 0)
  await use('收藏')
  await nav('KG').click()
  await panel.getByText('另一首歌曲').waitFor()
  assert.equal(await panel.locator('.account-tools b').textContent(), '喜欢的歌曲')
  assert.equal(await panel.getByText('演示歌曲').count(), 0)
  await nav('QQ').click()
  await use('收藏歌单')
  await use('喜欢的歌曲')
  await panel.getByRole('button', { name: '去官网取消喜欢', exact: true }).waitFor()
  await use('预览收藏同步')
  await use('前往官网喜欢 · 1')
  await prompt.getByRole('button', { name: '取消' }).click()
  await use('我的')
  await use('我的粉丝')
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.activeElement?.getAttribute('data-source') === 'QQ')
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
      if (q.op === 'disconnect') {
        Object.assign(accounts[0], { phase: 'guest', revision: 2, name: undefined })
        return { accounts }
      }
      if (q.op === 'renew') return { accounts, error: 'renewUnchanged' }
      if (q.op === 'preview')
        return { accounts, error: 'listRestricted', memberRestriction: { code: 20028, retryAt: Date.now() + 60000 } }
      if (q.op === 'feed') return { accounts, page: { items: [], more: false } }
      throw Error('unexpected account operation')
    })
  })
  await openSettings('KG')
  await nav('KG').click()
  await use('风格推荐')
  await use('历史日推')
  await use('私人 FM')
  await use('收藏')
  await use('已购专辑')
  await use('赞过的视频')
  await use('预览收藏同步')
  await panel.getByText(/酷狗要求安全验证/).waitFor()
  assert.match(await panel.getByText(/酷狗要求安全验证/).first().innerText(), /20028/)
  assert.equal(await panel.getByText(/34139/).count(), 0)
  await use('我的')
  await panel.locator('.account-tools b').getByText('会员状态').waitFor()
  await use('登录状态')
  await use('续期登录')
  await panel.getByText(/无法确认有效期是否延长/).waitFor()
  assert.equal(await panel.getByRole('button', { name: '结束平台会话' }).count(), 0)
  await send({ type: 'settings', patch: { language: 'en' } })
  await panel.getByRole('button', { name: 'Library', exact: true }).click()
  await panel.getByRole('button', { name: 'Preview sync' }).waitFor()
  await checkLayout()
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await nav('KG').click()
  await panel.waitFor()
  await w.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await w.locator('.pref-side nav button[data-page="sources"]').click()
  await list.locator('[data-account="KG"]').getByRole('button', { name: 'Sign out', exact: true }).click()
  await prompt.getByText(/removes this source’s saved sign-in/).waitFor()
  await prompt.getByRole('button', { name: 'Sign out', exact: true }).click()
  await panel.waitFor({ state: 'detached' })
  await nav('KG').waitFor({ state: 'detached' })
  await list.locator('[data-account="KG"]').getByRole('button', { name: 'Sign in', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await list.waitFor({ state: 'hidden' })
  console.log('PASS Kugou feeds, restricted sync, renewal feedback and local sign-out')
  console.log('PASS simulated empty and failed lists, playlist confirmation, cancelled sync, focus return')
  await send({ type: 'settings', patch: { language: 'zh', reduce: true } })
  await w.getByRole('button', { name: '设置', exact: true }).first().waitFor()
  w.setDefaultTimeout(6500)
  await app.evaluate(({ ipcMain }, matrix) => {
    ipcMain.removeHandler('source-account')
    const accounts = Object.entries(matrix).map(([source, sections]) => ({
      source,
      phase: 'active',
      name: '很长的账号昵称'.repeat(10),
      revision: 9,
      feeds: sections.flatMap((s) => (s ? s.split(' ') : [])),
      likes: ['NC', 'KG', 'QQ'].includes(source),
      sync: ['NC', 'KG', 'QQ'].includes(source),
      sessionControls: false,
      editPlaylists: false
    }))
    globalThis.logReads = []
    globalThis.testMode = false
    ipcMain.handle('source-account', async (_, q) => {
      if (q.op === 'status') return { accounts }
      if (q.op === 'preview' && globalThis.rejectPreview) return { accounts, error: 'network' }
      if (q.op === 'preview')
        return {
          accounts,
          preview: {
            key: globalThis.fullBatch ? 'full-plan' : 'plan',
            pull: globalThis.fullBatch ? 30 : 2,
            push: 1,
            matched: 2,
            missing: 1,
            uploads: ['A'],
            remainingPull: globalThis.fullBatch ? 7 : 0,
            remainingPush: 3,
            samples: globalThis.fullBatch
              ? Array.from({ length: 30 }, (_, i) => '曲目-' + (i + 1))
              : ['D', 'E']
          }
        }
      if (q.op === 'sync') {
        globalThis.logReads.push(q.direction)
        return { accounts, completed: q.preview === 'full-plan' ? 30 : 2 }
      }
      if (q.op !== 'feed') throw Error('unexpected write')
      const { source, feed, page } = q
      const id = [source, feed, page].join('-')
      globalThis.logReads.push(id)
      if (globalThis.testMode && feed === 'fm') await new Promise((ok) => setTimeout(ok, 550))
      if (globalThis.testMode && id === 'NC-playlists-2' && !globalThis.failOnce) {
        globalThis.failOnce = true
        return { accounts, error: 'limit' }
      }
      const key = source + '-' + feed + '-' + (globalThis.testMode && feed === 'recommended' ? 1 : page)
      const items = Array.from(
        { length: globalThis.testMode && feed === 'playlists' ? 30 : 1 },
        (_, i) => ({
          kind: feed === 'playlists' ? 'playlist' : 'song',
          key: id + '-' + i,
          identity: key + '-' + i,
          title: id + '-' + i,
          subtitle: '演示'
        })
      )
      return {
        accounts,
        page: {
          items,
          more: globalThis.testMode
            ? feed === 'playlists'
              ? page < 3
              : feed === 'recommended'
            : page === 1
        }
      }
    })
  }, matrix)
  await openSettings('NC')
  const sections = ['推荐', '收藏', '记录', '我的']
  const row = (key) => panel.locator('[data-item="' + key + '"]')
  for (const [source, groups] of Object.entries(matrix)) {
    await nav(source).click()
    let count = 0
    for (const [i, group] of groups.entries()) {
      if (!group) continue
      await use(sections[i])
      for (const feed of group.split(' ')) {
        if (group.includes(' ')) await use(overrides[source]?.[feed] ?? labels[feed])
        const key = source + '-' + feed + '-2-0'
        await row(key).waitFor()
        assert.equal(await panel.locator('.account-item').count(), 2)
        if (feed === 'playlists') {
          await row(key).click()
          await row(source + '-playlist-2-0').waitFor()
          await w.keyboard.press('Escape')
          await row(key).waitFor()
        }
        count++
      }
    }
    console.log('PASS', source, count, 'feeds, continuation, playlist and return')
  }
  await app.evaluate(() => {
    globalThis.testMode = true
    globalThis.logReads = []
  })
  await nav('NC').click()
  await use('推荐')
  await use('私人 FM')
  await w.waitForTimeout(80)
  await panel.locator('.account-loading').waitFor()
  await use('推荐歌单')
  await panel.getByText(/没有取得新条目/).waitFor()
  assert.equal(await panel.locator('.account-item').count(), 1)
  await use('收藏')
  await use('我的歌单')
  await row('NC-playlists-1-0').waitFor()
  const bottom = () =>
    panel.locator('.account-results').evaluate((node) => {
      node.scrollTop = node.scrollHeight
    })
  await bottom()
  await panel.getByRole('button', { name: '重试加载', exact: true }).click()
  await row('NC-playlists-2-29').waitFor()
  await bottom()
  const last = row('NC-playlists-3-29')
  await last.waitFor()
  await bottom()
  const top = () => panel.locator('.account-results').evaluate((node) => node.scrollTop)
  const previous = await top()
  assert.ok(previous > 0)
  await last.click()
  await row('NC-playlist-1-0').waitFor()
  await w.keyboard.press('Escape')
  await last.waitFor()
  assert.ok(Math.abs((await top()) - previous) < 2)
  assert.ok(await last.locator('button:first-child').first().evaluate((node) => node === document.activeElement))
  const reads = await app.evaluate(() => globalThis.logReads)
  assert.equal(reads.filter((k) => k === 'NC-playlists-3').length, 1)
  assert.equal(reads.filter((k) => k === 'NC-playlists-2').length, 2)
  for (const factor of [1, 1.25, 1.5, 2]) {
    const main = await app.browserWindow(w)
    await main.evaluate((win, z) => win.setSize(z === 1 ? 1440 : 690, z === 1 ? 900 : 490), factor)
    await w.waitForTimeout(300)
    await main.evaluate((win, z) => win.webContents.setZoomFactor(z), factor)
    await w.waitForTimeout(280)
    assert.ok(Math.abs((await main.evaluate((win) => win.webContents.getZoomFactor())) - factor) < 0.01)
    console.log('Account viewport', factor, await w.evaluate(() => [innerWidth, innerHeight]))
    await checkLayout()
    assert.ok(await panel.locator('.account-results').evaluate((el) => el.clientHeight > 50))
  }
  await (
    await app.browserWindow(w)
  ).evaluate((main) => {
    main.setSize(1100, 710)
    main.webContents.setZoomFactor(1)
  })
  await w.waitForFunction(() => innerWidth > 800)
  await w.waitForTimeout(260)
  await use('喜欢的歌曲')
  const target = row('NC-likes-1-0')
  await target.click({ button: 'right' })
  await w.getByRole('menuitem', { name: '取消云端喜欢' }).waitFor()
  await w.keyboard.press('Escape')
  await target.getByRole('button', { name: '更多操作' }).click()
  await w.getByRole('menuitem', { name: '取消云端喜欢' }).waitFor()
  await w.keyboard.press('Escape')
  await use('预览收藏同步')
  assert.deepEqual(await panel.locator('.sync-overview dd').allTextContents(), ['2', '2', '1', '1'])
  assert.equal(await panel.locator('.sync-options article').count(), 2)
  assert.deepEqual(await panel.locator('.sync-options article').first().locator('li').allTextContents(), ['D', 'E'])
  await panel.getByText(/实际排序由平台决定/).waitFor()
  await use('导入本地收藏 · 2')
  await prompt.getByRole('button', { name: '导入本地收藏 · 2' }).click()
  await panel.getByText('已确认同步 2').waitFor()
  assert.equal((await app.evaluate(() => globalThis.logReads)).filter((k) => k === 'pull').length, 1)
  console.log(
    'PASS delayed switching, repeated pages, retry, focus and scroll restoration, 4 scale factors, menus, confirmed mock sync'
  )
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  const palette = w.locator('dialog.command-palette')
  async function command(text, key) {
    await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
    await palette.getByRole('combobox').fill(text)
    await palette.locator('[data-command="' + key + '"]').click()
    await palette.waitFor({ state: 'detached' })
  }
  await command('音源账号', 'musicAccounts')
  await list.waitFor()
  await w.keyboard.press('Escape')
  await list.waitFor({ state: 'hidden' })
  await command('打开个人页', 'personal-QS')
  await row('QS-daily-1-0').waitFor()
  assert.equal(await panel.getByRole('button', { name: '云端喜欢' }).count(), 0)
  await command('预览收藏同步', 'sync-NC')
  await panel.locator('.account-preview').waitFor()
  await use('取消预览')

  await row('NC-likes-1-0').waitFor()
  await use('预览收藏同步')
  await panel.locator('.account-preview').waitFor()
  await app.evaluate(() => {
    globalThis.rejectPreview = true
  })
  await use('重新预览')
  await panel.locator('.account-preview').waitFor({ state: 'detached' })
  await row('NC-likes-1-0').waitFor()
  assert.equal(await panel.getByRole('button', { name: '导入本地收藏 · 2' }).count(), 0)
  await app.evaluate(() => {
    globalThis.rejectPreview = false
    globalThis.fullBatch = true
  })
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await command('预览收藏同步', 'sync-NC')
  const batch = panel.locator('.sync-options article').first()
  await batch.getByText('曲目-3', { exact: true }).waitFor()
  assert.equal(await batch.locator('li').count(), 3)
  await use('展开其余 27 首')
  await batch.getByText('曲目-30', { exact: true }).waitFor()
  assert.equal(await batch.locator('li').count(), 30)
  assert.deepEqual(await batch.locator('li').allTextContents(), Array.from({ length: 30 }, (_, i) => '曲目-' + (i + 1)))
  await batch.getByText('本批以外还有 7 首').waitFor()
  await use('收起曲目')
  await batch.getByText('曲目-30', { exact: true }).waitFor({ state: 'detached' })
  await use('导入本地收藏 · 30')
  assert.match(await prompt.innerText(), /曲目-1、曲目-2、曲目-3 等 30 首/)
  await prompt.getByRole('button', { name: '导入本地收藏 · 30' }).click()
  await panel.getByText('已确认同步 30').waitFor()
  await row('NC-likes-1-0').waitFor()
  assert.equal(await panel.locator('.account-state').count(), 0)
  assert.equal((await app.evaluate(() => globalThis.logReads)).filter((x) => x === 'pull').length, 2)
  console.log('PASS stale preview removed, full sync batch, command palette import and likes restoration')
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await send({ type: 'musicAccounts' })
  await list.waitFor()
  assert.equal(await list.locator('[data-account]').count(), 6)
  console.log('PASS account commands, source binding, cancel preview and secondary window destination')
} finally {
  if (app) await app.close().catch(() => {})
  if (dirname(realpathSync(profile)) === root && basename(profile).startsWith('lm-account-check-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
