import assert from 'node:assert/strict'

// Seek the actual CSS transitions. This distinguishes a translating surface from
// two stationary buttons cross-fading, even when Chromium drops rendered frames.
export async function checkSlide(group, target, { animated = true, stable = false } = {}) {
  const result = await group.evaluate(async (row, selector) => {
    const mark = row.querySelector(':scope > .slide-mark')
    const to = row.querySelector(selector)
    const layout = () =>
      [...row.querySelectorAll(':scope > button')].map((b) => [
        b.offsetLeft,
        b.offsetTop,
        b.offsetWidth,
        b.offsetHeight
      ])
    const read = () => {
      const style = getComputedStyle(mark)
      const transform = new DOMMatrix(style.transform)
      return [transform.e, transform.f, parseFloat(style.width), parseFloat(style.height)]
    }
    const before = layout()
    const start = read()
    to.click()
    await new Promise(requestAnimationFrame)
    const transitions = mark.getAnimations()
    for (const t of transitions) t.currentTime = t.effect.getTiming().duration / 3
    const during = read()
    const opacity = getComputedStyle(mark).opacity
    for (const t of transitions) t.finish()
    return {
      before,
      after: layout(),
      start,
      during,
      opacity,
      end: read(),
      expected: [to.offsetLeft, to.offsetTop, to.offsetWidth, to.offsetHeight],
      moving: transitions.some((t) => t.transitionProperty === 'transform'),
      selected: to.matches('[aria-pressed=true],[aria-current],[aria-selected=true]'),
      unique: row.querySelectorAll(':scope > .slide-mark').length === 1 && mark.isConnected
    }
  }, target)
  if (stable) assert.deepEqual(result.after, result.before, 'Selecting a tab moved its neighbors')
  assert.ok(result.unique && result.selected)
  assert.equal(result.opacity, '1')
  assert.deepEqual(result.end, result.expected)
  assert.equal(result.moving, animated)
  if (animated) {
    assert.notDeepEqual(result.start.slice(0, 2), result.end.slice(0, 2))
    for (const [i, start] of result.start.entries()) {
      const end = result.end[i]
      if (Math.abs(start - end) < 1) continue
      const fraction = (result.during[i] - start) / (end - start)
      assert.ok(fraction > 0 && fraction < 1, JSON.stringify(result))
    }
  } else assert.deepEqual(result.during, result.end)
}
