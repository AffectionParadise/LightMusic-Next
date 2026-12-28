import assert from 'node:assert/strict'

// 实际点击图形本身，不能只点宽标签中央。操作会触发真实按钮，调用方须使用临时资料并检查效果。
export async function clickGlyph(page, control, selector = '[data-icon]') {
  await control.hover()
  const point = await control.evaluate(async (button, selector) => {
    const glyph = button.querySelector(selector)
    if (!glyph) throw Error('No glyph in ' + (button.getAttribute('aria-label') || button.className))
    const rect = () => button.getBoundingClientRect()
    const before = rect()
    await Promise.allSettled(
      button.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition).map((a) => a.finished)
    )
    const r = rect()
    const g = glyph.getBoundingClientRect()
    const x = g.x + g.width / 2
    const y = g.y + g.height / 2
    const style = getComputedStyle(glyph)
    return {
      x, y, width: r.width, height: r.height, size: g.width,
      stable: Math.abs(before.width - r.width) < 1 && Math.abs(before.height - r.height) < 1,
      hit: button.matches(':hover') && button.contains(document.elementFromPoint(x, y)),
      visible: g.width > 0 && g.height > 0 && style.visibility === 'visible' && +style.opacity > 0 &&
        (glyph.localName === 'svg' || style.maskImage !== 'none'),
      inset: Math.min(g.left - r.left, r.right - g.right, g.top - r.top, r.bottom - g.bottom)
    }
  }, selector)
  assert.ok(point.visible && point.hit && point.stable && point.inset >= 4.99, JSON.stringify(point))
  await page.mouse.click(point.x, point.y)
  return point
}
