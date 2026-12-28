import assert from 'node:assert/strict'
import { sampleOverlay } from './overlay-matrix.mjs'

// 按钮填充可能半透明并叠在图片、卡片或移动的菜单高亮上。按标签正后方合成的不透明像素测量。
export async function checkHoverContrast(button) {
  await button.hover()
  const label = await button.evaluate(async (b) => {
    await Promise.all(b.getAnimations().map((a) => a.finished.catch(() => {})))
    return b.matches(':hover') && b.innerText.trim()
  })
  assert.ok(label, 'Expected visible button text on hover')
  const text = (await sampleOverlay(button)).filter((mark) => mark.kind === 'text')
  assert.ok(text.length, 'No painted label on ' + label)
  for (const mark of text) {
    assert.equal(mark.backgroundAlpha, 255, 'Expected an opaque painted background under ' + mark.label)
    assert.ok(mark.ratio >= 4.5, mark.label + ' hover contrast ' + mark.ratio.toFixed(2))
  }
}
