// Real Chromium hit testing over offline library, queue, history, download and lookup fixtures.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const scale = process.argv.includes('--150') ? 1.5 : process.argv.includes('--125') ? 1.25 : 1
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-feedback-'))
const ids = Array.from({ length: 96 }, (_, i) => 'song-' + i)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      lists: [
        { id: 'local', title: '本地音乐', kind: 'local', ids },
        { id: 'liked', title: '我的收藏', kind: 'collection', ids }
      ],
      data: Object.fromEntries(
        ids.map((id, i) => [
          id,
          {
            id,
            title: '山谷 Echo ' + i,
            artist: 'River',
            album: 'Rain ' + i,
            path: join(profile.path, id + '.wav'),
            duration: 180
          }
        ])
      ),
      history: ids,
      queue: ids.map((id) => ({ id, key: id })),
      current: ids[0],
      jobs: ids.map((id, i) => ({
        id: String(i + 1).padStart(64, '0'),
        title: id,
        kind: 'music',
        state: '中断',
        bytes: 0,
        total: 0
      })),
      prefs: {
        language: 'zh',
        theme: 'default',
        followOS: false,
        reduce: false,
        autoResume: false,
        autoCheckUpdates: false,
        onlineLyrics: false,
        hotSearch: false,
        suggest: false
      }
    })
  )
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(7500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.waitForSelector('main:not(.reduce)')
  const win = await app.browserWindow(w)
  await win.evaluate((win) => win.setContentSize(1100, 800))
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('lookup')
    ipcMain.handle('lookup', (_, id, { source }) => ({
      items: [],
      responded: 1,
      ended: [source],
      more: false,
      failed: [],
      issues: {},
      songs: Array.from({ length: 60 }, (_, i) => ({
        source: 'NC',
        id: 'NC' + i,
        title: 'Echo ' + i,
        artist: 'River',
        duration: 180 + i,
        format: 'NC'
      }))
    }))
  })
  const go = (name) => w.locator('aside').getByRole('button', { name, exact: true }).first().click()
  const frame = () =>
    w.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    )
  const clear = 'rgba(0, 0, 0, 0)'
  const problems = new Set()
  const expect = (ok, message) => {
    if (!ok) problems.add(message)
  }
  const state = (selector) =>
    w.evaluate(
      (selector) =>
        [...document.querySelectorAll(selector)]
          .filter((el) => el.getClientRects().length)
          .map((el) => {
            const rect = el.getBoundingClientRect()
            const x = Math.round(rect.left + 6)
            const y = Math.round(rect.top + rect.height / 2)
            const cell = el.querySelector(':scope > .item')
            return {
              x,
              y,
              height: rect.height,
              hit: el.contains(document.elementFromPoint(x, y)),
              hover: el.matches(':hover'),
              current: el.matches('.current'),
              fill: getComputedStyle(el).backgroundColor,
              cell: cell && getComputedStyle(cell).backgroundColor,
              tweens: el
                .getAnimations()
                .filter((a) =>
                  ['background-color', 'box-shadow', 'transform', 'translate'].includes(
                    a.transitionProperty
                  )
                )
                .map((a) => a.transitionProperty)
            }
          }),
      selector
    )
  async function sweep(selector, scroller) {
    await w.locator(selector).first().waitFor()
    await w.mouse.move(4, 4)
    await w.evaluate(() => document.fonts.ready)
    await frame()
    const visible = (await state(selector)).filter((r) => r.hit && !r.current)
    assert.ok(visible.length >= 3, selector + ' ' + visible.length)
    const cold = visible[0].fill
    const [a, b, c] = visible
    for (const p of [a, b, c, b, a, c, a]) {
      await w.mouse.move(p.x, p.y)
      const rows = await state(selector)
      const hovered = rows.filter((r) => r.hover)
      expect(hovered.length === 1 && Math.abs(hovered[0].y - p.y) < 2, selector + ' hit')
      expect(hovered[0]?.fill !== cold, selector + ' delayed hover')
      expect(
        rows.every((r) => !r.tweens.length),
        selector + ' transition'
      )
      expect(
        rows.every((r) => r.hover || r.current || r.fill === cold),
        selector + ' trail'
      )
      expect(
        rows.every((r) => !r.cell || r.cell === clear),
        selector + ' double fill'
      )
    }
    await w.mouse.wheel(0, 260)
    await w.waitForFunction((selector) => document.querySelector(selector).scrollTop > 0, scroller)
    await frame()
    await w.mouse.wheel(0, -260)
    await frame()
    const list = w.locator(scroller).first()
    for (const top of [1480, 2800, 620, 0]) {
      await list.evaluate((el, top) => {
        el.scrollTop = top
      }, top)
      await frame()
      const rows = await state(selector)
      expect(
        rows.every((r) => !r.tweens.length && (r.current || r.hover || r.fill === cold)),
        selector + ' scroll trail'
      )
      expect(
        rows.some((r) => r.hit),
        selector + ' blank after scroll'
      )
      expect(rows.filter((r) => r.hover).length <= 1, selector + ' duplicate hover')
      expect(
        rows.every((r) => !r.hover || Math.abs(r.y - a.y) <= r.height / 2 + 1),
        selector + ' offset'
      )
    }
    await w.mouse.move(4, 4)
    const exited = await state(selector)
    expect(
      exited.every((r) => !r.hover && (r.current || r.fill === cold)),
      selector + ' exit'
    )
    console.log('Checked', selector)
  }
  // Only actual selections and the keyboard focus may remain highlighted.
  async function verifySelection(selector, selected, count) {
    const rows = await w.locator(selector).evaluateAll(
      (els, selected) =>
        els.map((el) => {
          const cell = el.querySelector(':scope > .item')
          return {
            chosen: el.matches(selected),
            current: el.matches('.current'),
            focus: el.matches(':focus-within'),
            fill: getComputedStyle(el).backgroundColor,
            cell: cell && getComputedStyle(cell).backgroundColor,
            transitioning: el
              .getAnimations()
              .some((a) => ['background-color', 'box-shadow'].includes(a.transitionProperty))
          }
        }),
      selected
    )
    const chosen = rows.filter((r) => r.chosen)
    assert.equal(chosen.length, count, selector)
    assert.ok(
      chosen.every((r) => r.fill !== clear && r.fill === chosen[0].fill),
      selector + ' selected'
    )
    assert.ok(
      rows.every((r) => !r.transitioning && (!r.cell || r.cell === clear)),
      selector + ' overlapping fills'
    )
    assert.ok(
      rows.every((r) => r.chosen || r.current || r.focus || r.fill === clear),
      selector + ' stale hover'
    )
  }
  await go('本地音乐')
  const music = '.local-music .item[data-row]'
  await sweep(music, '.local-music .scroll:has(.item)')
  const start = w.locator(music).nth(1)
  await start.hover()
  await start.press('ArrowDown')
  await frame()
  await verifySelection(music, '.selected', 1)
  // Four keydowns before a paint expose callbacks that still use the old focus.
  await w.evaluate(() => {
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) {
      document.activeElement.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      )
    }
  })
  await frame()
  for (const [key, index] of [
    ['', 4],
    ['End', 95],
    ['Home', 0],
    ['End', 95],
    ['ArrowUp', 94],
    ['Home', 0]
  ]) {
    if (key) await w.keyboard.press(key)
    await frame()
    assert.equal(
      await w.locator(music + '.selected:focus[data-row="' + index + '"]').count(),
      1,
      key || 'burst'
    )
  }
  await w.keyboard.press('Shift+ArrowDown')
  await w.keyboard.press('Shift+ArrowDown')
  await verifySelection(music, '.selected', 3)
  await w.keyboard.press('Shift+ArrowUp')
  await verifySelection(music, '.selected', 2)
  await go('播放队列')
  const queue = '.queue-full .queue-entry'
  await sweep(queue, '.queue-full .queue-list')
  const grid = w.locator('.queue-full .queue-list')
  await grid.press('Home')
  await grid.press('ArrowDown')
  await grid.press('Space')
  await grid.press('Shift+ArrowDown')
  await w.locator(queue).nth(3).hover()
  for (const key of ['ArrowDown', 'ArrowUp', 'End', 'Home']) {
    await grid.press(key)
    await frame()
    const active = await grid.evaluate((el) => {
      const id = el.getAttribute('aria-activedescendant')
      return [...el.querySelectorAll('.queue-entry')]
        .filter((row) => getComputedStyle(row).boxShadow !== 'none')
        .map((row) => row.matches('[data-focus]') && row.id === id)
    })
    assert.deepEqual(active, [true], key + ' queue focus')
  }
  await verifySelection(queue, '[aria-selected=true]', 2)
  await go('播放历史')
  await sweep('.hist-row', '.hist-scroll')
  const history = w.locator('.hist-row')
  await history.nth(1).hover()
  await history.nth(1).press('ArrowDown')
  await w.keyboard.press('Space')
  await w.keyboard.press('ArrowUp')
  await verifySelection('.hist-row', '[data-picked=true]', 1)
  await go('下载管理')
  await sweep('.jobs .job', '.jobs')
  const jobs = w.locator('.jobs .job')
  await jobs.nth(1).hover()
  await jobs.nth(1).locator('input[type=checkbox]').press('Space')
  await jobs.nth(2).locator('input[type=checkbox]').press('Space')
  await verifySelection('.jobs .job', '[data-selected=true]', 2)
  await w.keyboard.press('Escape')
  await verifySelection('.jobs .job', '[data-selected=true]', 0)
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const input = w.locator('.search-page .lookup-field input')
  await input.fill('echo')
  await input.press('Enter')
  await sweep('.search-page .track.item', '.search-page .scroll:has(.item)')
  const results = w.locator('.search-page .track.item')
  await results.nth(1).hover()
  await results.nth(1).press('ArrowDown')
  await w.keyboard.press('Shift+ArrowDown')
  await verifySelection('.search-page .track.item', '.selected', 2)
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  const field = w.locator('.pref-search input')
  await field.fill('播放')
  const hits = w.locator('.pref-results button')
  await hits.nth(2).hover()
  await field.press('ArrowDown')
  await frame()
  const picked = await hits.evaluateAll((els) => {
    const selected = els.find((el) => el.classList.contains('picked'))
    return els.filter(
      (el) => getComputedStyle(el).backgroundColor === getComputedStyle(selected).backgroundColor
    ).length
  })
  expect(picked === 1, 'settings ' + picked)
  assert.ok(await hits.nth(3).evaluate((el) => el.classList.contains('picked')))
  await field.press('Escape')
  await w.keyboard.press('Escape')
  await field.waitFor({ state: 'hidden' })
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { language: 'en', appearanceMode: 'light', theme: 'day', reduce: true }
    })
  )
  await w.waitForSelector('main.light.reduce')
  await win.evaluate((win) => win.setContentSize(730, 600))
  await go('Favorites')
  const favorites = '.favorites-page .item[data-row]'
  const liked = w.locator(favorites)
  await liked.nth(1).hover()
  await liked.nth(1).press('End')
  const last = w.locator(favorites + '.selected:focus[data-row="95"]')
  await last.waitFor()
  assert.ok(
    await last.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(box.left + 20, box.bottom - 4))
    }),
    'last favorite above playback bar'
  )
  await w.keyboard.press('ArrowUp')
  await verifySelection(favorites, '.selected', 1)
  await w.locator(favorites + '[data-row="95"]').hover()
  const active = (await state(favorites)).filter((r) => r.hover)
  assert.equal(active.length, 1)
  assert.notEqual(active[0].fill, clear)
  assert.deepEqual(errors, [])
  assert.deepEqual([...problems], [])
  console.log('PASS list feedback at scale', scale)
} finally {
  try {
    await app?.close()
  } finally {
    profile.remove()
  }
}
