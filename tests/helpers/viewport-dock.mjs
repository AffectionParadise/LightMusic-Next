import assert from 'node:assert/strict'
import { checkReturnGeometry } from './list-return.mjs'

// 检查真实渲染目标和所有裁剪祖先。仅看 scrollHeight 会漏掉工具栏挡住末行的情况。
function obstruction(el) {
  const dock = document.querySelector('.playback-bar')
  const rect = el.getBoundingClientRect()
  let top = document.querySelector('main > header').getBoundingClientRect().bottom
  let bottom = dock.getBoundingClientRect().top
  const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
  if (!el.contains(hit)) return 'intercepted by ' + (hit?.className || hit?.tagName)
  if (dock.contains(el)) return ''
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (!['hidden', 'clip', 'scroll', 'auto'].includes(getComputedStyle(p).overflowY)) continue
    const r = p.getBoundingClientRect()
    top = Math.max(top, r.top)
    bottom = Math.min(bottom, r.bottom)
  }
  return rect.top < top - 1 || rect.bottom > bottom + 1
    ? [el.className, rect.top, rect.bottom, 'outside', top, bottom].join(' ')
    : ''
}

// 即使行能放下，过大的行内链接仍可能截获邻行点击，或由祖先裁掉歌手菜单大部分命中区。
function rowProblems(row) {
  const issues = []
  const title = row.querySelector('.track-name strong, .hist-song b, .job-name strong')
  if (!title || title.clientWidth < 48) issues.push('unreadable title')
  const controls = row.querySelectorAll(
    'button:enabled, .track-numbers small, .qb-label, .track-mark, .hist-date span'
  )
  const targets = []
  for (const el of controls) {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    const r = el.getBoundingClientRect()
    const name = el.className || el.tagName
    if (el.matches('button')) {
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      if (!el.contains(hit)) issues.push(name + ' intercepted by ' + hit?.className)
    }
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (p !== row && getComputedStyle(p).overflowX === 'visible') continue
      const clip = p.getBoundingClientRect()
      if (r.left < clip.left - 1 || r.right > clip.right + 1) issues.push(name + ' clipped by ' + p.className)
      if (p === row) break
    }
    if (el.matches('small, .qb-label, .more-credits') && el.scrollWidth > el.clientWidth + 1)
      issues.push(name + ' text clipped')
    for (const [other, box] of targets) {
      if (other.contains(el)) continue
      if (Math.min(r.right, box.right) > Math.max(r.left, box.left) + 1 &&
          Math.min(r.bottom, box.bottom) > Math.max(r.top, box.top) + 1)
        issues.push(name + ' overlaps ' + other.className)
    }
    targets.push([el, r])
  }
  return issues
}

// 预览和实际列表分别布局。交换列后要在真实行中检查歌手菜单，隐藏列也不能在窄屏重新占位。
async function checkMusicColumns(w, row, frame, label) {
  // 方向键选择曲目后，工具栏显示的是选区操作。
  await w.locator('.music-selection-group button:has([data-icon="clearSelection"])').click()
  const layout = w.getByRole('button', { name: /^(列表布局|Table layout)$/ })
  for (const [first, second] of [
    ['album', 'artist'], ['artist', 'hidden'], ['hidden', 'album'], ['hidden', 'hidden'], ['artist', 'album']
  ]) {
    await layout.click()
    const form = w.locator('form:has(.music-layout-preview)')
    await form.getByRole('combobox').nth(0).selectOption(first)
    await form.getByRole('combobox').nth(1).selectOption(second)
    await form.locator('.music-end .primary').click()
    await form.waitFor({ state: 'detached' })
    await row.focus()
    await frame()
    const step = [label, first, second].join(' ')
    const fields = await row.evaluate(el => [...el.querySelectorAll(':scope > .track-by, :scope > .track-record')].map(field =>
      !field.getClientRects().length ? 'hidden' : field.querySelector('.more-credits') ? 'artist' : 'album'
    ))
    assert.deepEqual(fields, [first, second], step)
    assert.deepEqual(await row.evaluate(rowProblems), [], step)
  }
}

export async function checkDock(w, nav, frame, count, label, resize) {
  const page = w.locator('.library > .content:not([hidden])')
  const find = process.platform === 'darwin' ? 'Meta+f' : 'Control+f'
  const check = async (target) => {
    await frame()
    const problem = await target.evaluate(obstruction)
    assert.equal(problem, '', label + ' ' + target + ' ' + problem)
  }
  const resizeWithFocus = async (target, jobs) => {
    const session = await w.context().newCDPSession(w)
    const deviceScaleFactor = await w.evaluate(() => devicePixelRatio)
    try {
      for (const [width, height] of [[844, 611], [843, 610], [460, 446], [460, 445], [345, 245]]) {
        await session.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false })
        await frame()
        await check(target)
        if (jobs) {
          assert.deepEqual(await target.evaluate(rowProblems), [], [label, width, height, 'downloads'].join(' '))
          await checkReturnGeometry(page.locator('.jobs'), [label, width, height, 'downloads'].join(' '))
        }
        assert.ok(await target.evaluate(el =>
          el === document.activeElement || el === document.activeElement.ariaActiveDescendantElement
        ), [label, width, height, 'lost focus'].join(' '))
      }
    } finally {
      await session.send('Emulation.clearDeviceMetricsOverride')
      await session.detach()
    }
    await frame()
    await check(target)
  }
  const visit = async (entry) => {
    await entry.click()
    await frame()
    const name = await entry.getAttribute('aria-label')
    const bounds = await page.evaluate((p) => {
      const bar = document.querySelector('.playback-bar').getBoundingClientRect()
      const sidebar = document.querySelector('.library > aside').getBoundingClientRect()
      const rect = p.getBoundingClientRect()
      return [rect.height, rect.bottom, sidebar.bottom, bar.top, p.scrollTop]
    })
    const [height, bottom, side, dock, y] = bounds
    assert.ok(height >= 64 && Math.max(bottom, side) < dock && y <= 1, [label, name, ...bounds].join(' '))
    await check(w.locator('.playback-bar .center .play'))
    await check(w.locator('.playback-bar .queue-trigger'))
  }
  // 沿用视口样本的导航顺序。歌单位于内置导航下方，需滚动侧栏。
  const lists = [
    [nav.nth(0), '.track[data-row]', 'data-row', true],
    [nav.nth(1), '.track[data-row]', 'data-row'],
    [nav.nth(2), '.hist-row', 'data-line'],
    [nav.nth(3), '.queue-entry', 'data-index'],
    [nav.nth(4), '.dl-slot', 'data-index'],
    [w.locator('aside .playlist-nav[aria-label="Playlist · 日落"]'), '.track[data-row]', 'data-row']
  ]
  for (const [entry, selector, attr, local] of lists) {
    await visit(entry)
    const queue = selector === '.queue-entry'
    const jobs = selector === '.dl-slot'
    const row = i => page.locator(selector + '[' + attr + '="' + i + '"]' + (jobs ? ' .job' : ''))
    // 恢复的虚拟列表可能靠近末端，此时首行尚未挂载。
    const focus = page.locator(queue ? '.queue-list' : jobs ? '.job' : selector).first()
    await focus.focus()
    for (const [key, index] of [['Home', 0], ['End', count - 1], ['Home', 0], ['ArrowDown', 1], ['End', count - 1]]) {
      await w.keyboard.press(key)
      const target = row(index)
      await target.waitFor()
      await check(target)
      assert.deepEqual(await target.evaluate(rowProblems), [], [label, selector, key].join(' '))
      assert.ok(await target.evaluate((el, queue) =>
        queue ? el.hasAttribute('data-focus') : el === document.activeElement, queue
      ), [label, selector, key].join(' '))
      if (resize && local && key === 'ArrowDown') await checkMusicColumns(w, target, frame, label)
      if (key === 'ArrowDown' && queue) {
        const artists = target.locator('.more-credits')
        await artists.click()
        await w.getByRole('menu').getByRole('menuitem').nth(2).waitFor()
        await w.keyboard.press('Escape')
        await w.waitForFunction(() => document.activeElement?.matches('.more-credits'))
        await check(artists)
        await focus.focus()
      }
    }
    if (resize) await resizeWithFocus(row(count - 1), jobs)
    if (jobs) {
      const more = row(count - 1).locator('.dl-more')
      await more.click()
      await w.locator('.popup-menu.dl-menu').waitFor()
      await w.keyboard.press('Escape')
      await w.waitForFunction(() => document.activeElement?.matches('.dl-more'))
      await check(more)
    }
    if (selector !== '.hist-row') {
      await w.keyboard.press(find)
      await check(page.locator('input:focus'))
    }
  }
  for (const entry of (await nav.all()).slice(5)) {
    await visit(entry)
    const control = page.locator('button:enabled:visible, select:enabled:visible').first()
    await control.evaluate(el => el.scrollIntoView({ block: 'nearest' }))
    await check(control)
  }
  await w.locator('.cover-trigger').click()
  const input = w.locator('.wall-search input')
  await input.click()
  await w.keyboard.press('ArrowDown')
  await check(w.locator('#cover-choice-0[data-cursor=true]'))
  await w.keyboard.press('End')
  const end = w.locator('#cover-choice-' + (count - 1) + '[data-cursor=true]')
  await check(end)
  const back = w.locator('.cover-wall + .list-return .back-to-top')
  await back.waitFor()
  await check(back)
  await back.click()
  await back.waitFor({ state: 'detached' })
  await check(w.locator('#cover-choice-0'))
  assert.ok(await w.locator('.cover-wall').evaluate(el => el.scrollTop === 0 && el === document.activeElement), label)
  await w.keyboard.press('End')
  await check(end)
  await w.keyboard.press(find)
  await check(input)
  await w.locator('.wall-locate').click()
  await check(w.locator('#cover-choice-0[data-cursor=true]'))
  // 矮窗口的索引可临时覆盖播放栏，直接核对回顶键的四边和命中，不能只看中心。
  await w.locator('.wall-index-toggle').click()
  const index = w.locator('.wall-entries')
  await index.locator('.wall-entry').first().waitFor()
  await index.evaluate(async el => {
    await Promise.allSettled(el.closest('.wall-drawer').getAnimations().map(animation => animation.finished))
    el.scrollTop = el.scrollHeight
  })
  const indexBack = w.locator('.wall-entries + .list-return .back-to-top')
  await indexBack.waitFor()
  await frame()
  await checkReturnGeometry(index, label + ' 封面索引')
  await indexBack.click()
  await indexBack.waitFor({ state: 'detached' })
  assert.ok(await index.evaluate(el => !el.scrollTop && el === document.activeElement), label)
  await w.keyboard.press('Escape')
  await index.waitFor({ state: 'hidden' })
  await w.locator('header .collapse').click()
  await nav.first().waitFor()
  console.log('Checked dock, sidebar, list navigation, menu return and cover grid', label)
}
