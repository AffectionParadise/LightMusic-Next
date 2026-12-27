import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Signed-in renderer, isolated library and local IPC responses only.
const sources = {
  NC: ['playlists', 'videos', 'likes', 'counts'],
  KG: ['playlists', 'videos'],
  QQ: ['playlists', 'videos'],
  QS: ['playlists'],
  BI: ['watchLater', 'suggestedVideos'],
  XM: ['radios'],
  MG: ['playlists'],
  ME: ['playlists'],
  FS: ['collection'],
  LZ: ['playlists'],
  DT: ['albums'],
  DB: ['albums'],
  QI: ['playlists', 'videos'],
  KW: ['playlists'],
  HK: ['suggestedVideos'],
  GG: ['collection'],
  HF: ['collection'],
  FA: ['videos', 'suggestedVideos'],
  YY: []
}
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-account-hover-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const failures = []
const motion = process.env.LIGHTMUSIC_HOVER_MOTION === '1'
const cover = 'light://theme/deepSea.jpg'
let app
try {
  const data = {
    clip: {
      id: 'clip',
      title: '山水',
      artist: '草木',
      album: '春夏',
      duration: 93,
      format: 'MP4',
      video: true,
      path: join(profile.path, 'clip.mp4'),
      filename: 'clip.mp4',
      cover
    }
  }
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      data,
      lists: [{ id: 'liked', kind: 'collection', title: '我的收藏', ids: ['clip'] }],
      prefs: {
        language: 'zh',
        theme: 'night',
        followOS: false,
        appearanceMode: 'dark',
        hotSearch: false,
        reduce: !motion,
        uiZoomEnabled: motion,
        uiZoomStep: 125,
        followSystemMotion: false,
        autoCheckUpdates: false
      }
    })
  )
  const scale = process.env.LIGHTMUSIC_TEST_SCALE
  const args = [resolve('.'), '--mute-audio', '--disable-audio-output']
  if (scale) args.push('--force-device-scale-factor=' + scale)
  app = await electron.launch({ env, args })
  const w = await app.firstWindow()
  const main = await app.browserWindow(w)
  await w.waitForSelector('main')
  w.on('pageerror', (e) => failures.push(e.message))
  if (motion) await w.emulateMedia({ reducedMotion: 'no-preference' })
  await main.evaluate((win, [width, height]) => {
    win.setContentSize(width, height)
    win.center()
  }, process.env.LIGHTMUSIC_HOVER_NARROW ? [820, 600] : motion ? [1170, 800] : [1270, 820])
  console.log('SIZE', await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
  await app.evaluate(
    ({ ipcMain, session }, { sources, cover }) => {
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ['https://*/*', 'http://*/*'] },
        (_, done) => done({ cancel: true })
      )
      globalThis.fetch = async () => Response.json({})
      const accounts = Object.entries(sources).map(([source, feeds]) => ({
        source,
        revision: 2,
        name: source + ' 离线',
        checked: Date.now(),
        phase: 'active',
        feeds,
        likes: false,
        sync: false,
        editPlaylists: false
      }))
      ipcMain.removeHandler('source-account')
      ipcMain.removeHandler('discover')
      ipcMain.handle('discover', () => ({ songs: [], items: [], notes: [], more: false, total: 0 }))
      globalThis.operations = []
      ipcMain.handle('source-account', (_, q) => {
        if (q.op === 'status') return { accounts }
        globalThis.operations.push(q)
        if (q.op !== 'feed') return { accounts }
        const { source, feed } = q
        const items = [0, 1, 2].map((i) => {
          const key = [source, feed, i].join('-')
          const base = { key, title: ['山水', '青空', '四季'][i], subtitle: '草木', cover }
          if (feed === 'counts')
            return { key, kind: 'info', title: ['created', 'subscribed', 'albums'][i], subtitle: '3' }
          if (feed === 'albums' || feed === 'radios') {
            const kind = feed.slice(0, -1)
            return source === 'DB'
              ? { ...base, kind: 'info' }
              : { ...base, kind: 'info', entity: kind + 'Id', resource: { kind, id: key } }
          }
          if (feed === 'playlists' || (source === 'FS' && feed === 'collection'))
            return {
              ...base,
              kind: 'playlist',
              trackCount: 3,
              plays: 3200,
              subscription: source === 'NC' ? !!i : undefined,
              ...(i ? { resourceKey: 'playlist-' + key, resource: { kind: 'playlist', id: key } } : {})
            }
          return {
            ...base,
            kind: 'song',
            duration: 123,
            plays: 3200,
            album: '春夏',
            video: ['videos', 'suggestedVideos', 'watchLater'].includes(feed)
          }
        })
        return { accounts, page: { items, more: false } }
      })
    },
    { sources, cover }
  )
  await w.reload()
  await w.locator('.account-nav').first().waitFor()
  w.setDefaultTimeout(5100)
  const zoom = () => main.evaluate((win) => win.webContents.getZoomFactor())
  if (motion) await main.evaluate((win) => win.webContents.setZoomFactor(1.25))
  assert.ok(Math.abs((await zoom()) - (motion ? 1.25 : 1)) < 0.01)
  console.log(
    'Viewport',
    await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]),
    'motion',
    motion
  )
  const panel = w.locator('.account-content')
  const shot = async (name) => {
    if (!process.env.LIGHTMUSIC_SHOTS) return
    mkdirSync(process.env.LIGHTMUSIC_SHOTS, { recursive: true })
    const data = await main.evaluate(async (win) =>
      (await win.webContents.capturePage()).toPNG().toString('base64')
    )
    writeFileSync(
      join(process.env.LIGHTMUSIC_SHOTS, 'account-' + name + '.png'),
      Buffer.from(data, 'base64')
    )
  }
  const menu = w.locator('.popup-menu').last()
  const btn = (root, name) => root.getByRole('button', { name, exact: true }).first()
  const leave = async () => {
    await w.mouse.move(2, 2)
    await w.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  }
  const check = async (label, task) => {
    try {
      await task()
      console.log('PASS', label)
    } catch (e) {
      console.error('FAIL', label, e)
      failures.push(label)
      if (await menu.count()) await w.keyboard.press('Escape')
    }
  }
  const snapshot = async (el) =>
    el.evaluate(async (node) => {
      await new Promise(requestAnimationFrame)
      await Promise.allSettled(
        node
          .getAnimations()
          .filter((a) => a instanceof CSSTransition)
          .map((a) => a.finished)
      )
      const s = getComputedStyle(node)
      const keys = [
        'opacity',
        'pointerEvents',
        'backgroundColor',
        'color',
        'transform',
        'boxShadow',
        'borderColor',
        'scale',
        'translate'
      ]
      return Object.fromEntries(keys.map((key) => [key, s[key]]))
    })
  const closeMenu = async (pointer = false) => {
    await menu.getByRole('menuitem').first().waitFor()
    if (pointer) await w.mouse.click(2, 2)
    else {
      await w.keyboard.press('ArrowDown')
      await w.keyboard.press('Escape')
    }
    await menu.waitFor({ state: 'hidden' })
    await leave()
  }
  const menuTrigger = async (host, trigger, video = false) => {
    await leave()
    const idle = await snapshot(trigger)
    await host.hover()
    await trigger.hover()
    assert.notDeepEqual(await snapshot(trigger), idle)
    await trigger.click()
    await menu.waitFor()
    if (video) {
      await leave()
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
      assert.equal((await snapshot(trigger)).opacity, '1')
    }
    await closeMenu()
    assert.deepEqual(await snapshot(trigger), idle, 'Esc')
    await host.click({ button: 'right' })
    await closeMenu(true)
    assert.deepEqual(await snapshot(trigger), idle, 'outside click')
    await trigger.focus()
    await w.keyboard.press('Shift+F10')
    await closeMenu()
    assert.equal(await trigger.evaluate((el) => el === document.activeElement), true, 'keyboard focus')
    assert.deepEqual(await snapshot(trigger), idle, 'keyboard')
  }
  const video = async (card, saved = false) => {
    const poster = card.locator('.video-poster')
    const launch = poster.locator('.video-launch')
    const image = poster.locator('img').first()
    await leave()
    const initial = (await snapshot(image)).transform
    assert.equal((await snapshot(launch)).opacity, '0')
    await poster.hover()
    assert.equal((await snapshot(launch)).opacity, '1')
    assert.notDeepEqual((await snapshot(image)).transform, initial)
    const more = card.locator('.resource-more')
    await menuTrigger(card, more, true)
    assert.equal((await snapshot(launch)).opacity, '0')
    assert.deepEqual((await snapshot(image)).transform, initial)
    if (saved) {
      const heart = card.locator('.save-resource')
      assert.equal(await heart.getAttribute('aria-pressed'), 'true')
      assert.equal((await snapshot(heart)).opacity, '1')
    } else {
      await poster.click()
      await leave()
      assert.equal((await snapshot(launch)).opacity, '0')
      assert.deepEqual((await snapshot(image)).transform, initial)
    }
  }
  const section = async (primary, name) => {
    if (await panel.locator('.account-tabs').isVisible())
      await btn(panel.locator('.account-tabs'), primary).click()
    const choices = panel.locator('.recommendation-choices')
    if (await choices.isVisible()) await btn(choices, name).click()
  }
  const row = (key) => panel.locator('[data-item="' + key + '"]').first()
  await w.locator('aside .nav').filter({ hasText: '我的收藏' }).first().click()
  await btn(w.locator('.favorite-tabs'), 'MV').click()
  const chooser = async (trigger) => {
    await leave()
    const idle = await snapshot(trigger)
    await trigger.hover()
    assert.notDeepEqual(await snapshot(trigger), idle)
    await trigger.click()
    await closeMenu()
    assert.deepEqual(await snapshot(trigger), idle)
    await trigger.focus()
    await w.keyboard.press('Enter')
    await closeMenu(true)
    assert.deepEqual(await snapshot(trigger), idle)
  }
  await check('cloud favorites', () => chooser(w.locator('.cloud-favorites')))
  await check('saved video', async () => {
    const saved = w.locator('.video-card').first()
    await video(saved, true)
    const heart = saved.locator('.save-resource')
    const on = await snapshot(heart)
    await heart.hover()
    assert.notDeepEqual(await snapshot(heart), on)
    await leave()
    assert.deepEqual(await snapshot(heart), on)
    await heart.click()
    await saved.waitFor({ state: 'detached' })
  })
  await check('recommendations', async () => {
    await w.locator('aside .nav').filter({ hasText: '推荐' }).first().click()
    await w.getByLabel('推荐音源', { exact: true }).selectOption('ALL')
    await chooser(w.locator('.recommendation-link'))
  })
  // Account-only playlists can open the track list or dispatch a directory
  // command directly. Record the latter without starting a real player.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('command')
    ipcMain.handle('command', (_, command) => {
      if (command.type === 'playDirectory') {
        const key = command.key.replace(/^account:/, '')
        globalThis.operations.push({ op: 'playDirectory', source: key.split('-')[0], key })
      }
    })
  })
  for (const [source, feeds] of Object.entries(sources)) {
    await check(source + ' account', async () => {
      const nav = w.locator('.account-nav[data-source="' + source + '"]')
      await nav.click()
      await panel.locator('.account-heading .account-avatar').waitFor()
      const session = panel.locator('.account-session-toggle')
      // Website-only accounts enter the session panel directly.
      if ((await session.getAttribute('aria-expanded')) === 'true') {
        await session.click()
        await panel.locator('.account-session').waitFor({ state: 'hidden' })
      }
      await session.click()
      await panel.locator('.account-session').waitFor()
      await w.keyboard.press('Escape')
      await panel.locator('.account-session').waitFor({ state: 'hidden' })
      await leave()
      const idle = await snapshot(session)
      await session.hover()
      assert.notDeepEqual(await snapshot(session), idle)
      await session.press('Tab')
      assert.ok(await session.evaluate(el => el.matches(':hover') && document.activeElement !== el))
      assert.deepEqual(await snapshot(session), idle, 'session tab handoff')
      await leave()
      assert.deepEqual(await snapshot(session), idle)
    })
    for (const feed of feeds) {
      await check(source + ' ' + feed, async () => {
        const item = row(source + '-' + feed + '-0')
        if (!(await item.isVisible()) && feeds.length > 1) {
          if (feed === 'playlists') await section('收藏', '我的歌单')
          else if (feed === 'counts') await section('我的', '收藏统计')
          else if (feed === 'suggestedVideos') await section('推荐', '推荐 MV')
          else if (feed === 'watchLater') await section('收藏', '稍后再看')
          else if (feed === 'videos' || feed === 'likes')
            await section('收藏', feed === 'videos' ? '收藏视频' : '喜欢的歌曲')
        }
        await item.waitFor()
        await panel.locator('.account-results[aria-busy=false]').waitFor()
        if (['videos', 'watchLater', 'suggestedVideos'].includes(feed)) await video(item)
        else if (feed === 'counts') {
          await leave()
          const before = await snapshot(item)
          await item.hover()
          const over = await snapshot(item)
          await shot('counts-hover')
          const arrow = item.locator('.account-forward')
          const folder = item.locator('.account-folder')
          await item.locator('button[aria-label="更多操作"]').focus()
          await w.keyboard.press('Tab')
          const right = row('NC-counts-1')
          assert.equal(await right.evaluate((el) => el.contains(document.activeElement)), true)
          assert.deepEqual(await snapshot(item), before)
          for (const part of [folder, arrow]) {
            if (await part.count()) assert.equal((await snapshot(part.first())).transform, 'none')
          }
          await shot('counts-tab')
          await leave()
          assert.deepEqual(await snapshot(item), before)
          assert.notDeepEqual(over, before)
          await menuTrigger(item, item.locator('button[aria-label="更多操作"]'))
          assert.equal(await item.getAttribute('data-picked'), 'true')
          assert.notDeepEqual(await snapshot(item), before)
          await item.click()
          await row('NC-playlists-0').waitFor()
          await w.keyboard.press('Escape')
          await item.waitFor()
          await leave()
        } else {
          await menuTrigger(item, item.locator('.resource-more'))
          const play = item.locator('.tile-play')
          if (feed === 'playlists') {
            await item.hover()
            await play.click()
            await leave()
            const direct = await app.evaluate(
              (_, key) => globalThis.operations.some((q) => q.op === 'playDirectory' && q.key === key),
              source + '-playlists-0'
            )
            if (!direct) {
              await row(source + '-playlist-0').waitFor()
              await panel.locator('.account-results[aria-busy=false]').waitFor()
              await w.keyboard.press('Escape')
              await item.waitFor()
              await leave()
            }
            assert.equal((await snapshot(play)).opacity, '0')
          }
          if (source === 'NC' && feed === 'playlists') {
            for (const i of [0, 1]) {
              const card = row('NC-playlists-' + i)
              const sub = card.locator('.account-subscribe')
              await card.hover()
              await sub.click()
              await btn(w, '取消').waitFor()
              if (i) await btn(w, '取消').click()
              else await w.keyboard.press('Escape')
              await btn(w, '取消').waitFor({ state: 'hidden' })
              await leave()
              assert.equal((await snapshot(sub)).opacity, '0')
              assert.equal(await sub.getAttribute('aria-pressed'), String(!!i))
            }
          }
        }
      })
    }
  }
  await check('keyboard vs pointer · account subscription', async () => {
    await w.locator('.account-nav[data-source="NC"]').click()
    await section('收藏', '我的歌单')
    const first = row('NC-playlists-1')
    const second = row('NC-playlists-2')
    await first.hover()
    assert.equal((await snapshot(first.locator('.account-subscribe'))).opacity, '1')
    await shot('subscription-hover')
    await first.locator('button').first().focus()
    await w.keyboard.press('ArrowRight')
    assert.equal(await second.evaluate((el) => el.contains(document.activeElement)), true)
    assert.equal((await snapshot(second.locator('.account-subscribe'))).opacity, '1')
    const previous = await snapshot(first.locator('.account-subscribe'))
    assert.equal(previous.opacity, '0')
    assert.equal(previous.pointerEvents, 'none')
    await shot('subscription-key')
    await leave()
    assert.equal((await snapshot(second.locator('.account-subscribe'))).opacity, '0')
    await shot('subscription-leave')
  })
  const operations = await app.evaluate(() =>
    globalThis.operations.filter((q) => q.op !== 'feed').map((q) => [q.op, q.source, q.key])
  )
  console.log('Local requests', operations)
  assert.deepEqual(failures, [])
  assert.ok(Math.abs((await zoom()) - (motion ? 1.25 : 1)) < 0.01)
  const direct = operations.some(([op]) => op === 'playDirectory')
  assert.deepEqual(
    operations,
    Object.entries(sources).flatMap(([source, feeds]) =>
      feeds
        .filter((feed) => ['playlists', 'videos', 'suggestedVideos', 'watchLater'].includes(feed))
        .map((feed) =>
          direct && feed === 'playlists'
            ? ['playDirectory', source, source + '-playlists-0']
            : ['play', source, source + '-' + (feed === 'playlists' ? 'playlist' : feed) + '-0']
        )
    )
  )
} finally {
  await app?.close()
  profile.remove()
}
