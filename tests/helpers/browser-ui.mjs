import assert from 'node:assert/strict'

// Check rendered elements, including attributes passed by props, plugin rows
// and portal content. Never inspect or print field values or user text.
export async function checkControls(page, context) {
  const issues = await page.locator('body').evaluate((body) => {
    const found = new Set()
    const fail = (el, kind) =>
      found.add(kind + ' ' + el.localName + '.' + Array.from(el.classList).slice(0, 2).join('.'))
    for (const el of body.querySelectorAll(
      '[title],svg title,video[controls],audio[controls],datalist,input[list]'
    )) {
      // Imported icons can keep an empty title node referenced by aria-labelledby.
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
      if (!forced && el.localName === 'textarea' && css.resize !== 'none' &&
        (css.resize !== 'vertical' || getComputedStyle(el, '::-webkit-resizer').backgroundImage === 'none'))
        fail(el, 'native resize handle')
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
}
