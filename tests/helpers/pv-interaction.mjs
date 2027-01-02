import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 测量真实按钮的中心命中，面板即使完全被预览遮住也可能有正常的布局尺寸。
async function hit(target) {
  return target.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    const top = document.elementFromPoint(x + width / 2, y + height / 2)
    return el.contains(top) ? '' : el.id + ' 被遮挡 ' + (top?.id || top?.className || '视口外')
  })
}

export async function checkEditing({ frame, w, app, en, shot, pick, waitFile, status }) {
  const win = await app.browserWindow(w)
  const el = id => frame.locator('#' + id)
  const focus = locator => locator.evaluate(node => document.activeElement === node)
  const size = async (width, height, zoom = 1) => {
    await win.evaluate((b, [x, y, z]) => {
      b.setContentSize(x, y)
      b.webContents.setZoomFactor(z)
    }, [width, height, zoom])
    await frame.waitForFunction(([width, height, zoom]) =>
      Math.abs(innerWidth * zoom - width) < 65 && Math.abs(innerHeight * zoom - height) < 145,
    [width, height, zoom])
    await frame.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  }
  const expand = async id => {
    const heading = frame.locator('.sec.fold:has(#' + id + ') h2')
    if (await heading.count()) await heading.click()
  }
  if (process.argv.includes('--navigation'))
    return checkNavigation({ frame, w, el, en, shot, focus, size, expand })
  await size(734, 700)
  await el('modeMobile').click()
  await expand('btnTap')
  await el('btnTap').click()
  await frame.waitForFunction(() => window.J.ui.tap && !window.J.ui.tap.counting)
  for (const [width, height, zoom] of [[734, 700], [734, 564], [734, 588], [734, 594],
    [900, 760], [1074, 760], [1078, 760], [1192, 770], [1366, 768], [1920, 1080], [1192, 770, 1.25]]) {
    await size(width, height, zoom)
    for (const id of ['tapRate', 'tapBtn', 'tapStop', 'tapBack'])
      assert.equal(await hit(el(id)), '', id + ' ' + width + '×' + height)
    await el('tapBtn').click()
    assert.equal(await frame.evaluate(() => window.J.ui.tap.i), 1)
    await el('tapBack').click()
    assert.equal(await frame.evaluate(() => window.J.ui.tap.i), 0)
  }
  await el('tapStop').click()
  assert.ok(await focus(el('btnTap')))
  console.log('通过同步工具命中、撤销和结束回焦')
  await size(1192, 770)
  await el('modePro').click()
  const file = await pick('saved.jizura.json')
  await el('btnSave').click()
  const saved = await waitFile(file)
  const title = el('songTitle')
  await title.fill('PV 0 · 2')
  await title.press('Tab')
  await status.filter({ hasText: en ? 'file has changes' : '工程文件有新改动' }).waitFor()
  assert.ok(readFileSync(file).equals(saved))
  await title.fill('PV 0')
  await title.press('Tab')
  await status.filter({ hasText: 'saved.jizura.json' }).waitFor()
  await pick(null)
  await el('btnSave').click()
  await status.filter({ hasText: en ? 'cancelled' : '取消' }).waitFor()
  assert.ok(readFileSync(file).equals(saved))
  const quick = await pick('quick.jizura.json')
  await title.fill('PV 0 · 3')
  await title.press('Control+s')
  await status.filter({ hasText: 'quick.jizura.json' }).waitFor()
  assert.equal(JSON.parse(await waitFile(quick)).title, 'PV 0 · 3')
  await title.fill('PV 0')
  await title.press('Tab')
  await status.filter({ hasText: en ? 'file has changes' : '工程文件有新改动' }).waitFor()
  assert.equal(JSON.parse(readFileSync(quick)).title, 'PV 0 · 3')
  console.log('通过工程另存、修改、恢复与取消的状态和文件核对')

  const input = el('lyrics')
  await input.fill(Array.from({ length: 48 }, (_, i) => '第 ' + (i + 1) + ' 行 测试文字与镜头位置').join('\n'))
  await frame.waitForFunction(() => window.J.ui.plan.lines.length === 48)
  await el('pvExpandAll').click()
  const row = frame.locator('#lineList .ln').nth(23)
  for (const action of ['lock', 'rng', 'dice', 'ncut', 'lay', 'cut-lay']) {
    const control = row.locator('.' + action).first()
    await control.focus()
    await control.scrollIntoViewIfNeeded()
    if (['ncut', 'lay', 'cut-lay'].includes(action)) {
      await control.press('ArrowDown')
      await control.press('Enter')
    } else await control.press('Space')
    assert.ok(await focus(control), action)
    assert.equal(await hit(control), '', action)
  }
  await row.locator('.time').fill('8.5')
  await w.keyboard.press('Tab')
  assert.ok(await focus(row.locator('.ncut')))
  await row.locator('.time').fill('8.6')
  await w.keyboard.press('Shift+Tab')
  assert.ok(await focus(frame.locator('#lineList .ln').nth(22).locator('.lock')))
  console.log('通过 48 行中段重绘、正向和反向制表键检查')
  await el('modeMobile').click()
  await expand('lineList')
  const heading = frame.locator('.sec:has(#lineList) h2')
  await heading.focus()
  await w.keyboard.press('Tab')
  await w.keyboard.press('Tab')
  const second = frame.locator('#lineList .ln').nth(1)
  const trigger = second.locator('.pv-row-toggle')
  assert.ok(await focus(trigger))
  await trigger.press('Enter')
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
  await second.locator('.edit').press('Enter')
  await second.locator('.txt-edit').fill('云起')
  await w.keyboard.press('Enter')
  await second.locator('.lock').press('Space')
  assert.equal(await second.locator('.lock').getAttribute('aria-pressed'), 'true')
  await trigger.press('Space')
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
  assert.ok(await second.locator('.tools').isHidden())
  await w.keyboard.press('Tab')
  assert.ok(await focus(frame.locator('#lineList .ln').nth(2).locator('.pv-row-toggle')))
  console.log('通过紧凑模式逐行键盘展开、改词、锁定、收起与换行')
  await shot('editing-compact')
}

async function checkShotMotion(frame, grid, original) {
  await using progress = await grid.evaluateHandle((node, canvases) => {
    // 就绪只写一次。只数原画布实际完成的绘制，不能把重复写属性当作动画仍在运行。
    const renderer = window.J.Renderer.prototype
    const originalFrame = renderer.frame
    const seen = new WeakSet()
    let redundant = 0
    const observer = new MutationObserver(records => {
      redundant += records.filter(r => canvases.has(r.target) && r.oldValue === '1').length
    })
    observer.observe(node, { subtree: true, attributes: true, attributeFilter: ['data-ready'], attributeOldValue: true })
    function paint(ctx) {
      const result = Reflect.apply(originalFrame, this, arguments)
      if (canvases.has(ctx.canvas) && ctx.canvas.isConnected) {
        if (seen.has(ctx.canvas)) state.painted = true
        seen.add(ctx.canvas)
      }
      return result
    }
    const state = {
      painted: false,
      stop() {
        if (renderer.frame === paint) renderer.frame = originalFrame
        observer.disconnect()
        return redundant
      }
    }
    renderer.frame = paint
    return state
  }, original)
  let redundant
  try {
    await frame.waitForFunction(state => state.painted, progress)
  } finally {
    // 若页面先退出，保留等待绘制的原始错误。正常路径仍要求拿到实际计数。
    redundant = await progress.evaluate(state => state.stop()).catch(() => undefined)
  }
  assert.equal(redundant, 0, '已经就绪的缩略图不应逐帧重写就绪标记')
}

export async function exportWithShotOpen(frame, encode) {
  // 保持原镜头卡片在场，避免换页或滚动触发的重新观察掩盖导出结束后停绘。
  const trigger = frame.locator('#cutInfo button[data-g=layout]')
  await trigger.click()
  const grid = frame.locator('#cutPickGrid')
  await grid.locator('canvas[data-ready="1"]').first().waitFor({ state: 'attached' })
  await using original = await grid.evaluateHandle(node => new Set(node.querySelectorAll('canvas')))
  const result = await encode()
  await frame.waitForFunction(() => !window.J.ui.exporting && !window.J.busy())
  await checkShotMotion(frame, grid, original)
  await frame.locator('#cutPickClose').click()
  assert.equal(await grid.locator('canvas').count(), 0)
  assert.ok(await trigger.evaluate(node => document.activeElement === node))
  console.log('视频导出后镜头缩略图在原卡片上恢复绘制，关闭后焦点归还')
  return result
}

async function checkShotFilter(frame, grid, filter) {
  // 手法库和镜头选择器共享绘制观察器。等右侧旧列表确实卸载后，再检查原画布能否连续完成两次绘制。
  await using original = await grid.evaluateHandle(node => new Set(node.querySelectorAll('canvas')))
  for (const query of ['center', '']) {
    await using oldGroup = await frame.locator('#techLists details').first().elementHandle()
    await filter.fill(query)
    await frame.waitForFunction(node => !node.isConnected, oldGroup)
    await checkShotMotion(frame, grid, original)
    assert.ok(await filter.evaluate(node => document.activeElement === node))
    assert.ok(await original.evaluate(nodes => nodes.size === 364 && [...nodes].every(n => n.isConnected)))
  }
}

async function checkShotCards({ frame, w, el }) {
  const chip = group => frame.locator('#cutInfo button[data-g=' + group + ']')
  const grid = el('cutPickGrid')
  // 只数本次打开至选中期间真正挂载的按钮。最终数量正常也可能在同一事件内先建再删。
  await using changes = await grid.evaluateHandle(node => {
    let added = 0
    const observer = new MutationObserver(records => {
      for (const record of records) added += record.addedNodes.length
    })
    observer.observe(node, { childList: true })
    return () => { observer.disconnect(); return [added, node.childElementCount] }
  })
  await chip('layout').click()
  assert.ok(await frame.evaluate(() => document.activeElement.matches('#cutPick .tcard')))
  await using first = await grid.locator('canvas').first().elementHandle()
  await w.keyboard.press('Enter')
  assert.ok(await frame.evaluate(() => document.activeElement.matches('#cutPick .tcard.is-on')))
  assert.deepEqual(await changes.evaluate(read => read()), [364, 364])
  assert.ok(await first.evaluate(node => node.isConnected))
  await checkShotFilter(frame, grid, el('techFilter'))
  await el('cutPickClose').click()
  assert.ok(await chip('layout').evaluate(node => document.activeElement === node))
  assert.equal(await grid.locator('canvas').count(), 0)
  assert.ok(await first.evaluate(node => !node.isConnected))

  await chip('decor').click()
  const none = grid.locator('.tcard:not(:has(canvas))')
  await none.click()
  assert.ok(await none.evaluate(node => node.classList.contains('is-on')))
  await el('cutPickAuto').click()
  assert.ok(await none.evaluate(node => !node.classList.contains('is-on')))
  await chip('trans').click()
  assert.equal(await grid.locator('canvas[data-g=decor]').count(), 0)
  assert.ok(await grid.locator('canvas[data-g=trans]').count() > 0)
  await w.keyboard.press('Escape')
  assert.ok(await el('cutPick').isHidden())
  assert.ok(await chip('trans').evaluate(node => document.activeElement === node))
  assert.equal(await grid.locator('canvas').count(), 0)
  console.log('镜头手法仅创建一组卡片，选中、筛选后持续绘制、自动、换组、关闭释放与焦点归还通过')
}

async function checkNavigation({ frame, w, el, en, shot, focus, size, expand }) {
  await size(1192, 770)
  await el('modePro').click()
  await frame.locator('[data-tab=tech]').click()
  await checkShotCards({ frame, w, el })
  const groups = frame.locator('#techLists details')
  assert.equal(await groups.count(), 10)
  const shifts = []
  for (const detail of await groups.all()) {
    if (await detail.evaluate(node => node.open)) continue
    // 卡片随原生 toggle 创建，复选框稍后由 React 挂载。两次排版之间不能移动下一组的点击目标。
    const sample = await detail.evaluateHandle(node => {
      const grid = node.querySelector('.tech-grid')
      const result = { group: node.querySelector('.lk').dataset.lk }
      const observer = new MutationObserver(() => {
        if (!grid.childElementCount) return
        result.before = grid.getBoundingClientRect().height
        observer.disconnect()
      })
      observer.observe(grid, { childList: true })
      return result
    })
    await detail.locator('summary .tg-name').click()
    assert.ok(await detail.evaluate(node => node.open), await detail.locator('.tg-name').textContent())
    await detail.locator('.tcard:last-child .list-check input').waitFor({ state: 'attached' })
    const { group, before } = await sample.jsonValue()
    await sample.dispose()
    const after = await detail.locator('.tech-grid').evaluate(grid => grid.getBoundingClientRect().height)
    assert.ok(before > 0 && after > 0, group)
    if (Math.abs(before - after) > 1) shifts.push({ group, before, after })
  }
  const total = Number((await el('techTotal').textContent()).split('/')[1])
  await frame.waitForFunction(n => document.querySelectorAll('#techLists input').length === n, total)
  assert.ok(total >= 1700)
  assert.deepEqual(shifts, [], '挂载手法复选框时分组高度变化 ' + JSON.stringify(shifts))
  const labels = await frame.locator('#techLists .pv-card-label').evaluateAll(nodes =>
    nodes.filter(node => node.scrollWidth > node.clientWidth + 1 ||
      !node.closest('.tcard').dataset.tip?.startsWith(node.textContent)).map(node => node.textContent))
  assert.deepEqual(labels, [])
  const invert = groups.nth(5).locator('[data-a=flip]')
  await invert.focus()
  await invert.scrollIntoViewIfNeeded()
  await invert.press('Space')
  assert.ok(await focus(invert))
  assert.equal(await hit(invert), '')
  await invert.press('Space')
  const manual = frame.locator('.pv-random-count button')
  const cut = frame.locator('#techLists .tcard:has(canvas[data-g=enter][data-k=cut]) input')
  assert.ok(await cut.isChecked())
  await cut.press('Space')
  assert.ok(!await cut.isChecked())
  await manual.click()
  const off = frame.locator('#techLists .tcard.set-off')
  const count = await off.count()
  assert.ok(count > 0 && count < total)
  assert.equal(await frame.locator('#techLists .tcard').count(), count)
  assert.match(await frame.locator('.pv-random-count span').innerText(), / 0$/)
  assert.equal(await cut.count(), 0)
  const reverse = frame.locator('#techLists details:has([data-lk=enter]) [data-a=flip]')
  await reverse.click()
  const hiddenOff = await frame.evaluate(() => window.J.ui.project.enabled.enter.cut === false)
  assert.ok(hiddenOff)
  await reverse.click()
  const first = off.first()
  const name = await first.locator('.pv-card-label').textContent()
  if (en) assert.doesNotMatch(name, /\p{Script=Han}/u)
  await el('techFilter').fill(name)
  assert.equal(await first.locator('.pv-card-label').textContent(), name)
  const check = first.locator('input')
  const checked = await check.isChecked()
  await check.press('Space')
  assert.equal(await check.isChecked(), !checked)
  await shot('techniques-filter')
  await el('techFilter').fill('')
  await manual.click()
  console.log('通过镜头与批量操作焦点、名称宽度和筛选', total, count)

  await el('btnTour').click()
  await el('tour').waitFor()
  await w.keyboard.press('Escape')
  await frame.waitForFunction(() => window.J.ui.mode === 'pro' && document.activeElement.id === 'btnTour')
  assert.ok(await frame.locator('[data-pane=tech]').isVisible())
  await el('modeMobile').click()
  await expand('lineList')
  await size(690, 490, 2)
  await el('btnMenu').click()
  await el('btnTour').click()
  for (let i = 0; i < 6; i++) {
    await frame.waitForFunction(i => document.querySelector('.tour-step').textContent.startsWith((i + 1) + ' / '), i)
    await frame.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const tour = document.getElementById('tour')
      await Promise.allSettled(tour.getAnimations({ subtree: true }).map(a => a.finished))
    })
    console.log('导览布局', i + 1, await frame.evaluate(() => ['.tour-spot', '.tour-bub'].map(selector => {
      const { top, bottom } = document.querySelector(selector).getBoundingClientRect()
      return [top, bottom]
    })))
    await frame.waitForFunction(() => {
      const box = document.querySelector('.tour-bub').getBoundingClientRect()
      const spot = document.querySelector('.tour-spot').getBoundingClientRect()
      return spot.height > 0 && (spot.bottom <= box.top + 1 || box.bottom <= spot.top + 1)
    })
    // 页面缩放到 200% 时，沿用整窗捕获，避免仅截到左上角的说明文字。
    if (i > 0 && i < 4) {
      const target = [null, '#audioFile', '#btnOmakaseBig', '#btnPlay'][i]
      assert.ok(await frame.locator(target).evaluate(el => {
        const r = (el.id === 'audioFile' ? el.closest('label') : el).getBoundingClientRect()
        const spot = document.querySelector('.tour-spot').getBoundingClientRect()
        return r.height > 0 && r.top >= spot.top - 1 && r.bottom <= spot.bottom + 1
      }), '导览目标没有完整露出 ' + target)
    }
    await shot(i ? 'zoom-tour-step-' + (i + 1) : 'zoom-tour-compact')
    if (i !== 5) await frame.locator('.tour-next').click()
  }
  await w.keyboard.press('Escape')
  await frame.waitForFunction(() => window.J.ui.mode === 'mobile' && document.activeElement.id === 'btnTour')
  assert.equal(await frame.locator('.sec:has(#lineList) h2').getAttribute('aria-expanded'), 'true')
  await frame.locator('[data-jump=lyrics]').click()
  assert.ok(await focus(el('lyrics')))
  assert.equal(await hit(el('lyrics')), '')
  await el('lyrics').fill('')
  await frame.waitForFunction(() => !window.J.ui.plan.lines.length)
  await expand('btnTap')
  await el('btnTap').click()
  assert.ok(await focus(el('lyrics')))
  assert.match(await el('toast').innerText(), en ? /Enter lyrics/ : /先输入歌词/)
  console.log('通过导览六步目标、模式和焦点恢复、空歌词同步提示')
}
