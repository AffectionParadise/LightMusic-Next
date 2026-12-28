// 渲染账号页时不保存会话、不播放、不修改远端数据。
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { matrix } from './account-fixtures.mjs'
import { checkAccountScroll } from '../helpers/account-session-scroll.mjs'
import { listWindow } from '../helpers/list-return.mjs'
import { accountSources } from '../../src/shared/sourceAccounts.ts'
import { feedName, feeds, sectionOf } from '../../src/renderer/src/features/accounts/sections.ts'

// 部分账号只有会话操作。来源已注册时验证额外动态分组，避免仅支持网页登录的账号生成动态。
const additional = {
  XM: ['suggestedRadios radios purchasedAlbums'],
  ME: ['fm recommended suggestedRadios', 'likes radios playlists collection', 'following followers myRadio'],
  FS: ['likes collection following followers'],
  LZ: ['likes playlists'],
  DT: ['suggestedCreators albums following followers'],
  DB: ['albums wishAlbums listeningAlbums'],
  QI: ['likes albums artists collection playlists']
}
const accounts = accountSources.map((source, i) => {
  const personal = (matrix[source] || additional[source] || []).filter(Boolean).flatMap((group) => group.split(' '))
  if (source === 'BI')
    personal.push(
      ...[
        'followingDynamic',
        'recentFollowing',
        'liveFollowing',
        'collectedPlaylists',
        'audioCollections',
        'accountStats'
      ].filter((k) => k in feeds && !personal.includes(k))
    )
  return {
    source,
    revision: 3,
    name: '山海之间 · LightMusic Musician ' + 'A'.repeat(48),
    checked: Date.now(),
    phase: 'active',
    feeds: personal,
    likes: i < 3,
    sync: i < 3,
    sessionControls: i === 0,
    canRenew: i < 2
  }
})
function mock({ ipcMain }, accounts) {
  ipcMain.removeHandler('source-account')
  ipcMain.removeHandler('discover')
  ipcMain.handle('discover', () => ({ songs: [], items: [], more: false }))
  ipcMain.handle('source-account', (_, q) => {
    if (q.op === 'status') return { accounts }
    if (q.op !== 'feed') throw Error('unexpected ' + q.op)
    const { source, feed } = q
    const items = Array.from({ length: 12 }, (_, i) => {
      const title = '长标题 · A song with a very long title ' + i + '夏夜'.repeat(12)
      const item = {
        key: source + '-' + feed + '-' + i,
        title,
        subtitle: 'Music Studio · 云端音乐节',
        plays: 355000,
        duration: 247
      }
      if (
        [
          'likes',
          'daily',
          'fm',
          'recent',
          'week',
          'allTime',
          'radar',
          'dailyHistory',
          'newSongs',
          'purchases',
          'familiar',
          'suggestedPrograms',
          'recentVoices'
        ].includes(feed)
      )
        return { ...item, kind: 'song', album: title, comments: true, download: true }
      if (
        [
          'suggestedVideos',
          'followingDynamic',
          'videos',
          'watchLater',
          'recentVideos',
          'likedVideos',
          'newVideos'
        ].includes(feed)
      )
        return { ...item, kind: 'song', video: true }
      if (
        [
          'playlists',
          'recentPlaylists',
          'collection',
          'collectedPlaylists',
          'audioCollections',
          'recommended',
          'home'
        ].includes(feed)
      )
        return { ...item, kind: 'playlist', count: 99999 }
      return {
        ...item,
        kind: 'info',
        entity:
          feed === 'artists'
            ? 'artistId'
            : feed === 'following'
              ? 'userId'
              : feed === 'albums'
                ? 'albumId'
                : undefined
      }
    })
    return { accounts, page: { items, more: false } }
  })
}
const failures = []
async function exercise(dpi, variants) {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-account-views-'))
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + dpi]
  })
  try {
    const w = await app.firstWindow()
    const win = await app.browserWindow(w)
    w.setDefaultTimeout(4800)
    w.on('pageerror', (e) => failures.push(e.message))
    await w.waitForSelector('main')
    await app.evaluate(mock, accounts)
    await w.reload()
    const panel = w.locator('.account-content')
    const aside = (source) => w.locator('.account-nav[data-source="' + source + '"]')
    await aside('NC').waitFor()
    const frame = () =>
      w.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
    const activate = async (el) => {
      await el.press('Enter')
    }
    // 两次跨越断点都应保留同一项，包括从列表滚动切换为账号整页滚动。
    async function resizeWhileFocused() {
      const row = panel.locator('.account-item').nth(5)
      await row.evaluate((el) => {
        el.focus({ preventScroll: true })
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
      })
      const point = await row.elementHandle()
      const session = await w.context().newCDPSession(w)
      try {
        for (const height of [490, 720, 721, 720, 610, 490, 461, 446, 445, 420, 445, 446, 461, 490]) {
          await session.send('Emulation.setDeviceMetricsOverride', {
            width: 690,
            height,
            mobile: false,
            deviceScaleFactor: 1
          })
          await frame()
          const state = await point.evaluate((row) => {
            const box = row.getBoundingClientRect()
            const scroller = row.closest('.scroll')
            const bar = document.querySelector('.playback-bar').getBoundingClientRect()
            return {
              focus: row === document.activeElement,
              position: scroller?.scrollTop,
              visible: !!scroller && box.bottom > scroller.getBoundingClientRect().top && box.top < bar.top
            }
          })
          if (!state.focus || !state.visible || !(state.position > 0))
            failures.push(['resize', height, state])
        }
      } finally {
        await session.send('Emulation.clearDeviceMetricsOverride')
        await session.detach()
        await point.dispose()
      }
    }
    for (const [width, height, zoom, en, full, emulate] of variants) {
      const light = en ? 'light' : 'dark'
      await w.evaluate((patch) => window.light.send({ type: 'settings', patch }), {
        language: en ? 'en' : 'zh',
        appearanceMode: light,
        followOS: false,
        reduce: true,
        autoCheckUpdates: false
      })
      await w.locator('main.' + light).waitFor()
      const screenSession = emulate ? await w.context().newCDPSession(w) : undefined
      if (screenSession) {
        // 大屏尺寸可能超出测试机的实际工作区。
        await screenSession.send('Emulation.setDeviceMetricsOverride', {
          width, height, mobile: false, deviceScaleFactor: dpi, screenWidth: width, screenHeight: height
        })
      } else await win.evaluate((b, size) => b.setContentSize(...size), [width, height])
      await w.waitForTimeout(300)
      await win.evaluate((b, z) => b.webContents.setZoomFactor(z), zoom)
      await w.waitForFunction((d) => Math.abs(devicePixelRatio - d) < 0.02, dpi * zoom)
      const screen = await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
      assert.ok(
        Math.abs(screen[0] * zoom - width) < 4 && Math.abs(screen[1] * zoom - height) < 4,
        'unexpected content area ' + screen
      )
      const id = [dpi, zoom, ...screen, en ? 'en' : 'zh'].join('-')
      console.log('Starting', id)
      let n = 0,
        menus = 0
      const shot = async (name) => {
        if (!process.env.LM_ACCOUNT_SHOTS) return
        const data = await win.evaluate(async (b) =>
          (await b.webContents.capturePage()).toPNG().toString('base64')
        )
        writeFileSync(
          join(process.env.LM_ACCOUNT_SHOTS, id + '-' + name + '.png'),
          Buffer.from(data, 'base64')
        )
      }
      const audit = async (label, root = panel) => {
        await frame()
        const issues = await root.evaluate(inspect)
        if (issues.length) {
          failures.push([id, label, ...issues])
          if (failures.length < 8) await shot('error' + failures.length)
        }
      }
      const select = async (name, primary = false) => {
        const bar = panel.locator(primary ? '.account-tabs' : '.recommendation-choices')
        const tab = bar.getByRole('button', { name, exact: true }).first()
        if (await tab.isVisible()) return activate(tab)
        await activate(bar.locator(primary ? '.page-tab-more' : '.browse-more').first())
        const menu = w.locator('.popup-menu:visible').last()
        await menu.waitFor()
        await audit('menu', menu)
        if (menus++ === 0) await shot('menu')
        const entry = menu.getByRole(primary ? 'menuitem' : 'menuitemradio', { name, exact: true }).first()
        await activate(entry)
        await menu.waitFor({ state: 'hidden' })
      }
      for (const a of accounts) {
        const { source } = a
        await activate(aside(source))
        await panel.locator('.account-avatar').first().waitFor()
        const toggle = panel.locator('.account-session-toggle')
        await frame()
        if ((await toggle.getAttribute('aria-expanded')) !== 'true') await activate(toggle)
        await panel
          .locator('.account-session')
          .waitFor()
          .catch((e) => {
            console.log('session', source)
            throw e
          })
        await audit(source + ' session')
        if (source === 'NC' || source === 'KW') await shot(source + '-session')
        await activate(toggle)
        await panel.locator('.account-session').waitFor({ state: 'hidden' })
        const groups = [0, 1, 2, 3].map((i) => a.feeds.filter((feed) => sectionOf(feed) === i))
        for (const [i, group] of groups.entries()) {
          if (!group.length) continue
          if (groups.filter((g) => g.length).length > 1)
            await select(
              (en ? ['For you', 'Library', 'History', 'Profile'] : ['推荐', '收藏', '记录', '我的'])[i],
              true
            )
          for (const feed of full ? group : [group.at(-1)]) {
            const label = source + '-' + feed
            if (group.length > 1)
              await select(feedName(a, feed, en)).catch((e) => {
                console.log('choice', label, id, feedName(a, feed, en))
                throw e
              })
            await panel
              .locator('.account-items[data-feed="' + feed + '"] [data-item="' + label + '-0"]')
              .first()
              .waitFor()
              .catch((e) => {
                console.log('Failed', id, label)
                throw e
              })
            await audit(label)
            if (label === 'NC-newSongs') {
              const active = panel.locator('.recommendation-choices .choice-item[aria-pressed=true]')
              const onScreen = await active.evaluate((el) => {
                const rect = el.getBoundingClientRect()
                const bar = document.querySelector('.playback-bar').getBoundingClientRect()
                return (
                  rect.top >= el.closest('.account-content').getBoundingClientRect().top - 1 &&
                  rect.bottom <= bar.top + 1
                )
              })
              if (!onScreen) failures.push([id, label, 'chosen filter under the player'])
              await shot('long-category')
            }
            if (label === 'NC-suggestedPrograms' && dpi === 1 && width === 690 && zoom === 1)
              await resizeWhileFocused()
            if (label === 'NC-allTime') {
              const track = panel.locator('.account-item').first()
              await track.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
              await frame()
              await shot('track')
              const ok = await track.evaluate((el) => {
                const box = el.getBoundingClientRect()
                const fallback = el.querySelector('.account-cover > svg')
                if (fallback) {
                  const disc = fallback.getBoundingClientRect()
                  const art = fallback.parentElement.getBoundingClientRect()
                  if (
                    disc.left < art.left ||
                    disc.right > art.right ||
                    disc.top < art.top ||
                    disc.bottom > art.bottom
                  )
                    return false
                }
                return (
                  box.bottom <= document.querySelector('.playback-bar').getBoundingClientRect().top + 1 &&
                  box.top >= el.closest('.scroll').getBoundingClientRect().top - 1
                )
              })
              if (!ok) failures.push([id, label, 'track covered'])
            }
            if (
              [
                'NC-daily',
                'NC-likes',
                'NC-myComments',
                'NC-receivedComments',
                'BI-suggestedVideos',
                'XM-radios',
                'NC-playlists'
              ].includes(label)
            )
              await shot(label)
            n++
          }
        }
      }
      if (screenSession) {
        await screenSession.send('Emulation.clearDeviceMetricsOverride')
        await screenSession.detach()
      }
      console.log(
        id,
        'feeds',
        n,
        'menus',
        menus,
        'issues',
        failures.length,
        JSON.stringify(failures.slice(-2))
      )
    }
    // 复用双登录联网检查的交互断言，账号和栏目仍由上方离线样本提供。
    if (dpi === 1.25) {
      await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'zh', reduce: false } }))
      await w.reload()
      await checkAccountScroll(await listWindow(app))
    }
  } finally {
    await app.close()
  }
}
function inspect(root) {
  const problems = new Set()
  const clip = root.getBoundingClientRect()
  if (
    clip.left < -1 ||
    clip.right > innerWidth + 1 ||
    clip.top < -1 ||
    (root.matches('.popup-menu') && clip.bottom > innerHeight + 1)
  )
    problems.add(
      'viewport ' + root.className + ' (' + [clip.x, clip.y, clip.width, clip.height].map(Math.round) + ')'
    )
  const selectors =
    '.account-heading,.account-tabs,.account-toolbar,.account-actions,.account-session,.session-actions,.account-results,.account-items,.account-item,.account-entry,.account-viewport,.account-session-scroll,.recommendation-choices,.account-content .pill,.popup-menu button,.choice-menu button>span,.page-tab-menu button>span,.choice-item>span,.account-state,.sync-options'
  for (const el of [root, ...root.querySelectorAll(selectors)]) {
    if (!el.clientWidth || el.closest('[inert]') || !el.checkVisibility({ visibilityProperty: true }))
      continue
    if (el.scrollWidth > el.clientWidth + 1)
      problems.add(el.className + ' overflow ' + (el.scrollWidth - el.clientWidth))
    if (el.matches('.scroll.account-results') && el.clientHeight < 58)
      problems.add('no room for results ' + el.clientHeight)
    if (el.matches('button') && el.scrollHeight > el.clientHeight + 1)
      problems.add(el.className + ' cut ' + (el.scrollHeight - el.clientHeight))
  }
  return [...problems]
}
await exercise(1, [
  [690, 490, 1, false, true],
  [690, 490, 2, true, true],
  [1366, 768, 1, false, true],
  [1920, 1080, 1, false, false, true],
  [2560, 1440, 1, true, false, true]
])
await exercise(1.25, [[920, 650, 1.25, true, false]])
await exercise(1.5, [
  [1280, 720, 1, false, false],
  [690, 490, 1.5, false, false]
])
await exercise(1.75, [[690, 490, 1, true, false]])
await exercise(2, [[1280, 720, 1, true, false]])
console.log('failures', JSON.stringify(failures.slice(0, 20)))
assert.deepEqual(failures, [])
