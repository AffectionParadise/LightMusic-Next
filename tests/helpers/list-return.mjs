import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function listWindow(app) {
  const w = await app.firstWindow()
  const win = await app.browserWindow(w)
  const errors = []
  w.on('pageerror', e => errors.push(e.name))
  return { w, win, errors, ...listChecks(w, win) }
}

// 只移入一次。回顶键退场后原位置可能在滚动区外，必须还能直接反向滚动。
export async function checkReturnWheel(page, list, button, name, toolbar = false) {
  const read = () => list.evaluate(el => el.scrollTop)
  const start = await read()
  assert.ok(start > 1, name + ' 滚轮起点')
  await button.hover()
  const center = await button.evaluate(el => {
    const box = el.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    return el.contains(document.elementFromPoint(x, y)) && [x, y]
  })
  assert.ok(center, name + ' 滚轮命中')
  // Playwright 发送设备滚轮距离，页面会按缩放倍数换算成 CSS 像素。
  await page.mouse.wheel(0, -Math.ceil((start + 100) * 3))
  if (toolbar) await page.locator('.fx-return:disabled').waitFor()
  else await button.waitFor({ state: 'detached' })
  assert.ok(await read() <= 1, name + ' 悬停上滚')
  await page.mouse.wheel(0, 240)
  const moved = await list.evaluate(async el => {
    for (let i = 0; i < 40 && el.scrollTop <= 1; i++) await new Promise(done => requestAnimationFrame(done))
    return el.scrollTop
  })
  assert.ok(moved > 1, name + ' 原地反向滚动')
  // 恢复末行，后续单独检查点击和键盘焦点。
  await page.mouse.move(1, 1)
  await list.evaluate(el => { el.scrollTop = el.scrollHeight })
  if (toolbar) await page.locator('.fx-return:enabled').waitFor()
  else await button.waitFor()
  await button.evaluate(async el => {
    await Promise.allSettled(el.parentElement.getAnimations().map(a => a.finished))
  })
  const delta = await button.evaluate((el, [x, y]) => {
    const box = el.getBoundingClientRect()
    return Math.max(Math.abs(box.left + box.width / 2 - x), Math.abs(box.top + box.height / 2 - y))
  }, center)
  assert.ok(delta <= 1, name + ' 滚轮前后按钮移动了 ' + delta)
}

// 检查实际滚动节点和同级按钮，嵌套列表回顶不能带动祖先。
export function listChecks(w, win, shots) {
  const frame = () => w.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const resize = async (width, height, zoom = 1) => {
    await win.evaluate((b, [width, height, zoom]) => {
      b.setContentSize(width, height)
      b.webContents.setZoomFactor(zoom)
    }, [width, height, zoom])
    await frame()
  }
  async function check(selector, { keyboard = false, focus, shot, en = false, last, scope = w, compact = false, size = 40, endGap } = {}) {
    const list = scope.locator(selector)
    const button = scope.locator(selector + ' + .list-return .back-to-top')
    await list.waitFor()
    if (!compact) await scope.locator(selector + '[data-return-space]').waitFor()
    await list.scrollIntoViewIfNeeded()
    await w.mouse.move(1, 1)
    await frame()
    const info = await list.evaluate(el => {
      const css = getComputedStyle(el)
      const height = el.clientHeight - (parseFloat(css.scrollPaddingTop) || 0) - (parseFloat(css.scrollPaddingBottom) || 0)
      const end = el.scrollHeight - el.clientHeight
      return { height, end, overflow: css.overflowY, space: el.hasAttribute('data-return-space') }
    })
    if (compact && !info.space) {
      assert.ok(['visible', 'hidden', 'clip'].includes(info.overflow) || info.end < Math.min(144, Math.max(48, info.height / 3)) + 1, selector + JSON.stringify(info))
      assert.equal(await button.count(), 0)
      console.log('SHORT', selector, info)
      return false
    }
    assert.ok(info.space, selector + ' ' + JSON.stringify(info))
    const position = async y => list.evaluate((el, y) => { el.scrollTop = y ?? el.scrollHeight }, y)
    const ancestors = () => list.evaluate(el => {
      const offsets = []
      for (let p = el.parentElement; p; p = p.parentElement) offsets.push(p.scrollTop)
      return offsets
    })
    await position(0)
    await button.waitFor({ state: 'detached' })
    const origin = await ancestors()
    const threshold = Math.ceil(Math.min(144, Math.max(48, info.height / 3)))
    // 有滚动吸附的列表只能停在行首，按实际落点检查触发条件。
    await position(threshold - 4)
    await frame()
    if (await list.evaluate(el => el.scrollTop) < threshold - 1)
      assert.equal(await button.count(), 0, selector + ' before threshold')
    await position(threshold + 2)
    if (await list.evaluate(el => el.scrollTop) < threshold) await position(threshold + 40)
    await button.waitFor()
    const extent = await list.evaluate(el => el.scrollHeight)
    await position()
    await frame()
    await button.evaluate(el => Promise.all(el.parentElement.getAnimations().map(a => a.finished.catch(() => {}))))
    // 延迟布局的行进入视口后会用实测高度替换占位。仅当内容变高时继续滚到新末尾。
    if (await list.evaluate((el, previous) => el.scrollHeight > previous, extent)) {
      await position()
      await frame()
      assert.ok(await list.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight <= 1), selector + ' end')
    }
    assert.equal(await button.getAttribute('aria-label'), en ? 'Back to top' : '回到顶部')
    const metrics = await checkReturnGeometry(list, selector, last, size)
    if (endGap !== undefined) {
      const gap = metrics.rect[1] - metrics.bottom
      assert.ok(Math.abs(gap - endGap) <= 1, selector + ' 末行与回顶键的间距 ' + gap)
    }
    if (shot && shots) {
      const png = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
      writeFileSync(join(shots, shot + '.png'), Buffer.from(png, 'base64'))
    }
    assert.ok(metrics.clear && metrics.y > 0, selector + ' ' + JSON.stringify(metrics))
    await checkReturnWheel(w, list, button, selector)
    if (keyboard) await button.press('Enter')
    else await button.click()
    await button.waitFor({ state: 'detached' })
    await scope.locator(selector + '[data-returning]').waitFor({ state: 'detached' })
    await frame()
    assert.equal(await list.evaluate(el => el.scrollTop), 0, selector + ' scroll')
    assert.ok(await scope.locator(focus || selector).evaluate(el => document.activeElement === el), selector + ' focus')
    assert.deepEqual(await ancestors(), origin, selector + ' parent scroll')
    console.log('PASS', selector, shot ?? '', threshold, metrics.y, ...metrics.edges)
    return true
  }
  return { check, frame, resize }
}

export async function checkRecentSearches(w, win) {
  const { frame, check, resize } = listChecks(w, win)
  await w.locator('.lookup-recent').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  const historyList = w.locator('.lookup-recent .history-chips')
  const historyReturn = w.locator('.lookup-recent .back-to-top')
  // 用滚动条内侧到行尾的实测距离判定留白，不能把按钮未出现时的固定空列当作安全区。
  const historyGeometry = () => historyList.evaluate(el => {
    const list = el.getBoundingClientRect()
    const right = list.left + el.clientLeft + el.clientWidth
    const rows = [...el.querySelectorAll('.lookup-chip')]
    const gaps = rows.map(row => right - row.getBoundingClientRect().right)
    const visible = rows.filter(row => {
      const rect = row.getBoundingClientRect()
      return rect.top >= list.top - 1 && rect.bottom <= list.bottom + 1
    })
    return {
      count: rows.length,
      gap: [Math.min(...gaps), Math.max(...gaps)],
      width: rows[0].getBoundingClientRect().width,
      hit: visible.length > 0 && visible.every(row => {
        const remove = row.querySelector('.lookup-remove')
        const box = remove.getBoundingClientRect()
        return remove.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      })
    }
  })
  const initialHistory = await historyGeometry()
  assert.ok(initialHistory.gap.every(gap => Math.abs(gap - 4) <= 1) && initialHistory.hit, JSON.stringify(initialHistory))
  await historyList.evaluate(el => { el.scrollTop = Math.floor(el.scrollHeight / 2) })
  await historyReturn.waitFor()
  await frame()
  assert.deepEqual(await historyGeometry(), initialHistory)
  await historyList.evaluate(el => { el.scrollTop = el.scrollHeight })
  await frame()
  assert.deepEqual(await historyGeometry(), initialHistory)
  await historyList.locator('.lookup-remove').last().click()
  await historyList.locator('.lookup-remove:focus').waitFor()
  assert.deepEqual(await historyGeometry(), { ...initialHistory, count: initialHistory.count - 1 })
  await check('.lookup-recent .history-chips', { size: 40, keyboard: true })

  // 单行窗口向下停在两个关键词中间时，必须至少有一个完整可点击的选项。
  const previous = await win.evaluate(b => [...b.getContentSize(), b.webContents.getZoomFactor()])
  try {
    await resize(690, 490, 2)
    await w.waitForFunction(() => innerHeight <= 250)
    await historyList.evaluate(el => {
      const rows = el.querySelectorAll('.lookup-chip')
      el.scrollTop = (rows[4].offsetTop + rows[5].offsetTop) / 2 - rows[0].offsetTop
    })
    await historyReturn.waitFor()
    await frame()
    const narrow = await historyGeometry()
    assert.ok(narrow.hit && narrow.gap.every(gap => Math.abs(gap - 4) <= 1), JSON.stringify(narrow))
    await check('.lookup-recent .history-chips', { last: '.lookup-chip:last-child' })
  } finally {
    await resize(...previous)
  }
}

// 在同一帧检查按钮、滚动边界和实际命中。长列表反馈和多层弹窗共用这一几何检查。
export async function checkReturnGeometry(list, selector, last, size = 40) {
  const metrics = await list.evaluate((el, last) => {
    const target = el.nextElementSibling.querySelector('.back-to-top')
    const b = target.getBoundingClientRect()
    const bounds = el.getBoundingClientRect()
    // 侧停靠使用列表右侧的独立留位，整个按钮应在留位内，不能覆盖列表或超出可见窗口。
    const side = el.dataset.returnDock === 'side'
    const inHeader = el.dataset.returnDock === 'header'
    const toolbar = el.dataset.returnDock === 'toolbar'
    const scope = el.closest('[role="dialog"], .queue-board, .account-content, .cover-browser')
    const slot = el.matches('.pref-side nav') ? '.end > .list-return-slot' : '.list-return-slot'
    const symbol = toolbar ? scope.querySelector(slot).getBoundingClientRect()
      : inHeader && el.parentElement.querySelector('.history-symbol').getBoundingClientRect()
    const neighbors = toolbar ? [...scope.querySelector(slot).parentElement.querySelectorAll('button, input, [role="button"]')] : []
    const title = inHeader && el.parentElement.querySelector('.search-caption').getBoundingClientRect()
    const left = side ? bounds.right : bounds.left
    const right = side
      ? Math.min(innerWidth, bounds.right + parseFloat(getComputedStyle(el).marginInlineEnd))
      : bounds.right
    const final = (last ? el.querySelector(last) : el.lastElementChild)?.getBoundingClientRect()
    // 测量用户实际看见的边界，不用组件的布局变量推导期望值。
    let floor = bounds.top + el.clientTop + el.clientHeight
    if (el.closest('.library-wrap')) {
      for (const layer of document.querySelectorAll('main > .playback-bar, main > .qs-player')) {
        const box = layer.getBoundingClientRect()
        if (box.width && box.height && box.left < b.right && box.right > b.left && box.bottom > bounds.top)
          floor = Math.min(floor, box.top)
      }
    }
    const edge = side ? right : bounds.left + el.clientLeft + el.clientWidth
    return {
      rect: [b.x, b.y, b.width, b.height],
      // 标题复用原图标中心。浮动及侧边按钮仍逐边核对可见区的八像素间距。
      edges: inHeader || toolbar
        ? [symbol.x + symbol.width / 2 - b.x - b.width / 2, symbol.y + symbol.height / 2 - b.y - b.height / 2]
        : [edge - b.right, floor - b.bottom],
      expected: inHeader || toolbar ? [0, 0] : [8, 8],
      bounds: [bounds.x, bounds.y, bounds.width, bounds.height],
      cover: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('button, [data-list-viewport], .dialog, .row, main')?.className,
      hit: [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([x, y]) =>
        target.contains(document.elementFromPoint(b.x + b.width * (0.5 + x), b.y + b.height * (0.5 + y)))),
      inside: toolbar
        ? b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1 &&
          (b.bottom <= bounds.top + 1 || b.top >= bounds.bottom - 1)
        : b.left >= left - 1 && b.right <= right + 1 &&
          (inHeader ? b.top >= -1 && b.bottom <= bounds.top + 1 : b.top >= bounds.top - 1 && b.bottom <= bounds.bottom + 1),
      clear: !!final && (toolbar
        ? neighbors.every(node => {
            const r = node.getBoundingClientRect()
            return Math.min(b.right, r.right) <= Math.max(b.left, r.left) + 1 ||
              Math.min(b.bottom, r.bottom) <= Math.max(b.top, r.top) + 1
          }) && !el.hasAttribute('data-return-short') && getComputedStyle(el, '::after').content === 'none' &&
          final.bottom <= floor + 1 && (bounds.bottom <= b.top + 1 || bounds.top >= b.bottom - 1)
        : inHeader
        ? b.right <= title.left + 1 && final.top >= b.bottom - 1 && parseFloat(getComputedStyle(el).paddingInlineEnd) <= 4
        : final.bottom <= b.top + 1 || final.right <= b.left + 1),
      bottom: final?.bottom, height: el.clientHeight, y: el.scrollTop
    }
  }, last)
  // 锚点坐标保留分数，滚动区的 clientWidth 则是整数。
  assert.ok(metrics.rect.slice(2).every(n => Math.abs(n - size) < 1) && metrics.edges.every((n, i) => Math.abs(n - metrics.expected[i]) <= 1),
    selector + ' ' + JSON.stringify(metrics))
  assert.ok(metrics.hit && metrics.inside, selector + ' ' + JSON.stringify(metrics))
  return metrics
}
