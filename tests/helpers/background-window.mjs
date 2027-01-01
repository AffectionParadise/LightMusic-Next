// CI 也可能由本地终端设置。Windows 无需前台窗口就能验证绘制，保留 Metal 与 Linux 虚拟桌面的显示条件。
export function graphicsTestWindows(platform = process.platform, env = process.env) {
  const mode = env.LIGHTMUSIC_TEST_WINDOWS
  if (mode === 'hidden' || mode === 'visible') return mode
  return platform === 'darwin' || (platform === 'linux' && env.CI) ? 'visible' : 'hidden'
}

// 人工授权结束后保留同一会话及渲染时钟，剩余只读检查不再占用桌面。
export async function continueInBackground(app, page) {
  if (process.env.LIGHTMUSIC_TEST_WINDOWS === 'visible') return
  const handle = await app.browserWindow(page)
  try {
    await handle.evaluate(win => {
      win.webContents.setBackgroundThrottling(false)
      win.setIgnoreMouseEvents(true)
      if (win.isFocusable()) win.setFocusable(false)
      if (win.isAlwaysOnTop()) win.setAlwaysOnTop(false)
      if (process.platform !== 'darwin') win.setSkipTaskbar(true)
      if (process.platform === 'linux') win.hide()
      else win.setOpacity(0)
    })
  } finally {
    await handle.dispose()
  }
}
