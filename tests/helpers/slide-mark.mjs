import assert from 'node:assert/strict'

// 以实际视口尺寸核对高亮和按钮，每个边缘允许一个 1/64 像素布局单位的舍入。
export function checkSlideEdge(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 2 / 64, '高亮边缘 ' + actual + '，按钮边缘 ' + expected)
}

// 定位实际 CSS 过渡进度。即使 Chromium 丢帧，也可区分表面平移与两个静止按钮交叉淡化。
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
    // 元素可落在分数像素上。直接核对同一帧的四条可见边，避免整数偏移掩盖错位。
    const edges = node => {
      const { left, top, right, bottom } = node.getBoundingClientRect()
      return [left, top, right, bottom]
    }
    return {
      before,
      after: layout(),
      start,
      during,
      opacity,
      end: read(),
      markEdges: edges(mark),
      buttonEdges: edges(to),
      moving: transitions.some((t) => t.transitionProperty === 'transform'),
      selected: to.matches('[aria-pressed=true],[aria-current],[aria-selected=true]'),
      unique: row.querySelectorAll(':scope > .slide-mark').length === 1 && mark.isConnected
    }
  }, target)
  if (stable) assert.deepEqual(result.after, result.before, 'Selecting a tab moved its neighbors')
  assert.ok(result.unique && result.selected)
  assert.equal(result.opacity, '1')
  for (const [i, edge] of result.markEdges.entries()) checkSlideEdge(edge, result.buttonEdges[i])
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
