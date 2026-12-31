import assert from 'node:assert/strict'
import { checkControls } from './browser-ui.mjs'

async function inspectFields(frame, mode) {
  await checkControls(frame, '文字 PV ' + mode)
  const result = await frame.evaluate(() => {
    const checks = { selects: 0, switches: 0, sliders: 0, buttons: 0, errors: [] }
    for (const el of document.querySelectorAll('select, input[type=checkbox], input[type=range], button, .file')) {
      if (!el.offsetWidth || el.closest('[inert]') || getComputedStyle(el).visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      const css = getComputedStyle(el)
      const name = el.id || el.className || el.textContent.slice(0, 12)
      if (r.left < -1 || r.right > innerWidth + 1) checks.errors.push([name, '水平溢出', r.left, r.right])
      if (el.hasAttribute('title')) checks.errors.push([name, '原生提示'])
      if (el.matches(':disabled') && css.cursor === 'pointer') checks.errors.push([name, '禁用光标'])
      if (el.matches('select')) {
        checks.selects++
        const icon = getComputedStyle(el, '::picker-icon')
        if (!icon.maskImage.includes('data:image/svg+xml') || parseFloat(icon.insetInlineEnd) !== 10 ||
          parseFloat(css.paddingInlineEnd) < 32)
          checks.errors.push([name, '下拉箭头', css.appearance, icon.position, icon.insetInlineEnd, icon.width, css.paddingInlineEnd])
      } else if (el.matches('input[type=checkbox]:not([data-multi])')) {
        checks.switches++
        const dot = getComputedStyle(el, '::after')
        if (Math.abs(r.width - 44) > 1 || Math.abs(r.height - 26) > 1 || dot.width !== '20px')
          checks.errors.push([name, '开关尺寸', r.width, r.height, dot.width])
      } else if (el.type === 'range') {
        checks.sliders++
        if (r.height < 23 || !css.getPropertyValue('--knob') || !css.getPropertyValue('--value'))
          checks.errors.push([name, '滑块', r.height])
      } else if (el.matches('button,.file')) checks.buttons++
    }
    for (const field of document.querySelectorAll('.proj input')) {
      if (field.offsetWidth && parseFloat(getComputedStyle(field).paddingLeft) < 30)
        checks.errors.push([field.id, '文字压住图标'])
    }
    return checks
  })
  assert.deepEqual(result.errors, [], mode)
  console.log('控件逐项检查', mode, JSON.stringify(result))
}

async function checkPicker(frame, w, select, shot) {
  const value = await select.inputValue()
  const time = await frame.evaluate(() => window.J.ui.t)
  await select.click()
  await select.evaluate(el => { if (!el.matches(':open')) throw Error('选择器未展开') })
  const option = select.locator('option')
  const marker = select.locator('.picker-highlight')
  for (const index of [1, 2, 1]) {
    const row = option.nth(index)
    await row.hover()
    await marker.waitFor({ state: 'attached' })
    await marker.evaluate(async el => {
      await new Promise(resolve => requestAnimationFrame(resolve))
      await Promise.allSettled(el.getAnimations().map(a => a.finished))
    })
    const a = await marker.boundingBox(), b = await row.boundingBox()
    assert.ok(a && b && Math.abs(a.y - b.y) < 1.1 && Math.abs(a.height - b.height) < 1.1, JSON.stringify([a, b]))
  }
  await shot()
  await w.keyboard.press('ArrowDown')
  assert.equal(await marker.count(), 0)
  await w.keyboard.press('Escape')
  await select.evaluate(el => {
    if (el.matches(':open') || el !== document.activeElement || !document.hasFocus()) throw Error('取消选择后未回焦')
  })
  assert.equal(await select.inputValue(), value)
  assert.equal(await frame.evaluate(() => window.J.ui.t), time)
}

async function toggle(frame, field) {
  const checked = await field.isChecked()
  await field.click()
  assert.equal(await field.isChecked(), !checked)
  await field.press('Space')
  assert.equal(await field.isChecked(), checked)
  assert.equal(await frame.evaluate(() => window.J.ui.playing), false)
}

async function checkRights({ frame, w, shot, settle }, mode) {
  const button = frame.locator('button.terms-open.link:visible')
  assert.equal(await button.getAttribute('aria-haspopup'), 'dialog')
  await button.scrollIntoViewIfNeeded()
  await w.mouse.move(0, 0)
  await settle(button)
  const idle = await button.evaluate(el => getComputedStyle(el).backgroundColor)
  await button.hover()
  await settle(button)
  const size = await button.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const group = [...el.parentElement.querySelectorAll('.outbtns')].at(-1).getBoundingClientRect()
    const style = getComputedStyle(el)
    const icon = el.querySelector('svg').getBoundingClientRect()
    return {
      hover: style.backgroundColor, top: rect.top - group.bottom, left: icon.left - rect.left,
      right: parseFloat(style.paddingRight), delta: Math.abs(rect.width - group.width),
      height: rect.height, overflow: el.scrollWidth - el.clientWidth
    }
  })
  console.log('导出说明按钮', mode, JSON.stringify(size))
  assert.notEqual(size.hover, idle)
  assert.ok(size.top >= 9 && size.left >= 11 && size.right >= 11 && size.delta < 1)
  assert.ok(size.height >= 42 && size.overflow <= 1)
  await shot('rights-' + mode)
  if (mode === 'compact') await button.press('Enter')
  else await button.click()
  const dialog = w.locator('dialog.decision[open]')
  await dialog.waitFor()
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await frame.waitForFunction(() => document.activeElement.matches('.terms-open.link') && document.hasFocus())
}

export async function checkEditorModes({ frame, w, shot, settle }) {
  const el = id => frame.locator('#' + id)
  const current = await frame.evaluate(() => window.J.ui.t)
  await el('modePro').press('ArrowLeft')
  await frame.locator('.is-easy:not(.is-mobile)').waitFor()
  await inspectFields(frame, '简易')
  await el('pvPreferences').click()
  await settle(el('pvPreferenceFields'))
  await toggle(frame, el('eGlobalFx'))
  await checkPicker(frame, w, el('eAspect'), () => shot('easy-picker'))
  await checkRights({ frame, w, shot, settle }, 'easy')
  await el('modeEasy').press('Home')
  await frame.locator('.is-mobile').waitFor()
  await el('btnMenu').scrollIntoViewIfNeeded()
  await settle(el('app'))
  const panel = frame.locator('.pv-project-panel')
  const top = () => frame.evaluate(() => document.getElementById('view').getBoundingClientRect().top)
  const first = await top()
  await el('btnMenu').click()
  await settle(panel)
  assert.ok(Math.abs(first - await top()) < 1)
  assert.ok(await panel.evaluate(node => {
    const r = node.getBoundingClientRect()
    return !node.inert && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
  }))
  await inspectFields(frame, '紧凑工程菜单')
  await shot('compact-menu')
  await w.keyboard.press('Tab')
  assert.equal(await frame.evaluate(() => document.activeElement.id), 'songTitle')
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.equal(await frame.evaluate(() => document.activeElement.id), 'btnMenu')
  assert.ok(Math.abs(first - await top()) < 1)
  await el('btnMenu').click()
  await frame.locator('[data-jump=export]').click()
  await panel.waitFor({ state: 'hidden' })
  await inspectFields(frame, '紧凑')
  await checkPicker(frame, w, el('eRes'), () => shot('compact-picker'))
  await toggle(frame, el('pvLockEasy'))
  await checkRights({ frame, w, shot, settle }, 'compact')
  await el('modeMobile').press('End')
  await frame.locator('#app:not(.is-easy)').waitFor()
  assert.equal(await frame.evaluate(() => window.J.ui.t), current)
  assert.equal(await frame.locator('.modes button[tabindex="0"]').count(), 1)
  await checkPicker(frame, w, frame.locator('.pv-arrange select'), () => shot('pro-picker'))
  await inspectFields(frame, '详细风格')
  const camera = frame.locator('.ln select.ncut').first()
  await camera.scrollIntoViewIfNeeded()
  await shot('line-camera')
  await checkPicker(frame, w, camera, () => shot('line-camera-menu'))
}

export async function checkOutputControls(options) {
  await inspectFields(options.frame, '详细导出')
  await checkRights(options, 'pro')
}

export async function checkEffectControls({ frame, w, shot }) {
  await inspectFields(frame, '详细特效')
  const rows = frame.locator('#fxSliders .slider')
  assert.equal(await rows.count(), 7)
  const keys = await frame.evaluate(() => [...document.querySelectorAll('#fxSliders input')].map(el => el.id.slice(3)))
  for (const [index, key] of keys.entries()) {
    const row = rows.nth(index)
    const field = row.locator('input[type=range]')
    const value = () => frame.evaluate(k => window.J.ui.project.fx[k], key)
    const initial = await value()
    const button = row.locator('.exact-readout')
    await field.press('Home')
    assert.equal(await value(), 0)
    await field.press('End')
    assert.equal(await value(), 1)
    await field.press('PageDown')
    assert.equal(await value(), .9)
    await button.click()
    const input = row.locator('.exact-editor input')
    await input.fill('29')
    await input.press('Escape')
    assert.equal(await value(), .9)
    assert.ok(await button.evaluate(el => el === document.activeElement))
    await button.click()
    await input.fill('37')
    await input.press('Enter')
    assert.equal(await value(), .37)
    const lock = row.locator('.lk')
    await lock.click()
    assert.equal(await lock.getAttribute('aria-pressed'), 'true')
    await lock.click()
    assert.equal(await lock.getAttribute('aria-pressed'), 'false')
    await field.scrollIntoViewIfNeeded()
    const rect = await field.boundingBox()
    await w.mouse.move(rect.x + rect.width * .5, rect.y + rect.height / 2)
    await w.mouse.down()
    try {
      await w.mouse.move(rect.x + rect.width * .8, rect.y + rect.height / 2)
      await frame.waitForFunction(k => window.J.ui.project.fx[k] > .7, key)
      await w.keyboard.press('Escape')
    } finally { await w.mouse.up() }
    assert.equal(await value(), .37)
    await field.dblclick()
    assert.equal(await value(), initial)
    assert.equal(Number(await field.inputValue()), initial)
  }
  await rows.first().scrollIntoViewIfNeeded()
  await shot('sliders')
  console.log('特效百分比、回焦、拖动取消、锁定和默认值通过', keys)
}

export async function checkTechniqueSelection(frame) {
  // 英文名额外命中一个代号不含 center 的手法，逐卡核对名称和代号，防止多计隐藏项。
  const english = await frame.evaluate(() => document.documentElement.lang === 'en')
  const total = english ? 4 : 3
  const matched = await frame.locator('#techLists .tcard').evaluateAll(cards =>
    cards.map(card => [card.querySelector('canvas').dataset.k, card.querySelector('.pv-card-label').textContent]))
  assert.equal(matched.length, total)
  assert.equal(matched.filter(([key]) => /center/i.test(key)).length, 3)
  assert.ok(matched.every(([key, name]) => /center/i.test(key + ' ' + name)))
  const group = frame.locator('#techLists .tgroup').first()
  const card = group.locator('.tcard').first()
  const field = card.locator('.list-check > input[data-multi]')
  assert.ok(await field.isChecked())
  await card.locator('canvas').click()
  assert.ok(!await field.isChecked())
  assert.equal(await group.locator('.tg-cnt').textContent(), '1/2')
  assert.equal(await frame.locator('#techTotal').textContent(), (total - 1) + '/' + total)
  await field.press('Space')
  assert.ok(await field.isChecked())
  assert.equal(await group.locator('.tg-cnt').textContent(), '2/2')
  assert.equal(await frame.locator('#techTotal').textContent(), total + '/' + total)
  await inspectFields(frame, '详细手法')
}
