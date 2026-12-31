import assert from 'node:assert/strict'

export async function dragTextarea(page, field, delta) {
  const box = await field.boundingBox()
  const x = box.x + box.width - 6
  const y = box.y + box.height - 6
  await page.mouse.move(x, y)
  await page.mouse.down()
  try {
    await page.mouse.move(x, y + delta / 2, { steps: 4 })
    assert.ok(await field.evaluate(el => el.hasAttribute('data-resizing')), 'missing drag feedback')
    await page.mouse.move(x + 12, y + delta, { steps: 4 })
  } finally {
    await page.mouse.up()
  }
  assert.equal(await field.getAttribute('data-resizing'), null, 'release outside must end resize')
  const after = await field.boundingBox()
  assert.ok(Math.abs(after.width - box.width) <= 1, 'drag should preserve editor width')
  return after.height - box.height
}

// 即使拖柄可见，周围布局也未必允许调整尺寸。
export async function checkTextarea(page, field) {
  await field.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await field.scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  const surface = () => field.evaluate(async el => {
    const css = getComputedStyle(el)
    void css.boxShadow
    await Promise.allSettled(el.getAnimations().map(animation => animation.finished))
    return [css.resize, css.boxShadow, css.backgroundColor]
  })
  await field.blur()
  const idle = await surface()
  assert.equal(idle[0], 'vertical')
  await field.focus()
  const focus = await surface()
  assert.notEqual(focus[1], idle[1], 'focus should light the inner edge')
  assert.notEqual(focus[2], idle[2], 'focus should tint the surface')
  assert.ok(await dragTextarea(page, field, 28) >= 18, 'drag should increase editor height')
  assert.ok(await dragTextarea(page, field, -24) <= -16, 'reverse drag should shrink the editor')
  await page.mouse.move(0, 0)
  await field.blur()
  assert.deepEqual(await surface(), idle, 'blur should restore the idle surface')
}

// 检查实际渲染元素，含属性传递、插件行和传送门内容。禁止检查或打印字段值和用户文字。
export async function checkControls(page, context) {
  const issues = await page.locator('body').evaluate((body) => {
    const found = new Set()
    const fail = (el, kind) =>
      found.add(kind + ' ' + el.localName + '.' + Array.from(el.classList).slice(0, 2).join('.'))
    for (const el of body.querySelectorAll(
      '[title],svg title,video[controls],audio[controls],datalist,input[list]'
    )) {
      // 导入的图标可能保留 aria-labelledby 引用的空 title 节点。
      if (el.localName === 'title' && !el.hasAttribute('title') && !el.textContent.trim()) continue
      fail(el, 'native hint or widget')
    }
    const forced = matchMedia('(forced-colors: active)').matches
    for (const el of body.querySelectorAll(
      'button, input, textarea, select, progress, meter, summary, fieldset, a[href], [tabindex], [contenteditable], :focus'
    )) {
      if (!el.getClientRects().length) continue
      const css = getComputedStyle(el)
      if (css.outlineStyle === 'auto') fail(el, 'native focus')
      if (
        el.matches('select[multiple],select[size]') ||
        (el.localName === 'input' &&
          ['file', 'color', 'date', 'time', 'month', 'week', 'datetime-local'].includes(el.type))
      )
        fail(el, 'visible chooser')
      if (el.localName === 'textarea' && (css.resize !== 'vertical' ||
        (!forced && getComputedStyle(el, '::-webkit-resizer').backgroundImage === 'none')))
        fail(el, 'missing vertical resize or unthemed handle')
      if (el.localName === 'fieldset' && css.borderTopStyle === 'groove') fail(el, 'native fieldset')
      if (el.matches('input,textarea,[contenteditable=true]') && el.spellcheck) fail(el, 'spellcheck')
      if (el.localName === 'summary' && css.listStyleType !== 'none') fail(el, 'native disclosure')
      if (!forced && el.localName === 'select' && css.appearance !== 'base-select')
        fail(el, 'unthemed picker')
      if (!forced && el.matches('input,textarea,button,meter,progress') && css.appearance === 'auto')
        fail(el, 'native ' + (el.type || el.localName))
    }
    return Array.from(found)
  })
  assert.deepEqual(issues, [], context + ' ' + issues.join(', '))
  await checkFieldInsets(page, context)
}

// 通过定位器进入开放的影子树。仅记录控件类型和尺寸，不读取选项文字或用户内容。
export async function checkFieldInsets(page, context) {
  const issues = await page.locator('select, button.link').evaluateAll(fields => {
    const found = []
    const forced = matchMedia('(forced-colors: active)').matches
    for (const el of fields) {
      const css = getComputedStyle(el)
      if (!el.getClientRects().length || !Number(css.opacity) || css.visibility !== 'visible') continue
      const name = el.localName + '.' + [...el.classList].slice(0, 2).join('.')
      const end = parseFloat(css.paddingInlineEnd)
      if (el.localName === 'button') {
        if (Math.min(parseFloat(css.paddingInlineStart), end) < 6 || el.clientHeight < 28)
          found.push([name, '文字按钮留白', css.padding, el.clientHeight])
        continue
      }
      if (forced) continue
      const arrow = getComputedStyle(el, '::picker-icon')
      const width = parseFloat(arrow.width)
      const centered = arrow.insetInlineEnd === '50%' && arrow.translate === '50% -50%'
      const gap = centered ? (el.clientWidth - width) / 2 : parseFloat(arrow.insetInlineEnd)
      if (arrow.position !== 'absolute' || !(gap >= 2 && width > 0 && gap + width <= el.clientWidth && parseFloat(arrow.height) <= el.clientHeight))
        found.push([name, '箭头越界', gap, width, el.clientWidth, el.clientHeight])
      if (parseFloat(css.fontSize) && css.color !== 'rgba(0, 0, 0, 0)' && end < gap + width + 3)
        found.push([name, '文字与箭头重叠', gap, width, end])
    }
    return found
  })
  assert.deepEqual(issues, [], context + ' ' + JSON.stringify(issues))
}
