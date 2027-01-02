// 用 Chromium 真实命中测试覆盖离线曲库、队列、历史、下载和查询样本。
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { checkRecentSearches, checkReturnGeometry, checkReturnWheel } from '../helpers/list-return.mjs'
import { checkHistoryActions } from '../helpers/search-history.mjs'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// 使用真实队列命令触发浏览器对 scrollTop 的自动截短，再撤销并检查没有回跳。
async function checkQueueReturnChanges(w, grid) {
  const back = w.locator('.queue-full .queue-list + .list-return .back-to-top')
  const keys = await w.evaluate(async () => (await window.light.initial()).queue.map(entry => entry.key))
  const edit = async (action, rest) => {
    const result = await w.evaluate(async ({ action, rest }) => {
      const version = (await window.light.initial()).queueView.version
      return window.light.send({ type: 'queueEdit', action, keys: rest, version })
    }, { action, rest })
    assert.equal(result, '')
  }
  const bottom = () => grid.evaluate(el => { el.scrollTop = el.scrollHeight })
  await bottom()
  await back.hover()
  await back.focus()
  await edit('remove', keys.slice(2))
  await back.waitFor({ state: 'detached' })
  assert.ok(await grid.evaluate(el => el === document.activeElement && !el.scrollTop && !el.hasAttribute('data-return-space')))
  await edit('undo')
  await w.locator('.queue-full .queue-list[data-return-space]').waitFor()
  await w.mouse.wheel(0, 260)
  await back.waitFor()
  await bottom()
  await back.click()
  await edit('remove', keys.slice(22))
  await w.waitForFunction(() => {
    const list = document.querySelector('.queue-full .queue-list')
    return list && list.scrollHeight < 2500 && list.scrollHeight > list.clientHeight
  })
  await edit('undo')
  await w.locator('.queue-full .queue-list[data-returning]').waitFor({ state: 'detached' })
  await back.waitFor({ state: 'detached' })
  assert.ok(await grid.evaluate(el => el.scrollTop === 0 && el === document.activeElement))
  assert.deepEqual(await w.evaluate(async () => (await window.light.initial()).queue.map(entry => entry.key)), keys)
}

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
      searches: Array.from({ length: 20 }, (_, i) => '最近搜索 ' + i),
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
  async function checkReturnMotion(list) {
    const motion = await list.evaluate(async (el) => {
      const host = el.nextElementSibling
      const paint = () => new Promise((done) => requestAnimationFrame(done))
      async function transition(top, leaving) {
        el.scrollTop = top
        for (let i = 0; i < 10; i++) {
          await paint()
          const wrap = host.firstElementChild
          if (!wrap || wrap.inert !== leaving) continue
          const fade = wrap.getAnimations().find((a) => a.transitionProperty === 'opacity')
          if (!fade) continue
          fade.pause()
          fade.currentTime = fade.effect.getTiming().duration / 2
          const opacity = Number(getComputedStyle(wrap).opacity)
          const hidden = wrap.getAttribute('aria-hidden') === 'true'
          fade.play()
          return hidden === leaving && opacity > 0 && opacity < 1
        }
        return false
      }
      const enter = await transition(el.scrollHeight, false)
      const exit = await transition(0, true)
      el.scrollTop = el.scrollHeight
      await paint()
      return { enter, exit }
    })
    assert.deepEqual(motion, { enter: true, exit: true }, 'intermediate frames before reversal')
  }
  async function checkReturnOpacity(control, page = w) {
    const settled = () => control.evaluate(async (el) => {
      // 指针命中和计算样式可能跨帧。等本次交互产生的过渡结束，再读取绘制后的透明度。
      await new Promise(requestAnimationFrame)
      await Promise.allSettled(el.getAnimations().map((a) => a.finished))
      await new Promise(requestAnimationFrame)
      return Number(getComputedStyle(el).opacity)
    })
    const idle = await settled()
    assert.ok(idle >= 0.5 && idle < 0.8, 'resting control leaves the list visible')
    await control.hover()
    assert.equal(await settled(), 1)
    const box = await control.boundingBox()
    // 从真实移出事件采样，避免跨进程往返时整段退场已经播放完。
    const sample = await control.evaluateHandle(el => {
      const result = { opacity: null }
      el.addEventListener('pointerleave', () => requestAnimationFrame(() => {
        const fade = el.getAnimations().find(a => a.transitionProperty === 'opacity')
        if (!fade) return
        fade.pause()
        fade.currentTime = fade.effect.getTiming().duration / 2
        result.opacity = Number(getComputedStyle(el).opacity)
      }), { once: true })
      return result
    })
    await page.mouse.move(4, 4)
    const middle = await sample.evaluate(async result => {
      await new Promise(requestAnimationFrame)
      return result.opacity
    })
    await sample.dispose()
    assert.ok(middle > idle && middle < 1, 'opacity has an intermediate frame')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    assert.equal(await settled(), 1, 'hover reverses the fade')
    assert.deepEqual(await control.boundingBox(), box)
    await page.mouse.move(4, 4)
    assert.equal(await settled(), idle)
  }
  async function backToTop(list, selector, keyboard) {
    const control = w.locator('.back-to-top')
    await control.waitFor({ state: 'detached' })
    await list.evaluate((el) => { el.scrollTop = 30 })
    await frame()
    assert.equal(await control.count(), 0, selector + ' near top')
    if (keyboard) await checkReturnMotion(list)
    else await list.evaluate((el) => { el.scrollTop = el.scrollHeight })
    await w.getByRole('button', { name: '回到顶部', exact: true }).waitFor()
    await frame()
    await control.evaluate(el => Promise.allSettled(el.parentElement.getAnimations().map(a => a.finished)))
    await checkReturnGeometry(list, selector)
    assert.ok(await control.evaluate((button, selector) => {
      const box = button.getBoundingClientRect()
      const bar = document.querySelector('.playback-bar').getBoundingClientRect()
      const x = box.left + box.width / 2
      const y = box.top + box.height / 2
      return box.bottom < bar.top && button.contains(document.elementFromPoint(x, y)) &&
        !document.elementsFromPoint(x, box.top + 1).some((el) => el.closest(selector))
    }, selector), selector + ' clear of dock and last row')
    await checkReturnWheel(w, list, control, selector)
    if (keyboard) {
      await checkReturnOpacity(control)
      const interrupted = await list.evaluate(async (el) => {
        const button = el.nextElementSibling.querySelector('button')
        const start = el.scrollTop
        button.click()
        const paint = () => new Promise((done) => requestAnimationFrame(done))
        for (let i = 0; i < 10 && el.scrollTop === start; i++) await paint()
        const partial = el.scrollTop
        window.dispatchEvent(new WheelEvent('wheel', { deltaY: 1 }))
        for (let i = 0; i < 4; i++) await paint()
        return partial < start && partial > 0 && el.scrollTop === partial
      })
      assert.ok(interrupted, selector + ' wheel interrupts smooth return')
      await control.press('Enter')
    } else await control.click()
    await control.waitFor({ state: 'detached' })
    assert.equal(await list.evaluate((el) => el.scrollTop), 0, selector + ' returned to top')
    assert.ok(await list.evaluate((el) => el === document.activeElement), selector + ' focus restored')
  }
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
      // 反向会让搜索页头展开近一整行。须在同一绘制布局中比较静止指针与行位置。
      if (selector.startsWith('.search-page')) {
        await w.waitForFunction(() => !document.querySelector('.lookup-chrome')
          .getAnimations({ subtree: true }).some((a) => a instanceof CSSTransition))
        await frame()
      }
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
    await backToTop(list, selector, selector === music)
    console.log('Checked', selector)
  }
  // 只允许实际选择项与键盘焦点保持高亮。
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
  async function checkEnd(selector) {
    const button = w.getByRole('button', { name: '回到顶部', exact: true })
    await button.waitFor()
    assert.ok(await button.evaluate((el, selector) => {
      const active = document.querySelector(selector)
      if (!active) return false
      const row = active.getBoundingClientRect()
      const view = active.closest('[data-list-viewport]').getBoundingClientRect()
      const back = el.getBoundingClientRect()
      return row.bottom <= view.bottom + 1 && row.top >= view.top - 1 &&
        (row.bottom <= back.top || row.top >= back.bottom)
    }, selector), selector + ' End leaves the active row clear')
  }
  await go('本地音乐')
  const music = '.local-music .item[data-row]'
  await sweep(music, '.local-music .scroll:has(.item)')
  const start = w.locator(music).nth(1)
  await start.hover()
  await start.press('ArrowDown')
  await frame()
  await verifySelection(music, '.selected', 1)
  // 一次绘制前连续四次按键，暴露仍引用旧焦点的回调。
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
    if (key === 'End') await checkEnd(music + ':focus')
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
  await checkQueueReturnChanges(w, grid)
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
    if (key === 'End') await checkEnd(queue + '[data-focus]')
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
  await w.keyboard.press('End')
  await frame()
  await checkEnd('.hist-row:focus')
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
  // 结果页弹层与首页共用历史列表，内层回顶后仍可用键盘关闭并回到原入口。
  const recent = w.locator('.lookup-history')
  await recent.press('ArrowDown')
  await w.locator('.lookup-recent .lookup-keyword:focus').waitFor()
  await checkRecentSearches(w, win)
  await w.keyboard.press('Escape')
  await w.locator('.lookup-history:focus').waitFor()
  await checkHistoryActions(w, win, true)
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
  const top = w.getByRole('button', { name: 'Back to top', exact: true })
  await top.waitFor()
  await top.hover()
  assert.equal(await top.evaluate((el) => getComputedStyle(el).opacity), '1')
  await w.mouse.move(4, 4)
  assert.ok(await top.evaluate((el) => Number(getComputedStyle(el).opacity) < 1 &&
    !el.getAnimations().some((a) => a.transitionProperty === 'opacity')), 'reduced motion fades immediately')
  await w.emulateMedia({ forcedColors: 'active' })
  await frame()
  assert.ok(await top.evaluate((button) => {
    const icon = button.querySelector('[data-icon="backToTop"]')
    return getComputedStyle(button).opacity === '1' &&
      getComputedStyle(icon).backgroundColor !== getComputedStyle(button).backgroundColor
  }), 'visible return arrow under forced colors')
  assert.ok(await top.evaluate((button) => {
    const finalRow = document.querySelector('.favorites-page .item[data-row="95"]')
    return finalRow.getBoundingClientRect().bottom < button.getBoundingClientRect().top
  }), 'narrow favorites last row is not obscured')
  assert.equal(await top.evaluate((button) => {
    const list = button.closest('.list-return').previousElementSibling
    button.click()
    return list.scrollTop
  }), 0, 'reduced motion returns in the same frame')
  await w.locator('.back-to-top').waitFor({ state: 'detached' })
  const filter = w.getByPlaceholder('Search all favorites')
  await filter.fill('Echo 95')
  await w.waitForFunction(() => {
    const list = document.querySelector('.favorites-page [data-list-viewport]')
    return list && list.innerText.includes('Echo 95') && !list.hasAttribute('data-return-space')
  })
  assert.equal(await w.locator('.back-to-top').count(), 0, 'no control for a single match')
  // 迷你窗口没有主窗口的 main 祖先，按钮本身和 Reveal 外层的过渡都要能独立工作。
  await w.emulateMedia({ forcedColors: 'none' })
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: false } }))
  const opened = app.waitForEvent('window')
  await w.evaluate(() => window.light.send({ type: 'mini' }))
  const mini = await opened
  await mini.emulateMedia({ reducedMotion: 'no-preference' })
  await mini.getByRole('button', { name: 'Queue', exact: true }).click()
  const miniList = mini.locator('.mini-list')
  await mini.locator('.mini-list[data-return-space]').waitFor()
  await mini.mouse.move(4, 4)
  await checkReturnMotion(miniList)
  const back = mini.locator('.mini-list + .list-return .back-to-top')
  await back.waitFor()
  await checkReturnOpacity(back, mini)
  await checkReturnGeometry(miniList, '.mini-list')
  await checkReturnWheel(mini, miniList, back, '.mini-list')
  await back.click()
  await back.waitFor({ state: 'detached' })
  assert.equal(await miniList.evaluate((el) => el.scrollTop), 0)
  assert.ok(await miniList.evaluate((el) => el === document.activeElement))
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
