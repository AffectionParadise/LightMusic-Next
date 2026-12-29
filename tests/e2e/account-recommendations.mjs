import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { matrix } from './account-fixtures.mjs'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-personal-feed-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  const main = await app.browserWindow(w)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await main.evaluate((win) => win.setSize(1160, 820))
  await app.evaluate(({ ipcMain }, groups) => {
    ipcMain.removeHandler('source-account')
    globalThis.requests = []
    const accounts = [
      {
        source: 'QQ',
        revision: 2,
        name: '海岸线',
        phase: 'active',
        checked: Date.now(),
        feeds: groups.join(' ').trim().split(/\s+/),
        likes: true,
        sync: true
      }
    ]
    ipcMain.handle('source-account', async (_, q) => {
      globalThis.requests.push(q)
      if (q.op !== 'feed') return { accounts }
      if (q.feed === 'home' || q.feed === 'recommended') {
        const items = Array.from({ length: 8 }, (_, i) => ({
          key: q.feed + '-' + i,
          kind: 'playlist',
          title: i === 0 ? '一路向海 · ' + 'MountainAndSea'.repeat(6) : '记忆里很长很长的夏天'.repeat(i),
          cover:
            i === 0
              ? 'data:image/svg+xml,' +
                encodeURIComponent(
                  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect fill="#35a5ba" width="160" height="160"/><circle cx="72" cy="80" r="43" fill="#ffd791"/></svg>'
                )
              : i === 1
                ? 'data:image/png;base64,AA=='
                : undefined,
          trackCount: !i ? 52 : undefined,
          plays: !i ? 1012971 : undefined,
          subtitle: !i ? '演示作者' : undefined,
          description: !i ? '沿海公路，夜色里的灯火与城市的回声。'.repeat(8) : undefined
        }))
        return { accounts, page: { items, more: false } }
      }
      const radar = q.feed === 'radar'
      const directory = q.feed === 'playlist' && q.list === 'recommended-0'
      if (radar && q.page === 2) {
        const attempt = globalThis.requests.filter((r) => r.feed === 'radar' && r.page === 2).length
        if (attempt === 1 || attempt === 4)
          await new Promise((resume) => {
            globalThis.resume = resume
          })
        if (attempt === 2) return { accounts, error: 'network' }
      }
      const items = Array.from({ length: 5 }, (_, i) => {
        const key = q.feed + '-' + ((directory ? 5 : 4) * (q.page - 1) + i)
        return {
          key,
          unavailable: directory && (q.page === 1 || i === 0),
          identity: key,
          kind: 'song',
          title: ['活成星空', 'Falling', '模棱情书', 'Did You Miss Me?', '纯妹妹'][i],
          subtitle: '演示歌手',
          album: '夏日微风',
          artistLink: '演示歌手',
          albumLink: true,
          duration: 183,
          comments: true,
          download: true
        }
      })
      return { accounts, page: { items, more: (radar || directory) && q.page === 1 } }
    })
  }, matrix.QQ)
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: {
        language: 'zh',
        appearanceMode: 'dark',
        followOS: false,
        autoCheckUpdates: false
      }
    })
  )
  await w.reload()
  w.setDefaultTimeout(5500)
  await w.locator('.account-nav[data-source="QQ"]').first().click()
  const panel = w.locator('.account-content')
  const select = (name) => panel.getByRole('button', { name, exact: true }).first().click()
  const shot = async (name) => {
    if (!process.env.LIGHTMUSIC_SHOTS) return
    await w.waitForTimeout(300)
    const image = await main.evaluate(async (win) => (await win.webContents.capturePage()).toPNG())
    writeFileSync(join(process.env.LIGHTMUSIC_SHOTS, name + '.png'), Buffer.from(image))
  }
  const segment = panel.locator('.segment-track.recommendation-filters')
  assert.equal(await segment.locator('button.choice-item').count(), 5)
  await segment.getByRole('button', { name: '新歌推荐', exact: true }).waitFor()
  await segment.getByRole('button', { name: '猜你喜欢' }).press('ArrowRight')
  const row = panel.locator('[data-item="radar-0"]')
  await row.waitFor()
  await w.waitForTimeout(300)
  assert.equal(await app.evaluate(() => typeof globalThis.resume), 'function')
  const busy = await panel.evaluate((node) => ({
    disabled: node.querySelectorAll('.account-item button:disabled').length,
    header: node.querySelector('.account-toolbar button:disabled') !== null,
    page: node.querySelector('.account-results').ariaBusy
  }))
  console.log('Pending radar continuation', busy)
  assert.deepEqual(busy, { disabled: 0, header: false, page: 'false' })
  await panel.locator('.account-footer[aria-busy=true]').waitFor()
  await segment.locator('[aria-pressed=true] .choice-icon').waitFor()
  await panel.locator('.song-results .track-line.titles').waitFor()
  const leaders = panel.locator('.resource-song[data-leader]')
  assert.equal(await leaders.count(), 0)
  assert.equal(await panel.locator('.song-results .track-line .chart-place').count(), 0)
  await shot('radar-neutral-list')
  await row.locator('.track-name').click()
  assert.equal(await row.locator('.chart-place').count(), 0)
  await row.locator('.resource-more').click()
  const menu = w.locator('.popup-menu')
  await menu.getByRole('menuitem', { name: '去官网喜欢' }).waitFor()
  const entries = menu.locator('[role=menuitem]')
  await menu.getByRole('menuitem', { name: '反选当前列表', exact: true }).waitFor()
  assert.equal(await entries.count(), 10)
  assert.equal(await entries.locator(':scope > :is(svg,.control-icon)').count(), 10)
  await shot('radar-menu')
  const stable = await row.evaluateHandle((node) => ({
    node,
    top: node.getBoundingClientRect().top,
    active: document.activeElement,
    scroll: node.closest('.account-results').scrollTop
  }))
  await app.evaluate(() => globalThis.resume())
  await panel.locator('[data-item="radar-8"]').waitFor()
  assert.equal(await panel.locator('.account-item').count(), 9)
  assert.equal(await leaders.count(), 0)
  assert.equal(await row.getAttribute('data-picked'), 'true')
  assert.ok(
    await stable.evaluate(
      ({ node, top, active, scroll }) =>
        node.isConnected &&
        document.activeElement === active &&
        node.closest('.account-results').scrollTop === scroll &&
        Math.abs(node.getBoundingClientRect().top - top) < 1 &&
        !node.closest('.account-items').getAnimations().length
    )
  )
  await menu.getByRole('menuitem', { name: '下一首播放' }).click()
  await panel.locator('.account-results[aria-busy=false]').waitFor()
  assert.deepEqual(
    await app.evaluate(() =>
      globalThis.requests.filter((q) => q.op === 'tracks').map((q) => [q.action, q.keys])
    ),
    [['insert', ['radar-0']]]
  )
  await row.press('Shift+F10')
  await menu.getByRole('menuitem', { name: '歌曲详情' }).waitFor()
  await w.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await w.waitForFunction(() => document.activeElement?.dataset.item === 'radar-0')
  const playKeys = () =>
    app.evaluate(() => globalThis.requests.filter((q) => q.op === 'play').map((q) => q.key))
  assert.deepEqual(await playKeys(), [])
  await row.locator('.number').click()
  await panel.locator('.account-results[aria-busy=false]').waitFor()
  assert.deepEqual(await playKeys(), ['radar-0'])
  await row.press('Enter')
  await panel.locator('.account-results[aria-busy=false]').waitFor()
  await row.locator('.account-duration').dblclick()
  await panel.locator('.account-results[aria-busy=false]').waitFor()
  assert.deepEqual(await playKeys(), ['radar-0', 'radar-0', 'radar-0'])
  await select('刷新')
  await panel.getByRole('button', { name: '重试加载' }).waitFor()
  assert.equal(await panel.locator('.account-item').count(), 5)
  await select('重试加载')
  await panel.locator('[data-item="radar-8"]').waitFor()
  await select('刷新')
  await panel.locator('.account-footer[aria-busy=true]').waitFor()
  await select('首页推荐歌单')
  await app.evaluate(() => globalThis.resume())
  const first = panel.locator('.tiles .tile').first()
  const open = first.locator('button').first()
  await open.waitFor()
  assert.equal(await first.locator('small').textContent(), '52 首 · 演示作者')
  assert.match(await open.getAttribute('data-tip'), /沿海公路/)
  assert.equal(await first.locator('.play-count').getAttribute('aria-label'), '1,012,971 次播放')
  await w.waitForFunction(() =>
    [...document.querySelectorAll('.tiles .tile img')]
      .slice(0, 3)
      .every((el) => el.complete && el.naturalWidth > 0)
  )
  assert.ok(await first.locator('img').evaluate((img) => img.naturalWidth === 160))
  assert.equal(await panel.locator('.tiles .tile .play-count').count(), 1)
  await checkDirectoryPlay(first)
  await shot('account-home')
  await open.press('Enter')
  await panel.locator('.account-collection-head').waitFor()
  await panel.locator('[data-item="playlist-4"]').waitFor()
  assert.equal(await leaders.count(), 0)
  await w.keyboard.press('Escape')
  await open.waitFor()
  assert.ok(await open.evaluate((button) => button === document.activeElement))
  await select('推荐歌单')
  await panel.locator('[data-item="recommended-0"] .tile-art').waitFor()
  await first.click({ button: 'right' })
  await menu.getByRole('menuitem', { name: '播放全部歌曲', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await (await checkDirectoryPlay(first)).click()
  // 样本没有在线会话目录，播放遭拒后应保留卡片和队列。
  await w.getByText('请重新打开此目录后重试', { exact: true }).first().waitFor()
  assert.equal(await panel.locator('.account-collection-head').count(), 0)
  assert.deepEqual(await playKeys(), ['radar-0', 'radar-0', 'radar-0'])
  await open.press('Enter')
  await panel.locator('.account-collection-head').waitFor()
  await panel.locator('[data-item="playlist-9"]').waitFor()
  await panel.locator('[data-item="playlist-6"]').press('Enter')
  await panel.locator('.account-results[aria-busy=false]').waitFor()
  assert.deepEqual(await playKeys(), ['radar-0', 'radar-0', 'radar-0', 'playlist-6'])
  await panel.locator('.account-toolbar .result-back').click()
  await panel.locator('[data-item="recommended-0"] .tile-art').waitFor()
  await first.click({ button: 'right' })
  await menu.getByRole('menuitem', { name: '查看歌曲' }).waitFor()
  await w.keyboard.press('Escape')
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: {
        appearanceMode: 'light',
        language: 'en',
        reduce: true,
        showSongPlays: false
      }
    })
  )
  await main.evaluate((win) => {
    win.setSize(690, 490)
    win.webContents.setZoomFactor(1.5)
  })
  await segment.locator('[aria-pressed=true]').getByText('Suggested playlists').waitFor()
  await shot('account-en')
  assert.equal(await (await checkDirectoryPlay(first)).getAttribute('aria-label'), 'Play all songs')
  assert.equal(await first.locator('small').textContent(), '52 tracks · 演示作者')
  assert.equal(await first.locator('.play-count').count(), 0)
  assert.ok(await segment.evaluate((node) => node.scrollWidth <= node.clientWidth + 1))
  await select('Sign-in status')
  await panel.locator('.account-top').getByRole('button', { name: 'Verify', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await panel.locator('.account-session').waitFor({ state: 'detached' })
  assert.ok(await panel.getByRole('button', { name: 'Sign-in status' }).evaluate((el) => el === document.activeElement))
  await main.evaluate((win) => win.webContents.setZoomFactor(2))
  await w.waitForFunction(() => innerWidth < 360)
  await open.press('Enter')
  const header = panel.locator('.account-collection-head')
  await header.waitFor()
  assert.ok(await header.evaluate((el) => {
    const image = el.querySelector('.account-folder')
    const title = el.querySelector('h2')
    const bio = el.querySelector('.account-description')
    return image.clientWidth > 0 && Math.abs(image.clientHeight - image.clientWidth) <= 1 &&
      [el, title, bio].every(n => n.scrollHeight <= n.clientHeight + 1 && n.scrollWidth <= n.clientWidth + 1)
  }))
  await w.keyboard.press('Escape')
  await open.waitFor()
  assert.ok(await open.evaluate((el) => el === document.activeElement))
  assert.equal(
    await app.evaluate(() => globalThis.requests.filter((q) => q.feed === 'radar' && q.page === 2).length),
    4
  )
  assert.deepEqual(errors, [])
  console.log(
    'PASS radar continuation, concurrent menu, retry, stale response, playlist metadata, cover fallback and keyboard return'
  )
} finally {
  if (app) await app.close()
  profile.remove()
}
