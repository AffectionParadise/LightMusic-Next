import assert from 'node:assert/strict'

export async function checkListBox(locator, state) {
  const result = await locator.evaluate((input) => {
    const target = input.getBoundingClientRect()
    const face = input.nextElementSibling
    const mark = face.getBoundingClientRect()
    const glyph = face.querySelector('svg')
    return {
      appearance: getComputedStyle(input).appearance,
      square: target.width === target.height && target.width >= 28,
      centered:
        Math.abs(mark.x + mark.width / 2 - target.x - target.width / 2) < 1 &&
        Math.abs(mark.y + mark.height / 2 - target.y - target.height / 2) < 1,
      size: [face.offsetWidth, face.offsetHeight],
      state: input.indeterminate ? 'mixed' : input.checked ? 'checked' : 'empty',
      glyph: glyph?.classList.contains('lucide-minus') ? 'mixed' : glyph ? 'checked' : 'empty',
      visible: !glyph || glyph.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    }
  })
  assert.deepEqual(result, {
    appearance: 'none',
    square: true,
    centered: true,
    size: [18, 18],
    state,
    glyph: state,
    visible: true
  })
}
