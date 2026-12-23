import assert from 'node:assert/strict'

// Check rendered elements, including attributes passed by props, plugin rows
// and portal content. Never inspect or print field values or user text.
export async function checkControls(page, context) {
  const issues = await page.locator('body').evaluate((body) => {
    const found = new Set()
    const fail = (el, kind) =>
      found.add(kind + ' ' + el.localName + '.' + Array.from(el.classList).slice(0, 2).join('.'))
    for (const el of body.querySelectorAll('[title],svg title,video[controls],audio[controls],datalist'))
      fail(el, 'native hint or widget')
    const forced = matchMedia('(forced-colors: active)').matches
    for (const el of body.querySelectorAll(
      'button, input, textarea, select, progress, meter, summary, :focus-visible'
    )) {
      if (!el.getClientRects().length) continue
      const css = getComputedStyle(el)
      if (css.outlineStyle === 'auto') fail(el, 'native focus')
      if (el.matches('input[type=file],select[multiple]')) fail(el, 'visible chooser')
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
