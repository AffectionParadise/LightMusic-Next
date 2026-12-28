import { appendFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const sessions = new WeakMap()

async function session(page) {
  if (!sessions.has(page)) {
    const client = await page.context().newCDPSession(page)
    await client.send('DOM.enable')
    await client.send('CSS.enable')
    const { root } = await client.send('DOM.getDocument')
    sessions.set(page, { client, nodeId: root.nodeId })
  }
  return sessions.get(page)
}

// 探测已渲染控件，含视口外可滚动内容。强制 CSS 状态避免触发破坏性或外部操作。
// 下方真实指针另测原生选择器等事件效果。
export async function inspectControls(name, selector, page, output) {
  const { client, nodeId } = await session(page)
  // 键盘导航期间刻意抑制悬停，直到指针再次移动。
  if (!name.includes('menu') && (await page.locator('html[data-list-keys]').count()))
    await page.mouse.move(2, 2)
  const query = '[data-control-probe]'
  const hosts = '[data-control-frame]'
  const initial = await page
    .locator(selector)
    .first()
    .evaluate((host) => {
      const target = 'button,input,textarea,select,summary,[role=button]'
      const controls = [...host.querySelectorAll(target)]
      if (host.matches(target)) controls.unshift(host)
      return controls
        .filter(
          (el) =>
            el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
            el.getBoundingClientRect().width &&
            el.getBoundingClientRect().height &&
            !el.closest('[inert]')
        )
        .map((el, i) => {
          el.setAttribute('data-control-probe', i)
          if (el.matches('input'))
            el.closest(
              '.lm-spinner,.exact-value,.pref-search,.search-field,.hist-search,.filter,.command-search,.hub-input,.wall-search,.ddc-search'
            )?.setAttribute('data-control-frame', '')
          if (el.matches('.exact-readout')) el.parentElement.setAttribute('data-control-frame', '')
          const style = getComputedStyle(el)
          return {
            type: el.matches('input') ? el.type : el.localName,
            cls: el.getAttribute('class')?.trim() || el.parentElement.getAttribute('class') || '',
            disabled: el.matches(':disabled,[aria-disabled=true]'),
            selected: el.matches(
              ':checked,[aria-current]:not([aria-current=false]),[aria-checked=true],[aria-pressed=true],[aria-selected=true],.chosen'
            ),
            focused: el.matches(':focus,:hover,:active,:open'),
            action: el.matches(
              '.pill,.nc-details>button,.info-origin>button,.studio-footer button,.about-links button,.decision-actions button,.color-actions button,.probe-tools button,.smart-snapshot>button'
            ),
            radius: style.borderRadius,
            height: el.offsetHeight
          }
        })
    })
  const { nodeIds } = await client.send('DOM.querySelectorAll', { nodeId, selector: query + ',' + hosts })
  const change = (forcedPseudoClasses) =>
    Promise.all(
      nodeIds.map((nodeId) => client.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses }))
    )
  const inspect = () =>
    page.locator(query).evaluateAll((items) =>
      items.map((el) => {
        const frame = el.closest('[data-control-frame]') || el
        const css = getComputedStyle(el)
        const skin = getComputedStyle(frame, frame.matches('.exact-value,.collapse') ? '::before' : null)
        const knob = el.matches('[type=checkbox]') ? getComputedStyle(el, '::after') : null
        const icon = el.querySelector('.control-icon,svg')
        return [
          css.color,
          css.backgroundColor,
          css.boxShadow,
          css.borderColor,
          css.scale,
          css.opacity,
          css.filter,
          css.outlineStyle,
          knob?.backgroundColor,
          knob?.scale,
          icon && getComputedStyle(icon).scale,
          skin.backgroundColor,
          skin.boxShadow,
          skin.opacity
        ]
      })
    )
  try {
    const normal = await inspect()
    await change(['hover'])
    const hover = await inspect()
    await change(['hover', 'active'])
    const active = await inspect()
    assert.equal(normal.length, initial.length, name)
    assert.equal(hover.length, initial.length, name)
    assert.equal(active.length, initial.length, name)
    const rows = initial.map((m, i) => {
      // 禁用的步进箭头可能位于仍可编辑的数字框内。
      const key = (values) => JSON.stringify(m.disabled ? values.slice(0, 11) : values)
      const colors = [normal, hover, active].map((list) => list[i])
      return {
        ...m,
        over: key(normal[i]) !== key(hover[i]),
        press: key(hover[i]) !== key(active[i]),
        invisible: m.action && colors.some(([fg, bg]) => fg === bg)
      }
    })
    appendFileSync(output, JSON.stringify({ name, rows }) + '\n')
    const invalid = rows.filter(
      (r) =>
        r.invisible ||
        (r.disabled && (r.over || r.press)) ||
        (r.action && !r.disabled && !r.focused && !r.selected && (!r.over || !r.press))
    )
    assert.deepEqual(invalid, [], name + ' disabled feedback, missing feedback or invisible label')
    return rows.length
  } finally {
    await change([])
    await page.locator(query + ',' + hosts).evaluateAll((items) =>
      items.forEach((el) => {
        el.removeAttribute('data-control-probe')
        el.removeAttribute('data-control-frame')
      })
    )
  }
}

// 实际输入与键盘事件独立于批量层叠检查。只改临时本地偏好并逐项恢复。
export async function testControlPointer({ w, modes, open, audit }) {
  const $ = (s) => w.locator(s).first()
  const close = async () => {
    await open('')
    await $('.backdrop > [role="dialog"]').waitFor({ state: 'hidden' })
  }
  const skin = (target) =>
    target.evaluate((el) => {
      const style = getComputedStyle(el)
      return [
        style.backgroundColor,
        style.boxShadow,
        style.borderColor,
        style.outlineStyle,
        style.color,
        style.filter,
        style.scale,
        getComputedStyle(el, '::after').scale
      ]
    })
  for await (const mode of modes()) {
    const shot = (name, selector = '.dialog') => audit(mode + '-control-' + name, selector)
    const moveAway = () => w.mouse.move(8, 8)
    const pointer = async (target, label, disabled = false) => {
      await moveAway()
      await target.scrollIntoViewIfNeeded()
      const idle = await skin(target)
      await target.hover()
      const hover = await skin(target)
      const compare = disabled ? assert.deepEqual : assert.notDeepEqual
      compare(idle, hover, mode + ' ' + label + ' hover')
      await shot(label + '-hover')
      await w.mouse.down()
      try {
        const down = await skin(target)
        compare(hover, down, mode + ' ' + label + ' down')
        await shot(label + '-down')
      } finally {
        await moveAway()
        await w.mouse.up()
      }
    }

    await open('settings:network')
    const text = $('.proxy-address')
    const apply = $('.row:has(> .proxy-address) > .pill')
    await text.waitFor()
    assert.ok(await apply.isDisabled())
    await pointer(apply, 'disabled', true)
    await pointer(text, 'proxy')
    await text.fill('http://127.0.0.1:7890')
    await text.press('ControlOrMeta+a')
    await shot('text-selection')
    assert.ok(await apply.isEnabled())
    await pointer(apply, 'apply')
    await text.press('Tab')
    assert.ok(await apply.evaluate((el) => el.matches(':focus-visible')))
    await shot('keyboard')
    await text.fill('')
    await close()

    await open('settings:appearance')
    const picker = $('[data-pref="windowSize"] select')
    const corners = w.getByRole('group', { name: '界面圆角', exact: true })
    const large = corners.locator('button').last()
    const toggle = $('.pref-page label:has-text("紧凑列表") input[type=checkbox]')
    await picker.waitFor()
    await picker.scrollIntoViewIfNeeded()
    const idle = await skin(picker)
    const value = await picker.inputValue()
    await picker.hover()
    const over = await skin(picker)
    assert.notDeepEqual(over, idle)
    await shot('picker-hover')
    await picker.click()
    await $('select:open').waitFor()
    assert.notDeepEqual(await skin(picker), over)
    await w.keyboard.press('ArrowDown')
    await shot('picker-open', 'select:open')
    await w.keyboard.press('Escape')
    await $('select:open').waitFor({ state: 'hidden' })
    assert.equal(await picker.inputValue(), value)

    await pointer(large, 'segment')
    await large.click()
    await $('main.corners-large').waitFor()
    assert.equal(await large.getAttribute('aria-pressed'), 'true')
    assert.equal(await picker.evaluate((el) => getComputedStyle(el).borderRadius), '22px')
    await shot('segment-selected')
    await corners.locator('button').nth(1).click()
    await $('main:not(.corners-large)').waitFor()
    const previous = await toggle.isChecked()
    await pointer(toggle, 'switch')
    await toggle.click()
    await moveAway()
    assert.equal(await toggle.isChecked(), !previous)
    await shot('switch-toggled')
    await toggle.click()
    assert.equal(await toggle.isChecked(), previous)
    // Chromium 不把滑块拇指暴露为普通 DOM 节点。固定数值，分别采样按下前、按住及释放后的像素。
    const slider = $('.pref-page .lm-slider')
    await moveAway()
    await slider.scrollIntoViewIfNeeded()
    const point = await slider.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const size = parseFloat(getComputedStyle(el).getPropertyValue('--knob'))
      const fraction = (+el.value - +el.min) / (+el.max - +el.min)
      return {
        x: Math.round(box.x + size / 2 + fraction * (box.width - size)),
        y: Math.round(box.y + box.height / 2),
        value: el.value
      }
    })
    const thumb = () => w.screenshot({ clip: { x: point.x - 3, y: point.y - 3, width: 6, height: 6 } })
    const initialThumb = await thumb()
    await w.mouse.move(point.x, point.y)
    await shot('slider-hover')
    const hoveredThumb = await thumb()
    assert.ok(!initialThumb.equals(hoveredThumb), mode + ' thumb hover')
    await w.mouse.down()
    try {
      await shot('slider-down')
      assert.equal(await slider.inputValue(), point.value)
      assert.ok(!hoveredThumb.equals(await thumb()), mode + ' thumb press')
    } finally {
      await w.mouse.up()
    }
    await moveAway()
    await close()

    await open('settings:developer')
    const expand = $('.dev-toolbar button:has(kbd)')
    await pointer(expand, 'developer')
    await expand.click()
    await shot('log-viewer', '.dev-overlay .dialog')
    await $('.dev-overlay header button').click()
    await $('.dev-overlay').waitFor({ state: 'hidden' })
    await close()

    await open('sleepTimer')
    const spinner = $('.sleep-card .lm-spinner')
    const number = spinner.locator('input')
    await spinner.waitFor()
    const resting = await skin(spinner)
    await number.hover()
    const hovering = await skin(spinner)
    assert.notDeepEqual(resting, hovering)
    await shot('number-hover')
    await number.click()
    assert.notDeepEqual(hovering, await skin(spinner))
    await number.press('ArrowUp')
    assert.equal(await number.inputValue(), '31')
    await shot('number-focus')
    const validRing = (await skin(spinner))[1]
    await number.fill('0')
    assert.notEqual((await skin(spinner))[1], validRing)
    assert.ok(await $('.sleep-card .tool-primary').isDisabled())
    await shot('number-invalid')
    await $('.sleep-quick button').click()
    assert.equal(await number.inputValue(), '10')
    assert.ok(await $('.sleep-card .tool-primary').isEnabled())
    await shot('number-preset')
    await close()

    await open('create')
    await $('.dialog input.name').fill('Local draft')
    await pointer($('.dialog form button.primary'), 'primary')
    await close()
    console.log('POINTER', mode)
  }
}

// 逐项截取侧栏目标页、主播放器和封面选择器。即使开启可选在线标签也只用本地目录响应。
export async function testControlPages({ app, w, click, set, modes, audit }) {
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', () => ({ items: [], songs: [], notes: [], more: false, total: 0 }))
  })
  await set({
    annualTabEnabled: true,
    recommendTabEnabled: true,
    rankTabEnabled: true,
    playlistTabEnabled: true,
    albumTabEnabled: true,
    artistTabEnabled: true,
    radioTabEnabled: true,
    mvTabEnabled: true,
    userTabEnabled: true
  })
  const guide = w.locator('.qs-player')
  if (await guide.isVisible()) await guide.getByRole('button', { name: '完成', exact: true }).click()
  const nav = w.locator('aside .nav:not(.playlist-nav)')
  await w.locator('aside').getByRole('button', { name: '用户', exact: true }).waitFor()
  for await (const mode of modes()) {
    const count = await nav.count()
    assert.ok(count >= 15)
    for (let i = 1; i < count; ++i) {
      const tab = nav.nth(i)
      await tab.click()
      await tab.and(w.locator('[aria-current=page]')).waitFor()
      await w.waitForTimeout(150)
      await audit(mode + '-tab-' + i, 'main')
    }
    await nav.first().click()
    await click('打开播放页')
    await w.locator('.album-meta').first().waitFor()
    await audit(mode + '-now', 'main')
    await click('选歌')
    await w.getByRole('listbox', { name: '按封面选歌' }).waitFor()
    await audit(mode + '-wall', 'main')
    await click('选歌')
    await w.locator('.playpage').waitFor()
    await w.locator('header .collapse').click()
    await w.locator('.library-wrap:not([hidden])').waitFor()
  }
}
