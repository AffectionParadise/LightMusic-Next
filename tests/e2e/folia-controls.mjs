import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }
import { checkFieldInsets } from '../helpers/browser-ui.mjs'
import { checkColorPicker } from '../helpers/color-picker.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-controls-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, hotSearch: false, onlineLyrics: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const sweep = process.argv.includes('--switches')

// 模组可在自己的影子树内放按钮。命中检查须在同一棵树中进行，否则读到的是宿主容器。
async function checkHover(item, expected = 'pointer') {
  await item.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await item.hover()
  const hit = await item.evaluate(el => {
    const r = el.getBoundingClientRect()
    const target = el.getRootNode().elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return [el.matches(':hover'), el.contains(target), target && getComputedStyle(target).cursor]
  })
  assert.deepEqual(hit, [true, true, expected], item.toString())
}

// 不等过渡时钟推进。伪元素的动画只有指定 subtree 才能读到。
async function checkPressed(input, source) {
  const pressed = await input.evaluate(el => {
    const thumb = el.querySelector('.switch-indicator') || el
    return {
      active: el.matches(':active, [data-inspector-held]:hover'),
      scale: getComputedStyle(thumb, '::after').scale,
      pending: thumb.getAnimations({ subtree: true }).some(a => a.transitionProperty === 'scale')
    }
  })
  assert.deepEqual(pressed, { active: true, scale: '0.92', pending: false }, source + ' ' + JSON.stringify(pressed))
}

async function checkVisibleSwitches(page, root, source) {
  const items = root.locator('input[type=checkbox]:not([data-multi]), button:has(> .switch-indicator)')
  const counts = { pressed: 0, disabled: 0, hidden: 0 }
  for (const item of await items.elementHandles()) {
    const state = await item.evaluate(el => ({
      visible: el.checkVisibility({ visibilityProperty: true }) && !el.closest('[inert]'),
      disabled: el.matches(':disabled,[aria-disabled=true]'),
      label: el.ariaLabel || el.closest('label')?.textContent || el.outerHTML.slice(0, 100),
      value: el.checked ?? el.ariaChecked ?? el.ariaPressed
    }))
    if (!state.visible) { counts.hidden++; continue }
    if (state.disabled) { counts.disabled++; continue }
    await checkHover(item)
    await page.mouse.down()
    try {
      await checkPressed(item, source + ' ' + state.label)
    } finally {
      // 在对话框之外松开，避免批量改写偏好或触发系统操作。
      await page.mouse.move(2, 2)
      await page.mouse.up()
    }
    assert.equal(await item.evaluate(el => el.checked ?? el.ariaChecked ?? el.ariaPressed), state.value, state.label)
    counts.pressed++
  }
  console.log('开关', source, JSON.stringify(counts))
}

async function checkSwitch(page, item) {
  await checkHover(item)
  const checked = await item.isChecked()
  // 设置页要等主进程回传偏好，参数页则同步更新草稿。等待同一个控件，避免重挂载掩盖失焦。
  const input = await item.elementHandle()
  const frame = await input.ownerFrame()
  const changed = value => frame.waitForFunction(({ el, value }) => el.isConnected && el.checked === value,
    { el: input, value }, { timeout: 2500 })
  const hover = await item.evaluate(el => {
    const css = getComputedStyle(el)
    return [el.offsetWidth, el.offsetHeight, css.outlineStyle, css.outlineColor]
  })
  assert.equal(hover[2], 'solid')
  await page.mouse.down()
  try {
    await Promise.all([checkPressed(input, item.toString()), page.waitForTimeout(160)])
    const pressed = await input.evaluate(el => ({
      active: el.matches(':active'),
      hovered: el.matches(':hover'),
      focus: document.activeElement === el,
      connected: el.isConnected,
      scale: getComputedStyle(el, '::after').scale,
      transitions: el.getAnimations({ subtree: true }).map(a => [a.transitionProperty, a.currentTime])
    }))
    assert.ok(pressed.active && Number(pressed.scale) < 1, JSON.stringify(pressed))
  } finally {
    await page.mouse.up()
  }
  await changed(!checked)
  assert.ok(await item.evaluate(el => el.matches(':focus:not(:focus-visible)')))
  // 指针留在原位，键盘接管时焦点轮廓必须能盖过悬停描边。不得重新聚焦来掩盖焦点丢失。
  await page.keyboard.press('Space')
  await changed(checked)
  assert.ok(await item.evaluate((el, edge) => el.matches(':focus-visible') &&
    getComputedStyle(el).outlineStyle === 'solid' && getComputedStyle(el).outlineColor !== edge, hover[3]))
  return hover.slice(0, 3)
}

async function checkInterruptedPress(page, item) {
  await checkHover(item)
  const original = await item.isChecked()
  await page.mouse.down()
  try {
    // 复现预览子帧启动时，宿主焦点暂时退回 body，鼠标仍在原开关上的情况。
    await page.locator('.fx-parameters iframe').evaluate(el => el.blur())
    await checkPressed(item, '参数页失焦')
    const input = await item.elementHandle()
    const frame = await input.ownerFrame()
    await frame.waitForFunction(el => el.isConnected && document.activeElement === el, input, { timeout: 350 })
    await checkPressed(item, '恢复焦点')
    assert.equal(await item.isChecked(), original)
  } finally {
    await page.mouse.up()
  }
  assert.equal(await item.isChecked(), !original)
  assert.ok(await item.evaluate(el => !el.hasAttribute('data-inspector-held') && document.activeElement === el))
  await page.keyboard.press('Space')
  assert.equal(await item.isChecked(), original)
}

// 逐个打开参数页，覆盖当前可见的行、关联标签和原生禁用状态。精确读数点击后进入编辑。
function checkControls(elements) {
  const counts = {}
  const failures = []
  for (const el of elements) {
    if (!el.checkVisibility() || el.closest('[inert]')) continue
    if (el.localName === 'label' && !el.control?.matches('button,input[type=checkbox],input[type=radio]')) continue
    const disabled = (el.control || el).matches(':disabled,[aria-disabled=true]')
    const kind = el.matches('.exact-readout') ? 'number' : el.getAttribute('role') ||
      (el.localName === 'input' ? el.type : el.localName)
    const expected = disabled ? 'default' :
      ['text', 'search', 'url', 'textarea', 'number'].includes(kind) ? 'text' : 'pointer'
    const key = disabled ? 'disabled' : kind
    counts[key] = (counts[key] ?? 0) + 1
    const nodes = el.matches('button,label') ? [el, ...el.querySelectorAll('span,svg,i,strong,div,small,canvas,path')] : [el]
    for (const n of nodes) {
      if (!n.checkVisibility() || (n !== el && getComputedStyle(n).pointerEvents === 'none')) continue
      const cursor = getComputedStyle(n).cursor
      if (cursor !== expected) failures.push({ kind, expected, cursor, node: n.localName, name: el.ariaLabel })
    }
  }
  return { counts, failures }
}

// 对照同一帧里的“画面”，分组之间不能共用卡片，组内的第一行也不应紧贴标题画分隔线。
function checkGroups(root, style) {
  const titles = [...root.querySelectorAll('h3')].map(el => el.innerText.trim())
  if (titles.includes(style.zh) || titles.length !== new Set(titles).size) throw Error(style.id + ' 标题重复 ' + titles)
  if (root.scrollWidth > root.clientWidth + 1) throw Error(style.id + ' 参数横向溢出')
  const reference = root.querySelector('.lm-common h3')
  const measure = (heading, card) => {
    const text = getComputedStyle(heading)
    const surface = getComputedStyle(card)
    const box = card.getBoundingClientRect()
    const label = heading.getBoundingClientRect()
    return {
      style: [text.fontSize, text.fontWeight, text.lineHeight, text.color, text.marginBottom,
        surface.backgroundColor, surface.border, surface.borderRadius].join('|'),
      bounds: [label.left, box.top - label.bottom, box.left, box.width]
    }
  }
  const groups = []
  for (const panel of root.querySelectorAll(':scope > [data-folium-kind]')) {
    const common = measure(reference, reference.nextElementSibling)
    const sections = panel.querySelectorAll(':scope > section')
    if (!sections.length || panel.querySelector(':scope > div') ||
        panel.querySelectorAll(':scope > button').length !== 1) throw Error(style.id + ' 空卡或重复的模组外框')
    for (const section of sections) {
      const heading = section.querySelector(':scope > h3')
      const card = section.querySelector(':scope > .st-card')
      if (!heading?.innerText.trim() || heading.nextElementSibling !== card || !card?.childElementCount ||
          card.querySelector('h3, .st-card') || section.getAttribute('aria-labelledby') !== heading.id ||
          Number(getComputedStyle(heading).fontWeight) < 600)
        throw Error(style.id + ' 分组标题或卡片缺失 ' + heading?.innerText)
      const group = measure(heading, card)
      // 分数缩放下，长列表底部两个坐标相减会有浮点尾差。保留同帧的小数坐标和完整的样式比较。
      if (group.style !== common.style || group.bounds.some((value, i) => Math.abs(value - common.bounds[i]) > 0.01))
        throw Error(style.id + ' 分组标题或卡片与画面不一致 ' + heading?.innerText)
      const rows = card.querySelectorAll(':scope > .st-row')
      if (rows.length && (rows.length !== card.childElementCount || getComputedStyle(rows[0], '::before').display !== 'none'))
        throw Error(style.id + ' 卡片中混入标题或多余的分隔线')
      groups.push([heading.innerText, rows.length])
    }
  }
  return groups
}

async function checkPixelGroups(page, host) {
  const search = page.locator('.fx-finder input')
  const panel = host.locator('.lm-param-panel')
  const background = panel.getByRole('region', { name: '背景与外观' })
  const stage = panel.getByRole('region', { name: '舞台参数' })
  assert.deepEqual(await background.locator('.st-row .truncate').allTextContents(),
    ['透明背景', '不透明度', '跟随宿主主题', '强调色'])
  const opacity = host.locator('.lm-common input[type=range]').first()
  await opacity.press('ArrowLeft')
  const common = await opacity.inputValue()
  assert.equal(common, '99')
  // 查找要能定位用 div 承载的下拉框和数值行，也不能把同名行重复计入。
  await search.fill('不透明度')
  await page.locator('.fx-finder').getByText('1 / 2', { exact: true }).waitFor()
  await search.press('Enter')
  await background.locator('[data-found] input[type=range]').waitFor()
  await search.press('Shift+Enter')
  await host.locator('.lm-common [data-found]').waitFor()
  await search.fill('运镜模式')
  await stage.locator('[data-found] select').waitFor()
  await search.fill('环绕速度')
  await stage.locator('[data-found] input[type=range]').waitFor()
  await search.press('Escape')
  await host.locator('[data-found]').waitFor({ state: 'detached' })
  const toggle = background.getByRole('switch', { name: '透明背景', exact: true })
  const select = stage.locator('select').first()
  const original = [await toggle.isChecked(), await select.inputValue()]
  await toggle.click()
  await select.click()
  const active = stage.locator('select:open option:focus')
  await active.waitFor()
  // 模拟预览加载时焦点退回宿主主体。按键直接交给当前焦点，不能用定位器替菜单重新聚焦。
  await page.locator('.fx-parameters iframe').evaluate(el => el.blur())
  await active.waitFor({ timeout: 2000 })
  await page.keyboard.press('End')
  await stage.locator('select:open option:last-child:focus').waitFor()
  await page.keyboard.press('Enter')
  await stage.locator('select:open').waitFor({ state: 'hidden' })
  assert.notEqual(await toggle.isChecked(), original[0])
  assert.notEqual(await select.inputValue(), original[1])
  await select.click()
  await active.waitFor()
  await page.keyboard.press('Escape')
  await stage.locator('select:open').waitFor({ state: 'hidden' })
  await page.keyboard.press('Tab')
  // 与设置页一致，每行先到说明按钮，再到实际控件。展开和收起不能改变下拉选项。
  const next = stage.locator('select').nth(1)
  const before = await next.inputValue()
  const info = next.locator('..').locator('.setting-info')
  assert.ok(await info.evaluate(el => document.activeElement === el))
  await page.keyboard.press('Space')
  assert.equal(await info.getAttribute('aria-expanded'), 'true')
  await page.keyboard.press('Enter')
  assert.equal(await info.getAttribute('aria-expanded'), 'false')
  assert.equal(await next.inputValue(), before)
  await page.keyboard.press('Tab')
  assert.ok(await stage.locator('select').nth(1).evaluate(el => document.activeElement === el))
  await panel.getByRole('button', { name: '重置效果参数' }).click()
  assert.deepEqual([await toggle.isChecked(), await select.inputValue()], original)
  assert.equal(await opacity.inputValue(), common)
}

try {
  const page = await app.firstWindow()
  await page.locator('main').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  const settings = page.locator('.pref-page label').filter({ hasText: '紧凑列表' }).locator('input')
  const reference = await checkSwitch(page, settings)
  await checkHover(page.locator('[data-pref="windowSize"] select'))
  if (sweep) {
    for (const tab of await page.locator('.pref-grid nav [data-page]').all()) {
      const id = await tab.getAttribute('data-page')
      await tab.click()
      const panel = page.locator('.pref-page[data-page="' + id + '"]')
      await panel.waitFor()
      await checkVisibleSwitches(page, panel, 'settings/' + id)
    }
  }
  await page.keyboard.press('Escape')
  await settings.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '歌词选项', exact: true }).first().click()
  await page.getByRole('menuitem', { name: '歌词样式' }).click()
  const requested = process.argv.slice(2).filter(id => id !== '--switches')
  const modes = requested.length ? requested : catalog.styles.map(s => s.id)
  const totals = {}
  const failures = []
  for (const mode of modes) {
    const edit = page.locator('[data-edit="' + mode + '"]')
    await edit.click()
    const editor = page.locator('.fx-parameters iframe[data-ready]')
    await editor.waitFor()
    const host = await (await editor.elementHandle()).contentFrame()
    const inspector = host.locator('.lm-inspector')
    await inspector.waitFor()
    const groups = await inspector.evaluate(checkGroups, catalog.styles.find(s => s.id === mode))
    if (mode === 'mod:lizi-702-pixel-odyssey:stage') {
      assert.deepEqual(groups, [['背景与外观', 4], ['舞台参数', 14]])
      await checkPixelGroups(page, host)
    }
    if (mode === 'mod:huajian:stage') assert.deepEqual(groups, [['效果参数', 8]])
    if (mode === 'mod:go-code-lyrics:editor') assert.deepEqual(groups.at(-1), ['其他选项', 1])
    const controls = host.locator('button,select,input,textarea,summary,[role=button],[role=switch],[role=radio],label')
    const result = await controls.evaluateAll(checkControls)
    await checkFieldInsets(host, mode)
    if (sweep) await checkVisibleSwitches(page, host, mode)
    if (sweep && mode === 'normal') {
      for (const fold of await host.locator('[data-settings-fold]').all()) {
        const button = fold.locator(':scope > button[aria-expanded=false]')
        if (!await button.count()) continue
        await button.click()
        await fold.locator(':scope > button[aria-expanded=true]').waitFor()
        await checkVisibleSwitches(page, fold, 'fold/' + (await fold.locator(':scope > button').innerText()).split('\n')[0])
        await fold.locator(':scope > button').click()
      }
    }
    if (result.failures.length || !Object.keys(result.counts).length) failures.push({ mode, ...result })
    for (const [key, count] of Object.entries(result.counts)) totals[key] = (totals[key] ?? 0) + count
    console.log(mode, JSON.stringify(result.counts))
    const check = selector => checkHover(host.locator(selector).first())
    if (['normal', 'miro', 'mod:lizi-514-heavy-type:stage', 'mod:moonfall:moonfall'].includes(mode)) {
      const toggle = host.locator('input[role=switch]:enabled').first()
      await page.waitForTimeout(350)
      assert.deepEqual(await checkSwitch(page, toggle), reference)
    }
    if (mode === 'normal') {
      await checkHover(host.locator('input[role=switch]:disabled').first(), 'default')
      await checkHover(host.locator('.segments button:disabled').first(), 'default')
    }
    if (mode === 'tune') {
      await check('.segments button:enabled')
      await check('button[role=radio]')
      await check('.field-clear')
      await checkHover(host.locator('.lm-word-input input').first(), 'text')
    }
    if (mode === 'miro') {
      await check('input[type=range]')
      await checkHover(host.locator('.exact-readout').first(), 'text')
    }
    if (mode === 'nebbia' || mode === 'mod:moonfall:moonfall') await check('select:enabled')
    if (sweep && mode === 'nebbia') {
      // 退场方式至少留一种。正常开启第二项，才能操作默认锁定的第一项。
      const fade = host.locator('.st-row').filter({ hasText: '慢慢起雾' }).locator('input[type=checkbox]')
      const wipe = host.getByRole('switch', { name: '手指抹掉', exact: true })
      assert.ok(await fade.evaluate(el => !!el.closest('[inert]')))
      await wipe.click()
      assert.deepEqual(await checkSwitch(page, fade), reference)
      await wipe.click()
      assert.ok(await fade.evaluate(el => !!el.closest('[inert]')))
    }
    if (mode === 'mod:lizi-697-glitter-stack:stage' || mode === 'mod:moonfall:moonfall')
      await checkInterruptedPress(page, host.locator('input[role=switch]:enabled').last())
    if (mode === 'mod:visualizer-kinetic:kinetic') await check('button:has-text("文字PV 操作台")')
    if (mode === 'mod:lizi-514-heavy-type:stage') {
      await check('.color-trigger')
      const palette = host.locator('.color-trigger').first()
      const before = await palette.textContent()
      await palette.click()
      const picker = page.locator('dialog.color-picker[open]')
      await checkColorPicker(picker)
      await page.keyboard.press('Escape')
      await picker.waitFor({ state: 'detached' })
      assert.equal(await palette.textContent(), before)
      const toggle = host.getByRole('switch', { name: '透明背景', exact: true })
      assert.equal(await toggle.isChecked(), true)
      const label = toggle.locator('..').locator('label')
      await label.click()
      assert.equal(await toggle.isChecked(), false)
      await page.getByRole('button', { name: '仅保存', exact: true }).click()
      await edit.click()
      const reopened = page.frameLocator('.fx-parameters iframe[data-ready]')
      assert.equal(await reopened.getByRole('switch', { name: '透明背景', exact: true }).isChecked(), false)
    }
    await page.locator('.fx-back').click()
    await edit.waitFor()
    if (sweep && mode === 'normal') {
      // 此开关只在显示罗马音时可用，重开面板以读取已回传的偏好。
      const romaji = value => page.evaluate(romaji => window.light.send({ type: 'settings', patch: { romaji } }), value)
      await romaji(true)
      await page.waitForFunction(async () => (await window.light.initial()).prefs.romaji)
      await edit.click()
      const panel = page.frameLocator('.fx-parameters iframe[data-ready]')
      const reading = panel.locator('.st-row:has([data-regular=lyricReadingFirst]) input:enabled')
      assert.deepEqual(await checkSwitch(page, reading), reference)
      await page.locator('.fx-back').click()
      await edit.waitFor()
      await romaji(false)
    }
  }
  assert.deepEqual(failures, [])
  console.log('参数面板通过', modes.length, JSON.stringify(totals))
} finally {
  await app.close()
}
