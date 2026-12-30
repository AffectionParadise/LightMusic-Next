// 从迷你播放器的导出入口进设置。只挂起文件选择，导出状态及舞台消息沿用真实通道。
export async function cancelMovieExport(app, w, during, after) {
  await app.evaluate(({ BrowserWindow, dialog }) => {
    const main = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('index.html'))
    const original = dialog.showSaveDialog
    // 舞台可能先回报导出状态。提前保留取消结果，直到导出收到它之后再恢复文件选择器。
    const choice = Promise.withResolvers()
    dialog.showSaveDialog = () => choice.promise
    globalThis.finishMovieDialog = (restore = false) => {
      choice.resolve({ canceled: true })
      if (!restore) return
      dialog.showSaveDialog = original
      delete globalThis.finishMovieDialog
    }
    main.webContents.send('track-tool', 'settings:lyrics:movie')
  })
  try {
    const panel = w.locator('.lyric-movie')
    await panel.getByRole('button', { name: '导出透明视频', exact: true }).click()
    await during()
    await app.evaluate(() => globalThis.finishMovieDialog())
    await panel.locator('.movie-actions [role=status]').filter({ hasText: '已取消' }).waitFor()
    await after()
    await w.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })
  } finally {
    await app.evaluate(() => globalThis.finishMovieDialog?.(true))
  }
}
