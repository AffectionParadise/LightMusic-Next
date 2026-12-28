import assert from 'node:assert/strict'

// 即使背景仍在移动，目标也应立即变化。同时统计各行静态填充，捕获重叠或残留高亮。
export async function pickerPreviews(menu) {
  return menu.evaluate((el) => {
    const rows = [...el.querySelectorAll('option, [role="option"]')]
    const result = rows.flatMap((row, i) =>
      getComputedStyle(row).backgroundColor !== 'rgba(0, 0, 0, 0)' ||
      row.getAnimations().some((a) => a.transitionProperty === 'background-color')
        ? [i]
        : []
    )
    for (const mark of el.querySelectorAll(':scope > .picker-highlight')) {
      const target = new DOMMatrixReadOnly(mark.style.transform)
      result.push(
        rows.findIndex(
          (row) =>
            row.offsetHeight &&
            row.offsetTop === mark.offsetTop + target.m42 &&
            row.offsetLeft === mark.offsetLeft + target.m41
        )
      )
    }
    return result
  })
}

export async function alignedPicker(menu, index, instant = false) {
  const mark = menu.locator(':scope > .picker-highlight')
  assert.equal(await mark.count(), 1)
  if (!instant) await mark.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
  const state = await mark.evaluate((el, i) => {
    const a = el.getBoundingClientRect()
    const row = el.parentElement.querySelectorAll('option, [role="option"]')[i]
    const b = row.getBoundingClientRect()
    return {
      radius: getComputedStyle(row).borderRadius,
      highlight: getComputedStyle(el).borderRadius,
      delta: Math.max(...['left', 'top', 'width', 'height'].map((k) => Math.abs(a[k] - b[k]))),
      motion: el.getAnimations().length,
      visible: getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'
    }
  }, index)
  assert.equal(state.highlight, state.radius)
  assert.ok(parseFloat(state.radius) > 0 && state.delta < 0.1 && state.visible && !state.motion, JSON.stringify(state))
  assert.deepEqual(await pickerPreviews(menu), [index])
}
