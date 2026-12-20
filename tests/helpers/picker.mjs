import assert from 'node:assert/strict'

// The destination changes immediately, even if the background is still moving.
// Also count any static row fills to catch overlapping or stale highlights.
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
    const b = el.parentElement.querySelectorAll('option, [role="option"]')[i].getBoundingClientRect()
    return {
      delta: Math.max(...['left', 'top', 'width', 'height'].map((k) => Math.abs(a[k] - b[k]))),
      motion: el.getAnimations().length,
      visible: getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'
    }
  }, index)
  assert.ok(state.delta < 1 && state.visible && !state.motion, JSON.stringify(state))
  assert.deepEqual(await pickerPreviews(menu), [index])
}
