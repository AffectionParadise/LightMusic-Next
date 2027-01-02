import assert from 'node:assert/strict'
import { diagnosePvFailure } from './pv-lifetime.mjs'

const atFocus = locator => locator.evaluate(el => document.activeElement === el)
const center = locator => locator.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))

// 编辑器内的布局取决于实际内容区和缩放。系统边框、分数缩放都可能让请求值与结果相差几个像素。
export async function viewport({ app, win, frame, w, settle, wire }) {
  const id = await win.evaluate(b => b.id)
  return async (width, height, scale = 1) => {
    // Windows 原生尺寸和宿主的缩放策略分两步到达。先等窗口处理完尺寸变化，
    // 再施加测试倍率，不能把前一帧的客户区当作本轮的实测值。
    await win.evaluate((b, [x, y]) => b.setContentSize(x, y), [width, height])
    await w.waitForTimeout(160)
    const [actual, density] = await app.evaluate(({ screen, BrowserWindow }, [id, z]) => {
      const b = BrowserWindow.fromId(id)
      b.webContents.setZoomFactor(z)
      // 缩窗后占比最大的显示器可能改变，不复用启动时的系统倍率。
      return [b.getContentSize(), screen.getDisplayMatching(b.getBounds()).scaleFactor]
    }, [id, scale])
    const dpi = scale * density
    try {
      await w.waitForFunction(([x, y, dpi]) => Math.abs(innerWidth - x) < 2 && Math.abs(innerHeight - y) < 2 &&
        Math.abs(devicePixelRatio - dpi) < .02, [actual[0] / scale, actual[1] / scale, dpi])
    } catch (error) {
      return diagnosePvFailure(wire, error, '尺寸或缩放未就位',
        () => ({ width, height, scale, actual, dpi }),
        () => win.evaluate(b => [b.getContentSize(), b.webContents.getZoomFactor()]),
        () => w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
    }
    await frame.waitForFunction(dpi => Math.abs(devicePixelRatio - dpi) < .02 &&
      Math.abs(visualViewport.width - document.documentElement.clientWidth) < 1, dpi)
    await settle(frame.locator('#app'))
    assert.ok(Math.abs(await win.evaluate(b => b.webContents.getZoomFactor()) - scale) < .01)
    return actual
  }
}

// 逐张检查名称本身及邻近控件。只比较网格的滚动宽度会漏掉卡内挤压、文字截断和徽标遮挡。
async function inspectCards(cards, count) {
  const data = await cards.evaluateAll(items => {
    const failures = []
    let manual = 0, badges = 0, narrow = 0, clipped = 0
    const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
    for (const card of items) {
      const box = card.getBoundingClientRect()
      const name = card.querySelector(card.matches('.stile') ? ':scope > span:not(.badges)' : '.pv-card-label')
      if (!name?.textContent.trim()) {
        failures.push(['缺少名称', card.dataset.k || card.textContent.slice(0, 20)])
        continue
      }
      const label = name.textContent.trim()
      if (document.documentElement.lang === 'en' && /\p{Script=Han}/u.test(label))
        failures.push([label, '名称尚未翻译'])
      const rect = name.getBoundingClientRect()
      const fits = r => r.width > 0 && r.height > 0 && r.left >= box.left - 1 && r.right <= box.right + 1 &&
        r.top >= box.top - 1 && r.bottom <= box.bottom + 1
      if (rect.width < 24) narrow++
      if (!fits(rect) || name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + 1) {
        clipped++
        failures.push([label, '名称截断', name.clientWidth, name.scrollWidth, name.clientHeight, name.scrollHeight])
      }
      const seen = [rect]
      for (const node of card.querySelectorAll('.list-check, .set-badge')) {
        const r = node.getBoundingClientRect()
        if (node.classList.contains('set-badge')) badges++
        if (!fits(r) || seen.some(other => overlaps(r, other)))
          failures.push([label, '控件错位', node.className, r.x, r.y, r.width, r.height])
        seen.push(r)
      }
      if (card.classList.contains('set-off')) {
        manual++
        if (getComputedStyle(card).opacity !== '1' || card.matches(':disabled') || card.querySelector('input:disabled'))
          failures.push([label, '仅手动项不应禁用或整体淡化'])
      }
    }
    return { dimensions: [innerWidth, innerHeight], count: items.length, manual, badges, narrow, clipped,
      errors: failures.length, samples: failures.slice(0, 4) }
  })
  assert.equal(data.count, count)
  assert.ok(data.badges > 0)
  assert.equal(data.errors, 0, JSON.stringify(data))
  assert.equal(data.narrow, 0, JSON.stringify(data))
  return data
}

async function inspectShot({ frame, w, shot, settle, en, wire }) {
  if (en) assert.doesNotMatch(await frame.locator('#cutInfo').innerText(), /\p{Script=Han}/u)
  const trigger = frame.locator('#cutInfo button[data-g=layout]')
  wire.mark('shot-open')
  await trigger.click()
  const chooser = frame.locator('#cutPick')
  await settle(chooser)
  assert.ok(await atFocus(chooser.locator('.tcard.is-on')))
  const cards = chooser.locator('#cutPickGrid .tcard')
  console.log('镜头手法卡', await inspectCards(cards, 364))
  wire.mark('shot-capture')
  await shot('redesign-shot')
  wire.mark('shot-close')
  await frame.locator('#cutPickClose').click()
  wire.mark('shot-return')
  assert.ok(await chooser.isHidden())
  assert.equal(await cards.count(), 0)
  assert.ok(await atFocus(trigger))
  await w.keyboard.press('Tab')
  assert.ok(await frame.evaluate(() => document.activeElement.matches('#cutInfo button[data-g=enter]')))
}

async function inspectStyles({ frame, shot }) {
  const cards = frame.locator('#styleGrid .stile')
  const initial = await cards.evaluateAll(items => items.findIndex(card => card.ariaPressed === 'true'))
  assert.ok(initial >= 0)
  const data = await inspectCards(cards, 27)
  assert.ok(data.manual > 0 && data.manual < data.count)
  const manual = frame.locator('#styleGrid .stile.set-off').first()
  await center(manual)
  await shot('redesign-styles')
  await manual.click()
  assert.equal(await manual.getAttribute('aria-pressed'), 'true')
  await cards.nth(initial).click()
  assert.equal(await cards.nth(initial).getAttribute('aria-pressed'), 'true')
  console.log('风格卡片与手动选择', data)
}

async function inspectGroupState(frame, groups) {
  // 用一开一关的分组核对恢复逻辑，避免全部展开或全部收起也能通过。
  const opened = () => groups.evaluateAll(items => items.filter(item => item.open)
    .map(item => item.querySelector('summary .lk').dataset.lk))
  const layout = groups.filter({ has: frame.locator('[data-lk=layout]') })
  const text = groups.filter({ has: frame.locator('[data-lk=treat]') })
  if (await layout.evaluate(el => el.open)) await layout.locator('summary .tg-name').click()
  if (!await text.evaluate(el => el.open)) await text.locator('summary .tg-name').click()
  const before = await opened()
  const filter = frame.locator('#techFilter')
  await filter.fill('center')
  assert.ok((await opened()).includes('layout'))
  const invert = layout.locator('[data-a=flip]')
  await invert.press('Space')
  await invert.press('Space')
  await filter.press('Escape')
  assert.equal(await filter.inputValue(), '')
  assert.ok(await atFocus(filter))
  const cleared = await opened()
  const manual = frame.locator('.pv-random-count button')
  await manual.click()
  assert.ok((await opened()).some(name => !before.includes(name)))
  await manual.click()
  const restored = await opened()
  console.log('手法分组展开状态', { before, cleared, restored })
  assert.deepEqual(cleared, before)
  assert.deepEqual(restored, before)
}

async function inspectLibrary({ frame, w, shot, settle }, size) {
  await frame.locator('[data-tab=tech]').click()
  const groups = frame.locator('#techLists .tgroup')
  assert.equal(await groups.count(), 10)
  await inspectGroupState(frame, groups)
  for (const group of await groups.all()) {
    if (await group.evaluate(el => el.open)) continue
    const title = group.locator('summary .tg-name')
    await title.click()
    assert.ok(await group.evaluate(el => el.open))
  }
  const cards = frame.locator('#techLists .tcard')
  await frame.waitForFunction(() => document.querySelectorAll('#techLists .list-check input').length === 1715)
  for (const [width, height] of [[734, 564], [1074, 760], [1078, 760], [1366, 768], [1920, 1080], [2560, 1440], [1192, 770]]) {
    const actual = await size(width, height)
    const data = await inspectCards(cards, 1715)
    assert.ok(data.manual > 0 && data.manual < data.count)
    const tab = frame.locator('[data-tab=tech]')
    assert.ok(await tab.evaluate(button => {
      const range = document.createRange()
      range.selectNodeContents(button)
      return range.getClientRects().length === 1 && button.scrollWidth <= button.clientWidth + 1
    }), '手法标签换行或越界 ' + width)
    console.log('手法库尺寸', JSON.stringify({ requested: [width, height], actual, ...data }))
  }
  const sample = frame.locator('#techLists .tcard:has(canvas[data-k=kasumi])').first()
  const name = await sample.locator('.pv-card-label').innerText()
  await center(sample)
  await sample.locator('canvas').hover()
  await frame.locator('.control-hint:popover-open').filter({ hasText: name }).waitFor()
  await shot('redesign-library')
  const input = sample.locator('.list-check input')
  const checked = await input.isChecked()
  await sample.locator('canvas').click()
  assert.equal(await input.isChecked(), !checked)
  await input.press('Space')
  assert.equal(await input.isChecked(), checked)
  const col = frame.locator('.col-right')
  const group = groups.nth(5)
  const invert = group.locator('[data-a=flip]')
  await center(invert)
  await invert.focus()
  await settle(col)
  const top = () => col.evaluate(el => el.scrollTop)
  const before = await top()
  const selected = () => group.locator('input').evaluateAll(fields => fields.map(field => field.checked))
  const snapshot = await selected()
  await w.keyboard.press('Space')
  await settle(col)
  assert.ok(await atFocus(invert))
  assert.notDeepEqual(await selected(), snapshot)
  assert.ok(Math.abs(before - await top()) < 2, '反选后手法分组位置改变')
  await w.keyboard.press('Tab')
  assert.ok(await group.evaluate(el => el.contains(document.activeElement)))
  await invert.press('Space')
  await settle(col)
  assert.deepEqual(await selected(), snapshot)
  const lock = group.locator('summary .lk')
  await center(lock)
  await lock.focus()
  await settle(col)
  const lockTop = await top()
  const locked = () => lock.evaluate(el => !!window.J.ui.project.locks.tech[el.dataset.lk])
  const initial = await locked()
  const tip = await lock.getAttribute('data-tip')
  await w.keyboard.press('Space')
  assert.ok(await atFocus(lock), '切换分组锁后焦点丢失')
  assert.equal(await locked(), !initial)
  assert.equal(await lock.getAttribute('aria-pressed'), String(!initial))
  assert.notEqual(await lock.getAttribute('data-tip'), tip)
  assert.ok(Math.abs(await top() - lockTop) < 2, '锁定后手法分组位置改变')
  await w.keyboard.press('Tab')
  assert.ok(await atFocus(group.locator('[data-a=on]')))
  await w.keyboard.press('Shift+Tab')
  assert.ok(await atFocus(lock))
  await w.keyboard.press('Enter')
  assert.ok(await atFocus(lock))
  assert.equal(await locked(), initial)
  assert.equal(await lock.getAttribute('data-tip'), tip)
  assert.deepEqual(await selected(), snapshot)
  console.log('通过手法名称提示、指针和键盘勾选、深滚动反选、锁定及连续导航')
}

async function inspectLines({ frame, shot, settle, wire, en }) {
  const editor = frame.locator('#lyrics')
  const content = Array.from({ length: 48 }, (_, i) => '第' + (i + 1) + '行 这是用于测量长句显示、编辑和定位的测试文本 ' +
    (i === 2 ? 'A'.repeat(100) : 'X'.repeat(5)))
  await editor.fill(content.join('\n'))
  await editor.press('Tab')
  const list = frame.locator('#lineList')
  const rows = list.locator('.ln')
  const row = rows.nth(23)
  await row.waitFor()
  await settle(list)
  const collapsedTime = rows.nth(1).locator('.time')
  await collapsedTime.fill('5.31')
  await collapsedTime.press('Tab')
  const nextToggle = rows.nth(2).locator('.pv-row-toggle')
  assert.ok(await atFocus(nextToggle))
  await nextToggle.press('Shift+Tab')
  assert.ok(await atFocus(collapsedTime))
  assert.equal(Number(await collapsedTime.inputValue()), 5.31)
  const all = frame.locator('#pvExpandAll')
  const open = list.locator('.meta:not([inert])')
  assert.equal(await all.getAttribute('aria-pressed'), 'false')
  assert.equal(await open.count(), 1)
  const tools = row.locator('.pv-row-toggle')
  await center(tools)
  const y = () => row.evaluate(el => el.getBoundingClientRect().top)
  const before = await y()
  await tools.click()
  await settle(list)
  assert.ok(Math.abs(await y() - before) < 2, '上一行收起后，当前行应停留在原处')
  assert.equal(await open.count(), 1)
  assert.equal(await tools.getAttribute('aria-expanded'), 'true')
  const lines = await rows.evaluateAll(items => items.map(el => [
    el.clientWidth, el.scrollWidth, el.querySelector('.meta').clientHeight,
    el.querySelector('.pv-line-summary .time').offsetWidth, el.querySelectorAll('.cut-pair').length
  ]))
  assert.equal(lines.length, 48)
  assert.ok(lines.every(([width, scroll, , time]) => scroll <= width + 1 && time > 0))
  assert.equal(lines.filter(([, , height]) => height > 0).length, 1)
  console.log('逐行工具', lines.length, '行', lines.reduce((total, line) => total + line[4], 0), '镜头')
  await shot('redesign-lines')
  await row.locator('.edit').click()
  const input = row.locator('.txt-edit')
  assert.equal(await input.inputValue(), content[23])
  assert.ok(await input.evaluate(el => el.clientWidth >= el.closest('.ln').clientWidth - 22))
  await shot('redesign-inline')
  await input.fill('取消后原文不变')
  await input.press('Escape')
  assert.equal(await editor.inputValue(), content.join('\n'))
  await row.locator('.txt').dblclick()
  await input.fill('保留修订')
  await input.press('Enter')
  content[23] = '保留修订'
  assert.equal(await editor.inputValue(), content.join('\n'))
  // 开关属于工程。重开后第 24 行可能已有锁，先验证实际状态和摘要，再从未锁定开始。
  wire.mark('line-lock')
  const lock = row.locator('.lock')
  const range = row.locator('.rng')
  const badge = row.locator('.pv-line-state').filter({ hasText: en ? 'Locked' : '已锁定' })
  const initial = await lock.getAttribute('aria-pressed')
  assert.match(initial, /^(true|false)$/)
  assert.equal(await badge.isVisible(), initial === 'true')
  console.log('逐行锁定初值', initial)
  if (initial === 'true') {
    await lock.click()
    await badge.waitFor({ state: 'detached' })
    assert.equal(await lock.getAttribute('aria-pressed'), 'false')
  }
  await lock.click()
  await badge.waitFor()
  assert.equal(await lock.getAttribute('aria-pressed'), 'true')
  assert.equal(await range.getAttribute('aria-pressed'), 'false')
  await range.click()
  assert.equal(await range.getAttribute('aria-pressed'), 'true')
  assert.equal(await row.locator('.pv-line-state').count(), 2)
  await range.click()
  assert.equal(await range.getAttribute('aria-pressed'), 'false')
  assert.equal(await row.locator('.pv-line-state').count(), 1)
  await all.click()
  await settle(list)
  assert.equal(await all.getAttribute('aria-pressed'), 'true')
  assert.equal(await open.count(), 48)
  assert.equal(await list.locator('.tools:visible').count(), 48)
  await rows.nth(24).locator('.txt').click()
  await all.click()
  await settle(list)
  assert.equal(await open.count(), 1)
  assert.equal(await rows.nth(24).locator('.pv-row-toggle').getAttribute('aria-expanded'), 'true')
  assert.ok(await badge.isVisible())
}

async function inspectPreferences({ frame, w, en, shot, settle, wire }) {
  await frame.locator('#modeEasy').click()
  const action = frame.locator('#btnOmakaseBig')
  const shuffle = frame.locator('#btnShuffle')
  assert.equal(await action.innerText(), en ? 'New variation' : '生成新方案')
  assert.equal(await shuffle.innerText(), en ? 'Shuffle layout' : '只换编排')
  assert.match(await w.locator('.pv-top button.primary').innerText(), /MP4/)
  if (en) assert.doesNotMatch(await frame.locator('.easy-sec .now').innerText(), /\p{Script=Han}/u)
  const trigger = frame.locator('#pvPreferences')
  const panel = frame.locator('#pvPreferenceFields')
  const collapsed = async () => {
    await settle(frame.locator('.pv-preferences'))
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
    assert.ok(await panel.evaluate(el => el.inert && el.clientHeight === 0))
  }
  await collapsed()
  await trigger.click()
  await settle(frame.locator('.pv-preferences'))
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
  assert.equal(await panel.evaluate(el => el.inert), false)
  await center(trigger)
  await shot('redesign-preferences')
  for (const id of ['eGlobalFx', 'eExtra', 'pvLockEasy']) {
    wire.mark('click-' + id)
    const field = panel.locator('#' + id)
    const checked = await field.isChecked()
    await field.click()
    assert.equal(await field.isChecked(), !checked)
    if (id === 'pvLockEasy') assert.equal(await frame.locator('#pvLock').isChecked(), !checked)
    wire.mark('space-' + id)
    await field.press('Space')
    assert.equal(await field.isChecked(), checked)
    if (en && id === 'eExtra') assert.match(await frame.locator('#toast').textContent(), /^Extra effects · (On|Off)$/)
  }
  await trigger.press('Space')
  await collapsed()
  console.log('通过简易模式的方案入口、偏好收起与跨模式设置同步')
}

async function inspectCompact({ frame, w, shot, settle }, size) {
  await size(734, 564)
  await frame.locator('#modeMobile').click()
  await shot('redesign-compact')
  const title = frame.locator('.sec:has(#lineList) .sec-h')
  const heading = title.locator('h2')
  const expanded = () => heading.getAttribute('aria-expanded')
  const initial = await expanded()
  assert.ok(await heading.evaluate(el => el.clientHeight >= 34 && el.offsetWidth >= el.parentElement.clientWidth * .95))
  await title.click()
  assert.equal(await expanded(), initial === 'true' ? 'false' : 'true')
  await title.click()
  assert.equal(await expanded(), initial)
  const generate = frame.locator('#btnOmakaseTop')
  const menu = frame.locator('#btnMenu')
  const bar = frame.locator('.bar')
  assert.ok(await generate.isVisible())
  assert.equal(await generate.getAttribute('aria-label') || await generate.innerText(), await generate.innerText())
  await generate.focus()
  await size(690, 490, 2)
  assert.ok(await atFocus(menu))
  assert.ok(await generate.isHidden())
  assert.ok(await bar.evaluate(el => el.clientHeight <= 60 && el.scrollWidth <= el.clientWidth + 1))
  assert.ok(await w.locator('.pv-result span').evaluate(el => el.clientWidth > 0 &&
    el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1))
  await menu.click()
  await settle(bar)
  assert.ok(await frame.locator('.pv-project-panel #btnOmakaseTop').isVisible())
  await center(generate)
  await shot('zoom-redesign-menu')
  const history = frame.locator('#histPos')
  const previous = await history.textContent()
  await generate.click()
  if (await frame.evaluate(() => document.documentElement.lang === 'en'))
    assert.doesNotMatch(await frame.locator('#toast').textContent(), /\p{Script=Han}/u)
  await settle(bar)
  assert.notEqual(await history.textContent(), previous)
  assert.equal(await menu.getAttribute('aria-expanded'), 'false')
  assert.ok(await atFocus(menu))
  await menu.click()
  await frame.locator('[data-jump=lyrics]').click()
  await settle(bar)
  const input = frame.locator('#lyrics')
  assert.ok(await atFocus(input))
  for (const key of ['Control+Home', 'Control+End']) {
    await w.keyboard.press(key)
    assert.ok(await input.evaluate((el, end) => {
      const r = el.getBoundingClientRect()
      return el.selectionStart === (end ? el.value.length : 0) &&
        r.top >= document.querySelector('.bar').getBoundingClientRect().bottom - 1 && r.bottom <= innerHeight + 1
    }, key.endsWith('End')))
  }
  await shot('zoom-redesign-lyrics')
  const count = title.locator('#linesInfo')
  await center(count)
  await count.click()
  assert.equal(await expanded(), initial === 'true' ? 'false' : 'true')
  await count.click()
  assert.equal(await expanded(), initial)
  await size(734, 564)
  assert.ok(await frame.locator('.bar > #btnOmakaseTop').isVisible())
  assert.equal(await generate.count(), 1)
  console.log('通过整栏展开热区、紧凑操作迁移与 200% 编辑首尾')
}

export async function checkRedesign(context) {
  const size = await viewport(context)
  const { frame } = context
  await size(1192, 770)
  await frame.locator('#modePro').click()
  await inspectShot(context)
  await inspectStyles(context)
  context.wire.mark('lines')
  await inspectLines(context)
  context.wire.mark('preferences')
  await inspectPreferences(context)
  context.wire.mark('compact')
  await inspectCompact(context, size)
  await frame.locator('#btnPrev').click()
  if (await frame.evaluate(() => window.J.ui.playing)) await frame.locator('#btnPlay').click()
  await frame.waitForFunction(() => !window.J.ui.playing)
  await size(1192, 770)
  await frame.locator('#modePro').click()
  // 长句编辑已单独核验。用短文本测手法库，避免切换缩略图时重新编排数百个无关镜头。
  await frame.locator('#lyrics').fill('起点\n晨光\n远山')
  await frame.waitForFunction(() => window.J.ui.plan.lines.length === 3)
  if (context.en) {
    assert.match(await frame.locator('#bpm').getAttribute('placeholder'), /^Auto /)
    assert.doesNotMatch(await frame.locator('#cutInfo').innerText(), /\p{Script=Han}/u)
  }
  context.wire.mark('library')
  await inspectLibrary(context, size)
}
