import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { checkControls } from '../helpers/browser-ui.mjs'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'
import { matrix as base, labels, overrides as names } from './account-fixtures.mjs'

const matrix = {
  ...base,
  BI: ['suggestedVideos followingDynamic recentFollowing liveFollowing',
    'playlists collectedPlaylists audioCollections watchLater', 'recentVideos', 'following followers accountStats'],
  XM: ['suggestedRadios', 'radios purchasedAlbums', '', ''],
  ME: ['fm recommended suggestedRadios', 'likes playlists collection radios', '', 'myRadio following followers'],
  FS: ['', 'likes collection', '', 'following followers'],
  LZ: ['', 'likes playlists', '', ''],
  QI: ['', 'likes playlists collection albums artists', '', ''],
  DB: ['', 'albums wishAlbums listeningAlbums', '', ''],
  DT: ['suggestedCreators', 'albums', '', 'following followers']
}
const overrides = {
  ...names,
  BI: { ...names.BI, followingDynamic: '关注动态', recentFollowing: '最近更新', liveFollowing: '关注直播',
    collectedPlaylists: '收藏的收藏夹', audioCollections: '音频收藏夹', accountStats: '账号统计' },
  XM: { suggestedRadios: '推荐专辑', radios: '订阅专辑' },
  ME: { fm: '猜你喜欢', recommended: '专属推荐音单', suggestedRadios: '专属推荐剧集',
    likes: '喜欢的声音', playlists: '创建的音单', collection: '收藏的音单', radios: '订阅的剧集', myRadio: '我的剧集' },
  FS: { likes: '歌曲收藏', collection: '歌单收藏' },
  QI: { artists: '收藏歌手', collection: '收藏歌单' },
  DB: { albums: '听过', wishAlbums: '想听', listeningAlbums: '在听' },
  DT: { suggestedCreators: '推荐创作者', albums: '我的专辑' }
}

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-personal-layout-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  const main = await app.browserWindow(w)
  const failures = []
  w.on('pageerror', (e) => failures.push(e.message))
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  await w.waitForSelector('main')
  await app.evaluate(({ ipcMain }, matrix) => {
    ipcMain.removeHandler('source-account')
    ipcMain.removeHandler('discover')
    globalThis.uiActions = []
    globalThis.uiLookups = []
    ipcMain.handle('discover', (_, kind, term, page, source) => {
      globalThis.uiLookups.push({ kind, term, source })
      return { songs: [], items: [], notes: [], more: false, total: 0 }
    })
    const accounts = Object.entries(matrix).map(([source, groups], i) => ({
      source,
      revision: 2,
      name: ['林间', '海岸线', '春风', '北岛', '山谷', '月光', '云端', '远山', '晴空', '湖面', '雨后', '清晨', '暮色'][i],
      checked: Date.now(),
      phase: 'active',
      feeds: groups.flatMap((group) => (group ? group.split(' ') : [])),
      likes: i < 3,
      sync: i < 3,
      editPlaylists: i === 0,
      sessionControls: i === 0,
      canRenew: i < 2
    }))
    const songs = [
      ['雾散以前', '岸边', '青蓝之间'],
      ['微光', '原野', '七月独白'],
      ['海面来信', '渡口乐队', '沿海公路'],
      ['半街夏天', '林桐', '载夏'],
      ['夜航星', '山水', '霓虹剪影'],
      ['风的颜色', '晚星', '天际线']
    ]
    const titles = [
      '城市夜航',
      '海边的夏天',
      '漫步 · 轻音乐',
      '旅行日记',
      '夏日终曲',
      '星期天的午后',
      '沿着海岸线回到记忆里那一个很长很长的夏天'
    ]
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'status') return { accounts }
      if (q.op === 'link') {
        globalThis.uiActions.push(q)
        if (q.target === 'comments')
          return {
            accounts,
            discussion: {
              id: 'track-11',
              source: q.source,
              resourceId: '11',
              title: '雾散以前',
              artist: '岸边',
              album: '青蓝之间',
              duration: 261,
              format: 'mp3'
            }
          }
        return {
          accounts,
          destination: {
            kind:
              q.target === 'artist'
                ? 'artistId'
                : q.key.includes('following')
                  ? 'userId'
                  : q.key.includes('radios')
                    ? 'radioId'
                    : q.key.includes('artists')
                      ? 'artistId'
                      : 'albumId',
            name: '青蓝之间',
            term: '123'
          }
        }
      }
      if (globalThis.pagedLikes && q.op === 'play') {
        globalThis.uiActions.push(q)
        return { accounts, continuation: 'next-2' }
      }
      if (q.op !== 'feed') {
        globalThis.uiActions.push(q)
        return { accounts }
      }
      const { feed, source } = q
      const cards =
        ['playlists', 'recentPlaylists', 'collection', 'home', 'collectedPlaylists', 'audioCollections'].includes(feed) ||
        (feed === 'recommended' && source !== 'KG')
      const isSong =
        [
          'daily',
          'familiar',
          'suggestedPrograms',
          'fm',
          'dailyHistory',
          'newSongs',
          'radar',
          'likes',
          'purchases',
          'recent',
          'week',
          'allTime',
          'playlist',
          'recentVoices',
          'recommended'
        ].includes(feed) && !cards
      const entity =
        source === 'DB' ? undefined : source === 'XM' ? 'radioId' :
        ['following', 'followers', 'followingDynamic', 'recentFollowing', 'liveFollowing', 'suggestedCreators'].includes(feed) &&
          ['NC', 'BI', 'ME', 'FS', 'DT'].includes(source)
          ? 'userId'
          : ['albums', 'recentAlbums', 'purchasedAlbums'].includes(feed)
            ? 'albumId'
            : feed === 'artists'
              ? 'artistId'
              : ['myRadio', 'radios', 'recentRadios', 'suggestedRadios'].includes(feed)
                ? 'radioId'
                : undefined
      const comments = feed === 'myComments' || feed === 'receivedComments'
      const items = Array.from(
        { length: comments ? 80 : ['level', 'membership'].includes(feed) ? 1 : feed === 'counts' ? 4 : 7 },
        (_, i) => {
          const [name, singer, album] = songs[i % 6]
          const key = source + '-' + feed + '-' + i
          const title = i === 6 ? titles[i].repeat(4) : name
          if (
            ['videos', 'likedVideos', 'newVideos', 'recentVideos', 'suggestedVideos', 'watchLater'].includes(feed) &&
            i < 6
          )
            return {
              key,
              kind: 'song',
              title,
              subtitle: singer,
              video: true,
              media: { id: source + '-MV-' + String(i + 1).padStart(64, '0'), resourceId: String(i + 1) },
              plays: i * 5500,
              duration: 122
            }
          if (isSong || (source === 'QS' && feed === 'collection' && i === 3))
            return {
              key,
              kind: 'song',
              title,
              subtitle: singer,
              album,
              ...(feed === 'likes' && { media: { id: source + '-' + String(i + 1).padStart(64, '0'), resourceId: String(i + 1) } }),
              duration: 261 - i * 8,
              artistLink: i === 3 || i === 4 ? undefined : singer,
              artists: i === 3
                ? [{ name: '岸边', linked: true }, { name: '海面', linked: false }]
                : i === 4
                  ? Array.from({ length: 16 }, (_, j) => ({ name: '合唱成员 ' + j, linked: j !== 7 }))
                  : undefined,
              albumLink: true,
              comments: true,
              download: true,
              playedAt:
                feed === 'recent'
                  ? new Date(2026, 4, i < 4 ? 22 : 21, 15, 32 - i * 3).valueOf()
                  : undefined,
              plays: ['week', 'allTime'].includes(feed) ? 52 - i * 7 : undefined,
              group: feed === 'dailyHistory' ? (i < 3 ? '上周五' : '上周四') : undefined
            }
          if (cards)
            return {
              key,
              kind: 'playlist',
              // 为嵌套曲目视图保留一个账号专属歌单，公开资源可转入共享目录。
              ...(feed === 'audioCollections' || source === 'LZ' || (feed === 'playlists' && i === 1) ? {} : {
                resourceKey: 'playlist-' + key,
                resource: { kind: 'playlist', id: key }
              }),
              cover: 'light://art/avatar-account-' + key,
              title: titles[i],
              subtitle: singer,
              trackCount: i * 3 + 10,
              plays: i * 100000 + 3200,
              description: titles[6].repeat(5),
              editable: !i,
              subscription: i > 1 && source === 'NC' ? true : undefined
            }
          if (feed === 'counts')
            return {
              key,
              kind: 'info',
              title: ['created', 'subscribed', 'artists', 'albums'][i],
              subtitle: String(i * 18 + 3)
            }
          return {
            key,
            kind: 'info',
            title:
              feed === 'membership'
                ? 'VIP · Lv.5'
                : feed === 'level'
                  ? 'Lv.7'
                  : comments
                    ? title.repeat(8)
                    : feed === 'artists'
                      ? singer
                      : title,
            subtitle: singer,
            entity,
            resource: entity && entity !== 'userId' ? { kind: entity.replace(/Id$/, ''), id: key } : undefined,
            cover: entity || source === 'DB'
              ? 'light://art/avatar-account-' + key
              : undefined,
            followers: feed === 'following' ? i * 12000 : undefined,
            description: feed === 'following' ? '在这里分享我的音乐日记' : undefined,
            subscription: entity && entity !== 'userId' && source === 'NC' ? true : undefined
          }
        }
      )
      if (globalThis.pagedLikes && feed === 'likes') {
        globalThis.uiActions.push(q)
        const batch = Array.from({ length: q.page === 3 ? 2 : 30 }, (_, i) => ({
          ...items[i % items.length], key: 'NC-likes-' + (30 * (q.page - 1) + i)
        }))
        return {
          accounts,
          page: { items: batch, more: q.page < 3 },
          continuation: q.page === 2 ? 'next-3' : undefined
        }
      }
      if (source === 'QQ' && feed === 'fm') {
        const variants = [{ id: '10', name: '适合午后散步时收听的轻音乐与原声作品' }]
        return { accounts, page: { items, more: false, variants, selectedVariant: q.variant } }
      }
      return { accounts, page: { items, more: false } }
    })
  }, matrix)
  await settings({ language: 'zh', appearanceMode: 'dark', followOS: false, autoCheckUpdates: false })
  await w.reload()
  await w.locator('.account-nav').first().waitFor()
  w.setDefaultTimeout(5300)
  const panel = w.locator('.account-content')
  const button = (root, name) => root.getByRole('button', { name, exact: true }).first()
  const tap = async (el) => {
    await el.focus()
    await el.press('Enter')
  }
  const nav = (source) => w.locator('.account-nav[data-source="' + source + '"]')
  const select = async (name, primary = false) => {
    const bar = panel.locator(primary ? '.account-tabs' : '.recommendation-choices')
    const b = button(bar, name)
    // 切换音源或栏目后先等待实际可选入口，避免把尚未挂载的整行误判为已折叠。
    const more = button(bar, primary ? '更多分类' : '更多筛选')
    await b.or(more).first().waitFor()
    if (await b.isVisible()) return tap(b)
    await tap(more)
    await tap(w.locator('.popup-menu button').filter({ hasText: name }).first())
  }
  const size = async (width, height, zoom) => {
    await main.evaluate(
      (win, [x, y, z]) => {
        win.setSize(x, y)
        win.webContents.setZoomFactor(z)
      },
      [width, height, zoom]
    )
    await w.waitForTimeout(280)
    assert.ok(Math.abs((await main.evaluate((win) => win.webContents.getZoomFactor())) - zoom) < 0.01)
  }
  const shot = async (name) => {
    if (!process.env.LM_ACCOUNT_SHOTS) return
    await w.mouse.move(2, 2)
    await panel.locator('.account-viewport, .account-results.scroll').evaluate((el) => (el.scrollTop = 0))
    await w.waitForTimeout(310)
    const snap = await main.evaluate(async (b) => (await b.webContents.capturePage()).toPNG())
    writeFileSync(join(process.env.LM_ACCOUNT_SHOTS, name + '.png'), Buffer.from(snap))
  }
  const bad = []
  const checkBack = async (label, expected = 0) => {
    const buttons = await panel.evaluate((el) => {
      const buttons = el.querySelectorAll('.result-back')
      return buttons.length
    })
    assert.equal(
      buttons,
      expected,
      expected ? 'Nested account page keeps Back: ' : 'First-level account page has no redundant Back button: ' + label
    )
  }
  const check = async (label) => {
    const found = await panel.evaluate((el) => {
      const targets = [
        el,
        ...el.querySelectorAll(
          '.account-heading,.account-tabs,.recommendation-choices,.account-toolbar,.account-actions,.account-items,.account-item,.account-recording,.account-recording-actions,.account-collection-head,.account-session,.account-results'
        )
      ]
      return targets
        .filter((node) => node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 2)
        .map((node) => node.className + ' ' + node.scrollWidth + '/' + node.clientWidth)
    })
    if (found.length) bad.push([label, ...new Set(found)])
  }
  const row = (key) => panel.locator('[data-item="' + key + '"]')
  const tile = (key) => row(key).locator('button:first-child').first()
  const checkEntityMenu = async (key) => {
    const card = row(key).locator('.account-item.tile')
    await card.locator('.resource-more').click()
    const resourceMenu = w.locator('.popup-menu')
    await resourceMenu.getByRole('menuitem', { name: '查看封面', exact: true }).waitFor()
    if (key.startsWith('DB-')) {
      await resourceMenu.getByRole('menuitem', { name: '查看详情', exact: true }).waitFor()
      assert.equal(await resourceMenu.getByRole('menuitem', { name: /播放全部|下载全部|收藏资源/ }).count(), 0)
      await w.keyboard.press('Escape')
      return
    }
    if (key === 'BI-audioCollections-0' || key === 'LZ-playlists-0') {
      await resourceMenu.getByRole('menuitem', { name: '查看歌曲', exact: true }).waitFor()
      await resourceMenu.getByRole('menuitem', { name: '播放全部歌曲', exact: true }).waitFor()
      assert.equal(await resourceMenu.getByRole('menuitem', { name: /下载全部|收藏资源/ }).count(), 0)
      await w.keyboard.press('Escape')
      return
    }
    await resourceMenu.getByRole('menuitem', { name: '查看详情', exact: true }).waitFor()
    await resourceMenu.getByRole('menuitem', { name: '收藏资源', exact: true }).waitFor()
    await w.keyboard.press('Escape')
  }
  const wait = async (key) => {
    await row(key).first().waitFor()
    await panel.locator('.account-results[aria-busy=false]').waitFor()
  }
  await size(1180, 800, 1)
  await tap(nav('NC'))
  await select(labels.dailyHistory)
  await wait('NC-dailyHistory-0')
  await tap(nav('MG'))
  await wait('MG-daily-0')
  await panel.locator('.account-heading > .account-message').waitFor()
  const fallbackFits = await panel.evaluate(async (el) => {
    const style = el.style.cssText
    try {
      el.style.maxWidth = '246px'
      await new Promise(requestAnimationFrame)
      const heading = el.querySelector('.account-heading')
      const rect = (selector) => heading.querySelector(selector).getBoundingClientRect()
      return heading.scrollWidth <= heading.clientWidth + 1 &&
        rect('.account-identity').width > 48 &&
        rect('.account-message').top >= rect('.account-session-toggle').bottom
    } finally {
      el.style.cssText = style
    }
  })
  assert.ok(fallbackFits, 'The fallback notice must leave room for the account name and sign-in status')
  let layouts = 0
  for (const [width, height, zoom] of [
    [1180, 800, 1],
    [920, 650, 1.25],
    [690, 490, 1.5],
    [690, 490, 2]
  ]) {
    await size(width, height, zoom)
    await settings({ reduce: zoom === 1.25 || zoom === 2 })
    let n = 0
    for (const [source, groups] of Object.entries(matrix)) {
      await tap(nav(source))
      await panel.locator('.account-heading .account-avatar').waitFor()
      for (const [i, group] of groups.entries()) {
        if (!group) continue
        if (groups.filter(Boolean).length > 1) await select(['推荐', '收藏', '记录', '我的'][i], true)
        else assert.equal(await panel.locator('.account-tabs').count(), 0)
        for (const feed of group.split(' ')) {
          if (process.env.LM_ACCOUNT_DEBUG) console.log('check', zoom, source, feed)
          if (group.includes(' ')) await select(overrides[source]?.[feed] ?? labels[feed])
          const key = source + '-' + feed + '-0'
          await wait(key).catch((error) => {
            console.error({ key, zoom })
            throw error
          })
          await check(key + '@' + zoom)
          if (feed === 'myComments' || feed === 'receivedComments') {
            // 可换行的长评论没有固定高度。首次跳转后目标正文不得被相邻行的重排推离视口。
            const issues = await panel.locator('.account-viewport, .account-results.scroll').evaluate(async view => {
              const rows = view.querySelectorAll('.account-entry')
              const frame = () => new Promise(done => requestAnimationFrame(done))
              const errors = []
              await document.fonts.ready
              for (const i of [rows.length - 1, 0, Math.floor(rows.length / 2)]) {
                const label = rows[i].querySelector('.account-name b')
                const box = view.getBoundingClientRect()
                const top = view.scrollTop + rows[i].getBoundingClientRect().top - box.top - box.height / 4
                const height = view.scrollHeight
                view.scrollTo({ top, behavior: 'instant' })
                await frame()
                const start = label.getBoundingClientRect().top
                if (!label.checkVisibility({ contentVisibilityAuto: true }) || start < box.top || start >= box.bottom)
                  errors.push('hidden ' + i)
                await frame()
                await frame()
                if (Math.abs(start - label.getBoundingClientRect().top) > 1 || Math.abs(height - view.scrollHeight) > 1)
                  errors.push('shift ' + i)
              }
              view.scrollTo({ top: 0, behavior: 'instant' })
              return errors
            })
            assert.deepEqual(issues, [], key + '@' + zoom)
          }
          if (key === 'QQ-fm-0') {
            const mode = button(panel, '听歌模式')
            const checkMode = async () => {
              assert.ok(await mode.evaluate((node) => {
                const range = document.createRange()
                range.selectNodeContents(node)
                const text = range.getBoundingClientRect()
                const box = node.getBoundingClientRect()
                return text.width > 0 && text.left >= box.left - 1 && text.right <= box.right + 1 &&
                  text.top >= box.top - 1 && text.bottom <= box.bottom + 1
              }), 'The radio mode label must fit inside its button')
              await check('QQ radio mode @' + zoom)
            }
            await checkMode()
            await tap(mode)
            await tap(w.getByRole('menuitemradio', { name: /适合午后散步/ }))
            await mode.filter({ hasText: '适合午后散步' }).waitFor()
            await checkMode()
          }
          if (key === 'NC-daily-0') {
            const credits = row('NC-daily-4').locator('.track-credits.artists')
            assert.equal(await credits.locator('.credit').count(), 1)
            assert.equal(await credits.locator('.more-credits').textContent(), '+15')
            assert.ok(await credits.evaluate((el) => {
              const edge = el.getBoundingClientRect().right
              return [...el.querySelectorAll('button')].every((button) => {
                const rect = button.getBoundingClientRect()
                return rect.width >= 24 && rect.right <= edge + 1 && button.scrollHeight <= button.clientHeight + 1
              })
            }), 'Multi-artist links must fit at zoom ' + zoom)
          }
          assert.equal(await panel.locator('.account-items [data-leader]').count(), 0, key)
          assert.equal(await panel.locator('.account-toolbar').count(), 1, key)
          await checkBack(key + '@' + zoom)
          assert.equal(await panel.locator('.account-hero').count(), 0, key)
          if (feed === 'recent') assert.equal(await panel.locator('.account-item[data-group]').count(), 2)
          if (source === 'QS' && feed === 'collection') {
            assert.equal(await panel.locator('.account-items .tile').count(), 6)
            await panel.locator('.account-items .account-item.track-line').waitFor()
          }
          if (feed === 'videos' && source === 'NC') {
            const poster = row(key).locator('.video-poster')
            await poster.waitFor()
            await poster.focus()
            await w.keyboard.press('ArrowRight')
            assert.ok(
              await row('NC-videos-1')
                .locator('.video-poster')
                .evaluate((el) => el === document.activeElement)
            )
            await w.keyboard.press('Shift+F10')
            await w.getByRole('menuitem', { name: '视频详情', exact: true }).waitFor()
            await w.keyboard.press('Escape')
            if (zoom === 1) await shot('videos')
          }
          if (feed === 'following') {
            await row(key).locator('.tile-art .user-avatar').waitFor()
            assert.match(await tile(key).innerText(), /0 粉丝/)
            if (source === 'BI' && zoom === 1) await checkDirectoryPlay(row(key))
            if (source === 'NC') {
              assert.equal(await row(key).locator('.tile-play').count(), 0)
              if (zoom === 1) await shot('people')
              const toggle = button(panel, '登录状态')
              assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
              await tap(toggle)
              await panel.locator('.account-top .account-session').waitFor()
              assert.equal(await panel.locator('.account-results .account-session').count(), 0)
              await check('session@' + zoom)
              if (zoom === 1 || zoom === 2) await shot(zoom === 1 ? 'session' : 'small-session')
              await checkControls(w, 'account session')
              await button(panel, '重新验证').focus()
              await w.keyboard.press('Escape')
              assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
              assert.ok(await toggle.evaluate((el) => el === document.activeElement))
              await panel.locator('.account-session').waitFor({ state: 'detached' })
            } else if (!['BI', 'ME', 'FS', 'DT'].includes(source)) {
              await tap(tile(key))
              await panel.locator('.account-recording .account-description').waitFor()
              await w.keyboard.press('Escape')
              assert.ok(await tile(key).evaluate((el) => el === document.activeElement))
            }
          }
          if (zoom === 1 && await row(key).locator('.account-item.tile').count()) {
            await checkEntityMenu(key)
          }
          if (
            (source === 'NC' && ['albums', 'artists', 'radios', 'following'].includes(feed)) ||
            (['BI', 'ME', 'FS', 'DT'].includes(source) && feed === 'following')
          ) {
            await tap(tile(key))
            const dest = w.locator('.player-credit-page')
            await dest.waitFor()
            assert.equal(
              await dest.getAttribute('data-kind'),
              { albums: 'albumId', artists: 'artistId', radios: 'radioId', following: 'userId' }[feed]
            )
            assert.ok(
              await dest.evaluate((el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 2)
            )
            await tap(button(dest, '返回'))
            await wait(key)
            assert.ok(await tile(key).evaluate((node) => node === document.activeElement))
          }
          if (zoom === 1.25 && source === 'NC' && feed === 'albums') await shot('compact')
          if (zoom === 2 && source === 'NC' && feed === 'likes') await shot('tiny')
          if (
            zoom === 1 &&
            [
              'NC-daily-0',
              'NC-recent-0',
              'NC-playlists-0',
              'NC-week-0',
              'NC-counts-0',
              'KG-dailyHistory-0',
              'KG-membership-0',
              'QQ-home-0',
              'QS-collection-0'
            ].includes(key)
          )
            await shot(key)
          if (feed === 'home' || feed === 'recommended')
            assert.equal(
              await panel.locator('.account-toolbar strong').innerText(),
              source === 'KG' ? '推荐歌曲' : '推荐歌单'
            )
          if (feed === 'playlists') {
            if (source === 'NC' && zoom === 1) {
              await button(row(key), '更多操作').click()
              await w.getByRole('menuitem', { name: '收藏资源', exact: true }).waitFor()
              await w.getByRole('menuitem', { name: '下载全部', exact: true }).waitFor()
              await w.keyboard.press('Escape')
            }
            const privateList = source + '-playlists-1'
            await tap(tile(privateList))
            await wait(source + '-playlist-0')
            assert.equal(await panel.locator('.account-collection-head h2').innerText(), '海边的夏天')
            await check(source + '-playlist@' + zoom)
            await checkBack(source + '-playlist@' + zoom, 1)
            if (source === 'NC' && zoom === 1) await shot('playlist')
            await tap(button(row(source + '-playlist-0'), '更多操作'))
            await tap(w.getByRole('menuitem', { name: '歌曲详情', exact: true }))
            await panel.locator('.account-recording').waitFor()
            await check(source + '-song@' + zoom)
            if (source === 'NC' && zoom === 1) await shot('recording')
            const songBack = button(panel.locator('.account-toolbar'), '返回')
            assert.ok(await songBack.evaluate((el) => el === document.activeElement))
            await tap(songBack)
            await wait(source + '-playlist-0')
            assert.ok(await row(source + '-playlist-0').evaluate((el) => el.contains(document.activeElement)))
            await tap(button(row(source + '-playlist-0'), '更多操作'))
            await tap(w.getByRole('menuitem', { name: '歌曲详情', exact: true }))
            await panel.locator('.account-recording').waitFor()
            await w.keyboard.press('Escape')
            await wait(source + '-playlist-0')
            await w.keyboard.press('Escape')
            await wait(privateList)
            assert.ok(await tile(privateList).evaluate((node) => node === document.activeElement))
            if (zoom === 1 || zoom === 2) {
              await tap(tile(privateList))
              await wait(source + '-playlist-0')
              const back = button(panel.locator('.account-toolbar'), '返回')
              await back.evaluate((el) => el.scrollIntoView({ block: 'start' }))
              await back.click()
              await wait(privateList)
              assert.ok(await tile(privateList).evaluate((node) => node === document.activeElement))
            }
          }
          n++
        }
      }
    }
    console.log('Layout', width, height, zoom, n, JSON.stringify(bad.slice(-4)))
    assert.equal(n, 125)
    layouts += n
  }
  await size(1180, 800, 1)
  await tap(nav('NC'))
  await select('推荐', true)
  await select('每日推荐')
  await wait('NC-daily-0')
  const first = row('NC-daily-0')
  const middle = row('NC-daily-3')
  const allArtists = row('NC-daily-4').locator('.more-credits')
  await allArtists.press('ArrowDown')
  const names = w.locator('.popup-menu').getByRole('menuitem')
  await names.first().waitFor()
  assert.equal(await names.count(), 16)
  assert.ok(await names.nth(7).isDisabled())
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => document.activeElement?.matches('.more-credits'))
  await allArtists.click()
  await names.last().click()
  const lastLink = await app.evaluate(() => globalThis.uiActions.filter((q) => q.op === 'link').at(-1))
  assert.deepEqual([lastLink.key, lastLink.target, lastLink.artistIndex], ['NC-daily-4', 'artist', 15])
  await button(w.locator('.player-credit-page'), '返回').click()
  await wait('NC-daily-0')
  assert.equal(await middle.locator('.track-credits.artists .credit').count(), 1)
  await middle.locator('.track-credits.artists .credit').click()
  const artistLink = await app.evaluate(() => globalThis.uiActions.filter((q) => q.op === 'link').at(-1))
  assert.equal(artistLink.artistIndex, 0)
  await button(w.locator('.player-credit-page'), '返回').click()
  await wait('NC-daily-0')
  await middle.locator('.track-name strong').dblclick()
  await wait('NC-daily-3')
  await middle.focus()
  await w.keyboard.press('Enter')
  await wait('NC-daily-3')
  await middle.locator('.account-show-record').click()
  await button(panel.locator('.account-credits'), '岸边').waitFor()
  await panel.locator('.account-credits span').getByText('海面').waitFor()
  await button(panel.locator('.account-recording'), '播放').click()
  await w.keyboard.press('Escape')
  await wait('NC-daily-0')
  const plays = await app.evaluate(() => globalThis.uiActions.filter((q) => q.op === 'play').slice(-3))
  assert.equal(plays.length, 3)
  for (const q of plays) {
    assert.equal(q.key, 'NC-daily-3')
    assert.deepEqual(q.keys, Array.from({ length: 7 }, (_, i) => 'NC-daily-' + i))
  }
  console.log('PASS double-click, Enter and details play carry the whole list and the selected occurrence')
  await first.click({ button: 'right' })
  await w.getByRole('menuitem', { name: '下一首播放' }).click()
  await button(first, '更多操作').click()
  await w.getByRole('menuitem', { name: '下载歌曲' }).click()
  await button(panel, '取消选择').click()
  await button(panel, '已加载歌曲操作').click()
  await w.getByRole('menuitem', { name: /已加载歌曲加入队列/ }).click()
  await panel.locator('.account-results[aria-busy=false]').waitFor()
  const sent = await app.evaluate(() => globalThis.uiActions.filter((q) => q.op === 'tracks'))
  assert.deepEqual(
    sent.map((q) => [q.action, q.keys.length, q.keys[0]]),
    [
      ['insert', 1, 'NC-daily-0'],
      ['download', 1, 'NC-daily-0'],
      ['append', 7, 'NC-daily-0']
    ]
  )
  await first.focus()
  await w.keyboard.press('Shift+ArrowDown')
  await w.keyboard.press('Shift+ArrowDown')
  assert.equal(await panel.locator('[data-picked]').count(), 3)
  await button(first, '更多操作').click()
  await w.getByRole('menuitem', { name: '所选歌曲加入队列 · 3' }).click()
  await row('NC-daily-1')
    .locator('.track-name strong')
    .click({ modifiers: ['Control'] })
  await first.locator('.track-name strong').click({ button: 'right' })
  await w.getByRole('menuitem', { name: '下载所选 · 2' }).click()
  const batch = await app.evaluate(() => globalThis.uiActions.filter((q) => q.op === 'tracks').slice(-2))
  assert.deepEqual(
    batch.map((q) => q.keys),
    [
      ['NC-daily-0', 'NC-daily-1', 'NC-daily-2'],
      ['NC-daily-0', 'NC-daily-2']
    ]
  )
  await button(panel, '取消选择').click()
  await button(first, '更多操作').click()
  await w.getByRole('menuitem', { name: '歌曲评论' }).click()
  await w.locator('.comment-panel h2').getByText('雾散以前').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.comment-panel').waitFor({ state: 'hidden' })
  await wait('NC-daily-0')
  await button(first, '歌曲详情').click()
  await panel.locator('.account-recording dd button').first().click()
  const detail = w.locator('.player-credit-page')
  await detail.waitFor()
  assert.equal(await detail.getAttribute('data-kind'), 'artistId')
  await button(detail, '返回').click()
  await panel.locator('.account-recording').waitFor()
  await w.keyboard.press('Escape')
  await wait('NC-daily-0')
  await select('我的', true)
  await select('收藏统计')
  await wait('NC-counts-0')
  await tap(row('NC-counts-0'))
  await wait('NC-playlists-0')
  await w.keyboard.press('Escape')
  await wait('NC-counts-0')
  console.log(
    'PASS Ctrl/Shift selection, batch action keys, comments, song to artist and profile to playlists'
  )

  for (const feed of ['albums', 'artists', 'radios']) {
    await select('收藏', true)
    await select(labels[feed])
    const key = 'NC-' + feed + '-0'
    await wait(key)
    const cloud = row(key).locator('.account-subscribe')
    assert.equal(await cloud.getAttribute('aria-pressed'), 'true')
    const visibility = async visible => w.waitForFunction(([node, visible]) => {
      const style = getComputedStyle(node)
      return style.opacity === (visible ? '1' : '0') && (style.pointerEvents !== 'none') === visible
    }, [await cloud.elementHandle(), visible])
    await w.mouse.move(2, 2)
    await visibility(false)
    await checkDirectoryPlay(row(key))
    await visibility(true)
    await w.mouse.move(2, 2)
    await visibility(false)
    await w.keyboard.press('Tab')
    await cloud.focus()
    await visibility(true)
    assert.equal(await cloud.getAttribute('aria-label'), '取消云端收藏')
    await tap(tile(key))
    const external = w.locator('.player-credit-page')
    await external.waitFor()
    assert.equal(
      await external.getAttribute('data-kind'),
      { albums: 'albumId', artists: 'artistId', radios: 'radioId' }[feed]
    )
    await button(external, '返回').click()
    await wait(key)
    assert.ok(await tile(key).evaluate((node) => node === document.activeElement))
  }
  await app.evaluate(() => {
    globalThis.pagedLikes = true
    globalThis.uiActions = []
  })
  await select(labels.likes)
  await wait('NC-likes-0')
  await tap(row('NC-likes-2'))
  await wait('NC-likes-61')
  const paged = await app.evaluate(() => globalThis.uiActions)
  assert.deepEqual(paged.map((q) => q.op), ['feed', 'play', 'feed', 'feed'])
  assert.equal(paged[1].keys.length, 30)
  assert.deepEqual(paged.slice(2).map((q) => [q.page, q.continuation]), [[2, 'next-2'], [3, 'next-3']])
  console.log('PASS finite account queue loads the remaining pages without scrolling')
  assert.deepEqual(bad, [])
  assert.deepEqual(failures, [])
  console.log(
    'PASS', layouts, 'feed layouts, playlist and recording returns, ordered commands and catalogue navigation'
  )
} finally {
  if (app) await app.close()
  profile.remove()
}
