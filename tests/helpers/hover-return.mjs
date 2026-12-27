import assert from 'node:assert/strict'

// Exercise a mounted control through Playwright. Keep its semantic state the
// same on both sides, e.g. close the menu or undo the selection before comparing.
export async function watchHover(target, { part, properties, label } = {}) {
  const page = target.page()
  const name = label ?? String(target)
  const snapshot = () =>
    target.evaluate(async (trigger, { part, properties }) => {
      const el = part ? trigger.querySelector(part) : trigger
      if (!el) throw Error('Missing ' + part)
      await new Promise(requestAnimationFrame)
      await Promise.allSettled(el.getAnimations()
        .filter(a => a instanceof CSSTransition)
        .map(a => a.finished))
      const style = getComputedStyle(el)
      return Object.fromEntries(properties.map(key => [key, style[key]]))
    }, { part, properties: properties ?? ['color', 'backgroundColor', 'boxShadow'] })
  async function leave() {
    await page.mouse.move(7, 6)
    await page.mouse.move(10, 8)
    assert.ok(await target.evaluate(el => !el.matches(':hover, :active')), name + ' exit')
  }
  await target.scrollIntoViewIfNeeded()
  await leave()
  const rest = await snapshot()
  await target.hover()
  const over = await snapshot()
  assert.notDeepEqual(over, rest, name + ' hover')
  return async ({ stationary = false } = {}) => {
    if (stationary) assert.ok(await target.evaluate(el => el.matches(':hover')), name + ' pointer did not move')
    else await leave()
    assert.deepEqual(await snapshot(), rest, name + ' reset')
    console.log(stationary ? 'PASS keyboard takeover' : 'PASS hover exit', name)
  }
}

export async function dismissMenu(page) {
  const menu = page.locator('.popup-menu').last()
  await menu.waitFor()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })
}
