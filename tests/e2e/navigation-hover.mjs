// Real page transitions, recycled rows and anchored menus with an isolated library.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { recommendationTab } from './recommendation-tab.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-switch-hover-'))
const en = process.env.LIGHTMUSIC_TEST_LANGUAGE === 'en'
const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const ids = Array.from({ length: 480 }, (_, i) => 'song-' + i)
const lists = [
  { id: 'local', kind: 'local', title: 'Local', ids },
  { id: 'liked', kind: 'collection', title: 'Saved', ids: [] },
  ...['North', 'South', 'West'].map((title, i) => ({
    id: 'set-' + i, kind: 'local', title, ids: ids.slice(i, 470)
  }))
]
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  data: Object.fromEntries(ids.map((id, i) => [id, {
    id, title: 'Track ' + i, artist: 'Day', album: 'Sky', duration: 90,
    filename: id + '.wav', path: join(profile.path, id + '.wav'), format: 'WAV', qualityChecked: true
  }])),
  lists,
  queue: ids.map((id, i) => ({ id, key: 'slot-' + i })),
  prefs: {
    autoCheckUpdates: false, autoResume: false, onlineLyrics: false, followOS: false,
    suggest: false, hotSearch: false, language: en ? 'en' : 'zh',
    appearanceMode: en ? 'light' : 'dark', showTabText: true, recommendTabEnabled: true
  }
}))
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(5000)
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  await w.locator('main').waitFor()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const win = await app.browserWindow(w)
  const cdp = await w.context().newCDPSession(w)
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  async function refocus() {
    await w.evaluate(() => {
      window.focusLog = []
      for (const type of ['blur', 'focus'])
        window.addEventListener(type, e => window.focusLog.push([type, e.isTrusted]), { once: true })
    })
    try {
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false })
      await win.evaluate(browser => browser.blurWebView())
      await w.waitForFunction(() => !document.hasFocus())
      await win.evaluate(browser => browser.focusOnWebView())
    } finally {
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    }
    await w.waitForFunction(() => document.hasFocus())
    assert.deepEqual(await w.evaluate(() => window.focusLog), [['blur', true], ['focus', true]])
  }
  await app.evaluate(() => {
    let failDetails = true
    globalThis.fetch = async (input) => {
      const u = new URL(input.url || input)
      const songs = [1, 2, 3, 4].map(i => ({
        id: 700 + i, name: 'Night ' + i, dt: 90000,
        ar: [{ id: 45, name: 'Sunrise' }], al: { id: 510, name: 'Horizon' }
      }))
      if (u.pathname.includes('cloudsearch/pc'))
        return Response.json({ code: 200, result: { songs, songCount: songs.length } })
      if (u.pathname.endsWith('/playlist/detail')) {
        if (u.searchParams.get('n') === '1' && failDetails) {
          failDetails = false
          return new Response('', { status: 503 })
        }
        return Response.json({ code: 200, playlist: {
          id: 123, name: 'Evening', creator: { userId: 111, nickname: 'Dawn' },
          trackCount: songs.length, tracks: songs, description: 'A long local story. '.repeat(200)
        } })
      }
      if (u.pathname === '/api/toplist/detail') return Response.json({
        code: 200,
        list: ['Rank One', 'Rank Two', 'Rank Three'].map((name, i) => ({
          id: 100 + i, name, trackCount: 4, tracks: [{ first: 'Snapshot' }]
        }))
      })
      return Response.json({ code: 200 })
    }
  })
  const shot = async (name) => {
    if (!env.LIGHTMUSIC_SHOTS) return
    mkdirSync(env.LIGHTMUSIC_SHOTS, { recursive: true })
    await w.locator('.menu-exit').last().waitFor({ state: 'detached' })
    await w.screenshot({ path: join(env.LIGHTMUSIC_SHOTS, 'switch-' + scale + '-' + name + '.png') })
  }
  const side = w.locator('.library > aside')
  const tab = (zh, english) => side.getByRole('button', { name: en ? english : zh, exact: true })
  const albums = side.locator('.playlist-nav')
  const search = tab('搜索', 'Search')
  const queue = tab('播放队列', 'Play queue')
  const history = tab('播放历史', 'History')
  const discover = tab('推荐', 'Discover')
  const failures = []
  async function check(name, fn) {
    try {
      await fn()
      console.log('PASS', name)
    } catch (error) {
      console.log('FAIL', name, error.message.slice(0, 750))
      failures.push(name)
      await shot('fail-' + failures.length)
      await w.keyboard.press('Escape')
    }
  }
  async function resize(width, height) {
    const size = await win.evaluate((win, size) => {
      win.setContentSize(...size)
      return win.getContentSize()
    }, [width, height])
    await w.waitForFunction(([x, y]) => Math.abs(innerWidth - x) <= 2 && Math.abs(innerHeight - y) <= 2, size)
    assert.equal(await w.evaluate(() => devicePixelRatio), scale)
    console.log('viewport', size, 'DPR', scale, en ? 'en' : 'zh')
  }
  async function leave() {
    await w.mouse.move(5, 7)
    await w.mouse.move(7, 5)
  }
  const snap = (target) => target.evaluate(async el => {
    await new Promise(requestAnimationFrame)
    const icon = el.querySelector('.control-icon')
    const play = el.querySelector('.hoverPlay')
    await Promise.allSettled([el, icon, play].flatMap(e => e?.getAnimations() ?? [])
      .filter(a => a instanceof CSSTransition).map(a => a.finished))
    const { backgroundColor, textDecorationLine, color } = getComputedStyle(el)
    return {
      backgroundColor, textDecorationLine, color,
      icon: icon && getComputedStyle(icon).translate,
      play: play && getComputedStyle(play).opacity
    }
  })
  async function handoff(el) {
    await el.scrollIntoViewIfNeeded()
    await leave()
    const rest = await snap(el)
    await el.hover()
    assert.notDeepEqual(await snap(el), rest, 'No hover response')
    await el.press('Tab')
    assert.ok(await el.evaluate(el => !el.matches(':focus-visible') && el.matches(':hover')))
    assert.deepEqual(await snap(el), rest, 'Old pointer target still highlighted after Tab')
    await leave()
    assert.deepEqual(await snap(el), rest)
  }
  const menu = w.locator('.popup-menu').last()
  async function closeMenu() {
    await menu.waitFor()
    await w.keyboard.press('ArrowDown')
    await w.keyboard.press('Escape')
    await menu.waitFor({ state: 'detached' })
  }
  async function repeatMenus(el) {
    await el.scrollIntoViewIfNeeded()
    await leave()
    const idle = await snap(el)
    for (let i = 0; i < 4; i++) {
      if (i % 2) await el.press('Shift+F10')
      else await el.click({ button: 'right' })
      await closeMenu()
      await leave()
      assert.deepEqual(await snap(el), idle)
    }
  }

  await resize(1240, 820)
  await history.click()
  await check('sidebar keyboard takeover', () => handoff(queue))
  await check('sidebar menus', () => repeatMenus(search))
  await check('playlist keyboard takeover', () => handoff(albums.first()))
  await check('playlist menus', () => repeatMenus(albums.first()))
  await check('rapid route interruption', async () => {
    const targets = [history, queue, search, discover]
    for (const el of targets) await el.scrollIntoViewIfNeeded()
    const rects = await Promise.all(targets.map(el => el.boundingBox()))
    for (const i of [0, 2, 1, 3, 2, 0, 3, 0]) {
      const { x, y, width, height } = rects[i]
      await w.mouse.click(x + width / 2, y + height / 2)
      await targets[i].and(side.locator('[aria-current=page]')).waitFor()
    }
    await leave()
    await history.and(side.locator('[aria-current=page]')).waitFor()
    assert.equal(await side.locator('.nav:hover').count(), 0)
    for (const el of targets.slice(1)) {
      const idle = await snap(el)
      assert.equal(idle.icon, 'none')
      assert.equal(idle.backgroundColor, 'rgba(0, 0, 0, 0)')
    }
    await shot('rapid')
  })

  for (const [name, trigger, selector] of [
    ['queue', queue, '.queue-entry'],
    ['playlist', albums.first(), '.track.item[data-row]']
  ]) {
    await check(name + ' virtual list', async () => {
      await trigger.click()
      const entries = w.locator(selector)
      const row = entries.nth(2)
      await row.waitFor()
      await leave()
      // Right-click selects this row as well. Compare it in the same selection state.
      await row.locator('.track-name').click()
      assert.ok(await row.evaluate(el => el.classList.contains('selected')))
      await leave()
      const rest = await snap(row)
      await row.hover()
      assert.equal((await snap(row)).play, '1')
      await row.locator('.track-name').click({ button: 'right' })
      await closeMenu()
      await leave()
      assert.deepEqual(await snap(row), rest)
      await row.hover()
      // Scroll past the overscan buffer. The player caps individual wheel deltas.
      for (let i = 0; i < 18; i++) await w.mouse.wheel(0, 480)
      await w.waitForFunction(selector => {
        const rows = document.querySelectorAll(selector)
        return Number(rows[0]?.dataset.index || rows[0]?.dataset.row) > 5
      }, selector)
      await leave()
      await refocus()
      assert.ok(await entries.count() < 300)
      const recycled = entries.nth(2)
      assert.equal((await snap(recycled)).play, '0')
      assert.equal(await entries.locator('.hoverPlay').evaluateAll(nodes =>
        nodes.filter(n => getComputedStyle(n).opacity !== '0').length), 0)
      await history.click()
      await trigger.click()
      await leave()
      assert.equal((await snap(recycled)).play, '0')
    })
  }
  await check('discover chart menu and route return', async () => {
    await discover.click()
    await w.getByLabel(en ? 'Discover source' : '推荐音源', { exact: true }).selectOption('NC')
    await recommendationTab(w, en ? 'Charts' : '榜单')
    const card = w.locator('.discover-page .tile').filter({ hasText: 'Rank One' }).first()
    await card.waitFor()
    await card.hover()
    const more = card.locator('.resource-more')
    assert.equal(await more.evaluate(async el => {
      await Promise.allSettled(el.getAnimations().map(a => a.finished))
      return getComputedStyle(el).opacity
    }), '1')
    await more.click()
    await closeMenu()
    await history.click()
    await discover.click()
    await card.waitFor()
    await leave()
    const old = await more.evaluate(async el => {
      await Promise.allSettled(el.getAnimations().map(a => a.finished))
      return getComputedStyle(el).opacity
    })
    assert.equal(old, '0')
  })
  await search.click()
  await w.locator('.station').selectOption('NC')
  const input = w.locator('.lookup-field input')
  await input.fill('Night')
  await input.press('Enter')
  const track = w.locator('.track.item').filter({ hasText: 'Night 1' }).first()
  await track.waitFor()
  await check('search artist link', () => handoff(track.locator('.credit').first()))
  await check('search album link', () => handoff(track.locator('.credit').last()))
  await input.fill('')
  await w.locator('.lookup-more select').selectOption('playlistId')
  await input.fill('123')
  await input.press('Enter')
  await w.locator('.resource-song').first().waitFor()
  await check('detail retry', async () => {
    const retry = w.locator('.playlist-retry')
    await handoff(retry)
    await retry.click()
    await w.locator('.playlist-description').waitFor()
    assert.equal(await retry.count(), 0)
  })
  await check('playlist save', () => handoff(w.locator('.playlist-save').first()))
  await check('playlist save round trip', async () => {
    const save = w.locator('.playlist-save')
    await leave()
    const idle = await snap(save)
    await save.click()
    await w.locator('.playlist-save[aria-pressed=true]').waitFor()
    await save.click()
    await w.locator('.playlist-save[aria-pressed=false]').waitFor()
    await leave()
    assert.deepEqual(await snap(save), idle)
  })
  await check('playlist last action after refocus and exit', async () => {
    const refresh = w.locator('.playlist-actions button').last()
    await leave()
    const idle = await snap(refresh)
    await refresh.hover()
    await refresh.press('Shift+Tab')
    await w.keyboard.press('Tab')
    assert.ok(await refresh.evaluate(el => el.matches(':focus-visible')))
    await refocus()
    await leave()
    assert.ok(await refresh.evaluate(el => el === document.activeElement))
    assert.deepEqual(await snap(refresh), idle)
    await shot('refocused')
    await w.keyboard.press('Shift+Tab')
    await w.keyboard.press('Tab')
    assert.notDeepEqual(await snap(refresh), idle, 'Keyboard feedback did not return')
  })
  await check('playlist description', () => handoff(w.locator('.playlist-description button')))
  await check('playlist related', () => handoff(w.locator('.artist-related')))
  await check('playlist owner', () => handoff(w.locator('.playlist-owner button').first()))
  await check('playlist song credit', () => handoff(w.locator('.resource-song .credit').first()))
  await check('playlist song menu', () => repeatMenus(w.locator('.resource-song .resource-more').first()))
  await shot('entity')
  await resize(720, 530)
  await history.click()
  await check('compact playlist menus', () => repeatMenus(albums.first()))
  await check('compact navigation', () => handoff(search))
  await check('compact focus restoration', async () => {
    await leave()
    const idle = await snap(search)
    await search.hover()
    await refocus()
    await leave()
    assert.deepEqual(await snap(search), idle)
  })
  await shot('compact')
  await resize(940, 650)
  await w.evaluate(() => window.light.send({ type: 'settings', patch: {
    reduce: true, showTabText: false
  } }))
  await w.locator('main.reduce aside.icons-only').waitFor()
  await check('icon-only navigation', () => handoff(queue))
  await check('icon-only navigation menus', () => repeatMenus(search))
  await check('icon-only pointer exit', async () => {
    await leave()
    const idle = await snap(search)
    await search.hover()
    await search.press('Shift+F10')
    await closeMenu()
    await w.mouse.move(-4, -4)
    assert.deepEqual(await snap(search), idle)
  })
  await shot('icons')
  assert.deepEqual(errors, [])
  assert.deepEqual(failures, [])
} finally {
  await app.close()
}
