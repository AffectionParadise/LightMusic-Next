import assert from 'node:assert/strict'

// Playwright mouse events go straight to Chromium. Windows can still turn a
// click into a window drag even when elementFromPoint returns the button.
export async function checkPlayerTitlebar(app, page) {
  if (process.platform !== 'win32') return
  const { default: koffi } = await import('koffi')
  const user = koffi.load('user32.dll')
  const context = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
  const map = user.func('bool __stdcall ClientToScreen(uintptr_t, void *)')
  const hit = user.func('intptr_t __stdcall SendMessageW(uintptr_t, uint32_t, uintptr_t, intptr_t)')
  const win = await app.browserWindow(page)
  const hwnd = await win.evaluate((w) => {
    const handle = w.getNativeWindowHandle()
    return String(handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE())
  })
  const { ratio, y, button, gaps } = await page.locator('header .collapse').evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished))
    // Allow the renderer to publish its updated drag regions to the native window.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const rect = el.getBoundingClientRect()
    const drag = el.parentElement.querySelector('.title-drag').getBoundingClientRect()
    return {
      ratio: devicePixelRatio,
      y: rect.top + rect.height / 2,
      button: [0.2, 0.5, 0.8].map((fraction) => rect.left + rect.width * fraction),
      gaps: [
        [drag.left, Math.min(drag.right, rect.left)],
        [Math.max(drag.left, rect.right), drag.right]
      ].filter(([a, b]) => b - a > 8).map(([a, b]) => (a + b) / 2)
    }
  })
  const previous = context(-4n)
  try {
    const origin = Buffer.alloc(8)
    assert.ok(map(BigInt(hwnd), origin))
    const row = origin.readInt32LE(4) + Math.round(y * ratio)
    const at = (x) => {
      const column = origin.readInt32LE(0) + Math.round(x * ratio)
      return Number(hit(BigInt(hwnd), 0x84, 0, (row << 16) | (column & 0xffff))) // WM_NCHITTEST
    }
    assert.deepEqual(button.map(at), [1, 1, 1], 'Return button must receive mouse input (HTCLIENT)')
    assert.ok(gaps.length)
    for (const x of gaps) assert.equal(at(x), 2, 'Blank title bar must still drag (HTCAPTION)')
  } finally {
    context(previous)
  }
}
