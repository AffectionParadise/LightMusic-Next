import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function listWindow(app) {
  const w = await app.firstWindow()
  const win = await app.browserWindow(w)
  const errors = []
  w.on('pageerror', e => errors.push(e.name))
  const { check, frame } = listChecks(w, win)
  const resize = async (width, height, zoom = 1) => {
    await win.evaluate((b, [width, height, zoom]) => {
      b.setContentSize(width, height)
      b.webContents.setZoomFactor(zoom)
    }, [width, height, zoom])
    await frame()
  }
  return { w, win, errors, check, frame, resize }
}

// 检查实际滚动节点和同级按钮，嵌套列表回顶不能带动祖先。
export function listChecks(w, win, shots) {
  const frame = () => w.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  async function check(selector, { keyboard = false, focus, shot, en = false, last, scope = w, compact = false, size = 40 } = {}) {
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
    if (shot && shots) {
      const png = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
      writeFileSync(join(shots, shot + '.png'), Buffer.from(png, 'base64'))
    }
    assert.ok(metrics.clear && metrics.y > 0, selector + ' ' + JSON.stringify(metrics))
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
  return { check, frame }
}

// 在同一帧检查按钮、滚动边界和实际命中。长列表反馈和多层弹窗共用这一几何检查。
export async function checkReturnGeometry(list, selector, last, size = 40) {
  const metrics = await list.evaluate((el, last) => {
    const target = el.nextElementSibling.querySelector('.back-to-top')
    const b = target.getBoundingClientRect()
    const bounds = el.getBoundingClientRect()
    // 侧停靠使用列表右侧的独立留位，整个按钮应在留位内，不能覆盖列表或超出可见窗口。
    const side = el.dataset.returnSide === 'true'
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
      edges: [edge - b.right, floor - b.bottom],
      bounds: [bounds.x, bounds.y, bounds.width, bounds.height],
      cover: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('button, [data-list-viewport], .dialog, .row, main')?.className,
      hit: [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([x, y]) =>
        target.contains(document.elementFromPoint(b.x + b.width * (0.5 + x), b.y + b.height * (0.5 + y)))),
      inside: b.left >= left - 1 && b.right <= right + 1 &&
        b.top >= bounds.top - 1 && b.bottom <= bounds.bottom + 1,
      clear: !!final && (final.bottom <= b.top + 1 || final.right <= b.left + 1) &&
        (el.dataset.returnSide !== 'inside' || Array.from(el.children).every(row => row.getBoundingClientRect().right <= b.left + 1)),
      bottom: final?.bottom, height: el.clientHeight, y: el.scrollTop
    }
  }, last)
  // 锚点坐标保留分数，滚动区的 clientWidth 则是整数。
  assert.ok(metrics.rect.slice(2).every(n => Math.abs(n - size) < 1) && metrics.edges.every(n => Math.abs(n - 8) <= 1),
    selector + ' ' + JSON.stringify(metrics))
  assert.ok(metrics.hit && metrics.inside, selector + ' ' + JSON.stringify(metrics))
  return metrics
}
