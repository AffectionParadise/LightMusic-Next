import assert from 'node:assert/strict'

// Check the rendered foreground and opaque fill in Chromium, including OKLCH studio colors.
export async function checkHoverContrast(button) {
  await button.hover()
  const { label, ratio } = await button.evaluate(async (b) => {
    await Promise.all(b.getAnimations().map((a) => a.finished.catch(() => {})))
    const style = getComputedStyle(b)
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const luminance = (color) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b, alpha] = ctx.getImageData(0, 0, 1, 1).data
      if (alpha !== 255) throw Error('Expected an opaque button color: ' + color)
      const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255)
    }
    const ink = luminance(style.color)
    const fill = luminance(style.backgroundColor)
    return {
      label: b.matches(':hover') && b.innerText.trim(),
      ratio: (Math.max(ink, fill) + 0.05) / (Math.min(ink, fill) + 0.05)
    }
  })
  assert.ok(label, 'Expected visible button text on hover')
  assert.ok(ratio >= 4.5, label + ' hover contrast ' + ratio.toFixed(2))
}
