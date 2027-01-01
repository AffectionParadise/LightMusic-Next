export async function waitForMiniReady(app, w, page, frameOrigin) {
  // 原生滑动结束前条带已挂载。即使调用 locator.hover()，窗口移动也可能让真实指针离开目标。
  const main = await app.browserWindow(w)
  await main.evaluate(async (win) => {
    if (!win.isVisible()) return
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Mini window did not take over')), 4500)
      win.once('hide', () => {
        clearTimeout(timer)
        resolve()
      })
    })
  })
  const miniWindow = await app.browserWindow(page)
  const content = await miniWindow.evaluate((win) => {
    if (!win.isVisible()) throw Error('Mini player is not visible')
    return win.getContentBounds()
  })
  // Windows 不透明兼容窗的 screenX 包含原生缩放边距，桌面像素测试按 HWND 外框换算。
  const position = frameOrigin ? await frameOrigin(miniWindow) : content
  // 隐藏事件早于最终移动和透明度 IPC。等渲染进程在与原生窗口一致的屏幕位置绘制。
  await page.waitForFunction(
    ({ x, y }) => Math.abs(screenX - x) <= 1 && Math.abs(screenY - y) <= 1 &&
      getComputedStyle(document.documentElement).opacity === '1',
    position
  )
}
