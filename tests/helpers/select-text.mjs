import assert from 'node:assert/strict'

// Exercise the native copy event without writing to the user's clipboard.
export async function dragAndCopy(w, target, expected) {
  await target.scrollIntoViewIfNeeded()
  const { x, y, end } = await target.evaluate((el, text) => {
    const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()
    const range = document.createRange()
    range.setStart(node, 0)
    range.setEnd(node, text.length)
    const rect = range.getBoundingClientRect()
    return { x: rect.left + 1, y: rect.top + rect.height / 2, end: rect.right - 1 }
  }, expected)
  await w.mouse.move(x, y)
  await w.mouse.down()
  await w.mouse.move(end, y, { steps: 8 })
  await w.mouse.up()
  assert.equal(await w.evaluate(() => String(getSelection())), expected)
  await w.evaluate(() => {
    window.selectedCopy = null
    document.addEventListener(
      'copy',
      (e) => {
        e.preventDefault()
        window.selectedCopy = String(getSelection())
      },
      { once: true }
    )
  })
  await w.keyboard.press('Control+c')
  assert.equal(await w.evaluate(() => window.selectedCopy), expected)
  await w.evaluate(() => getSelection().removeAllRanges())
}
