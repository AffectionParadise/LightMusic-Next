// 人工授权结束后保留同一会话及渲染时钟，剩余只读检查不再占用桌面。
export async function continueInBackground(app, page) {
  if (process.env.LIGHTMUSIC_TEST_WINDOWS === 'visible') return
  const handle = await app.browserWindow(page)
  try {
    await handle.evaluate(win => {
      win.webContents.setBackgroundThrottling(false)
      win.setIgnoreMouseEvents(true)
      win.setFocusable(false)
      if (win.isAlwaysOnTop()) win.setAlwaysOnTop(false)
      if (process.platform !== 'darwin') win.setSkipTaskbar(true)
      if (process.platform === 'linux') win.hide()
      else win.setOpacity(0)
    })
  } finally {
    await handle.dispose()
  }
}
