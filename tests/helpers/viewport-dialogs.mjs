import assert from 'node:assert/strict'
import { checkReturnGeometry } from './list-return.mjs'

// 可见性不能只看弹层边框。缩放时焦点可以还在原按钮上，但按钮已在几屏之外。
async function checkTarget(target, label, focused = true) {
  const result = await target.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const hit = (x, y) => el.contains(document.elementFromPoint(x, y))
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2
    return {
      focus: document.activeElement === el,
      horizontal: hit(box.left + 4, cy) && hit(box.right - 4, cy),
      vertical: hit(cx, box.top + 3) && hit(cx, box.bottom - 3),
      center: hit(cx, cy),
      overflow: el.scrollWidth - el.clientWidth,
      rect: [box.x, box.y, box.width, box.height]
    }
  })
  assert.ok((!focused || result.focus) && result.horizontal && result.vertical && result.center &&
    result.overflow <= 1, label + ' ' + JSON.stringify(result))
}

export async function checkCompactDialogs({ app, w, win, open, zoom, label, frame }) {
  const close = async () => {
    await open('')
    await w.locator('.backdrop').waitFor({ state: 'hidden' })
  }
  // 极矮窗口中不能用挤掉第一行来换取标题按钮的空间。
  await open('queue')
  const queue = w.locator('.queue-panel .queue-list')
  // 上一语言的队列检查停在列表底部，复用窗口时先回到实际第一项。
  await queue.evaluate(el => { el.scrollTop = 0 })
  const first = queue.locator('.queue-entry[data-index="0"]')
  await first.waitFor()
  await frame()
  const insets = await first.evaluate(row => {
    const r = row.getBoundingClientRect()
    const bounds = row.closest('.queue-list').getBoundingClientRect()
    return [r.top - bounds.top, bounds.bottom - r.bottom]
  })
  assert.ok(insets.every(n => n >= -1), label + ' queue first entry ' + JSON.stringify(insets))
  await queue.evaluate(el => { el.scrollTop = el.scrollHeight })
  await w.locator('.queue-panel .back-to-top').waitFor()
  await frame()
  const metrics = await checkReturnGeometry(queue, 'queue first and last')
  assert.ok(metrics.clear && Math.abs(metrics.bounds[1] + metrics.bounds[3] - metrics.bottom) <= 1,
    label + ' queue return ' + JSON.stringify(metrics))
  await checkTarget(w.locator('.queue-panel .qb-mode'), label + ' queue mode', false)
  await close()
  const scale = async (value) => {
    const width = await win.evaluate((b, v) => {
      b.webContents.setZoomFactor(v)
      return b.getContentSize()[0]
    }, value)
    await w.waitForFunction(([v, width]) => Math.abs(innerWidth * v - width) < 4, [value, width])
    await frame()
  }
  await open('settings:sources')
  const entry = w.locator('.settings .source-config-entry')
  await entry.waitFor()
  await scale(1)
  await entry.focus()
  await frame()
  await checkTarget(entry, label + ' source entry')
  await scale(zoom)
  await checkTarget(entry, label + ' source entry after zoom')
  // 在侧栏和卡片的临界尺寸往返，确保工具位与后续换行不会带走焦点。
  for (const value of [1.75, 1.64, zoom]) {
    await scale(value)
    await checkTarget(entry, label + ' source reflow ' + value)
  }
  await entry.press('Enter')
  const nested = w.locator('.source-config-dialog')
  await nested.waitFor()
  await w.keyboard.press('Escape')
  await nested.waitFor({ state: 'hidden' })
  await frame()
  await checkTarget(entry, label + ' source configuration return')
  // 鼠标关闭时没有键盘焦点环，缩放期间不可交互的父层仍须找回原入口。
  await scale(1)
  await entry.click()
  await nested.waitFor()
  await scale(zoom)
  await nested.locator('.source-login-title .btn').click()
  await nested.waitFor({ state: 'hidden' })
  await frame()
  await checkTarget(entry, label + ' pointer return after zoom')
  const register = w.locator('.settings [data-account="KG"] .account-line button.pill').filter({ hasText: /登记设备|Register device/ })
  await register.focus()
  await frame()
  await checkTarget(register, label + ' device registration')
  await w.locator('.pref-side [data-page="connections"]').click()
  const heading = w.locator('.folia-ai-heading')
  await heading.focus()
  await frame()
  await checkTarget(heading, label + ' remote AI')
  await w.locator('.pref-side [data-page="themes"]').click()
  const finishes = w.locator('.finish-choices input[type=radio]')
  await finishes.first().waitFor({ state: 'attached' })
  for (const choice of await finishes.all()) {
    await choice.focus()
    await frame()
    const description = label + ' material preview ' + await choice.getAttribute('value')
    await checkTarget(choice, description)
    assert.ok(await choice.evaluate(el => {
      const view = el.closest('.pref-page').getBoundingClientRect()
      const tile = el.closest('label').getBoundingClientRect()
      return tile.top >= view.top - 1 && tile.bottom <= view.bottom + 1
    }), description + ' clipped')
  }
  // 放在底边验证整块按钮，包括常规中心命中检查覆盖不到的右下角。
  await w.locator('.pref-side [data-page="about"]').click()
  const credits = w.locator('.credit-wall > button')
  await credits.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }))
  const top = w.locator('.settings .pref-page + .list-return .back-to-top')
  await top.waitFor()
  await frame()
  assert.ok(await credits.evaluate(el => {
    const corner = el.getBoundingClientRect()
    const page = el.closest('.pref-page')
    const back = page.nextElementSibling.querySelector('.back-to-top').getBoundingClientRect()
    return back.bottom <= page.getBoundingClientRect().top + 1 && parseFloat(getComputedStyle(page).paddingInlineEnd) <= 9 &&
      el.contains(document.elementFromPoint(corner.right - 9, corner.bottom - 7))
  }), label + ' credits behind back-to-top')
  // 缩放比降低一档后，展开的侧栏可能使路径列比最窄窗口更小。
  await scale(1.25)
  await w.locator('.pref-side [data-page="downloads"]').click()
  const paths = w.locator('.download-folders .folder-path')
  await paths.first().waitFor()
  assert.equal(await paths.count(), 2)
  for (const path of await paths.all()) {
    await path.focus()
    await frame()
    await checkTarget(path, label + ' download folders')
  }
  await close()
  await scale(zoom)

  // 没有同步歌词时不会挂载项目导入区，仍应能通过键盘操作独立时间轴。
  await open('foliaSegmentation')
  const timeline = w.locator('.folia-segmentation-body button:enabled').first()
  await timeline.focus()
  await frame()
  await checkTarget(timeline, label + ' empty segmentation editor')
  await close()

  // 只使用本地响应，分别验证服务不可用、重试和没有曲谱的三种状态。
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('sheets')
    let first = true
    ipcMain.handle('sheets', () => {
      if (first) {
        first = false
        throw new Error('offline')
      }
      return { rows: [], images: [] }
    })
  })
  await open('sheets')
  const retry = w.locator('.score-stage [role=alert] button')
  await retry.waitFor()
  await frame()
  const title = w.locator('.score-header h2')
  assert.ok(await title.evaluate(el => el.scrollWidth > el.clientWidth && el.tabIndex === 0 &&
    el.dataset.tip === el.textContent), label + ' keyboard access to long score title')
  const byline = w.locator('.score-header small')
  if (await byline.evaluate(el => el.scrollWidth > el.clientWidth + 1)) {
    await byline.focus()
    await scale(1)
    await checkTarget(byline, label + ' expanded score credits')
    assert.equal(await byline.getAttribute('data-tip'), null)
    await w.keyboard.press('Tab')
    assert.equal(await byline.getAttribute('tabindex'), null)
    await scale(zoom)
  }
  await checkTarget(retry, label + ' retry', false)
  await retry.click()
  await w.locator('.score-stage [role=status] strong').waitFor()
  assert.ok(await w.locator('.score-stage').evaluate(el => document.activeElement === el), label + ' retry focus')
  await close()
  console.log('Checked compact settings, segmentation and score retry', label)
}
