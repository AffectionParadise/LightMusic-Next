import assert from 'node:assert/strict'

// Re-use actual windows. Electron creates one instance of each per profile.
export async function testOverlayWindows({ app, w, send, read, click, set, modes, audit }) {
  const $ = (selector) => w.locator(selector).first()
  const escape = async (selector) => {
    await w.keyboard.press('Escape')
    await $(selector).waitFor({ state: 'hidden' })
  }
  await app.evaluate(({ ipcMain, Tray }) => {
    // Same local search fixture as menu-motion. No remote suggestions.
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind) => ({
      items: [],
      songs: [],
      notes: kind === 'suggest' ? ['晨光', '晨光合唱团', '晨光序曲'] : []
    }))
    if (process.platform !== 'win32') return
    const original = Tray.prototype.setToolTip
    Tray.prototype.setToolTip = function (tip) {
      globalThis.testTray = this
      Tray.prototype.setToolTip = original
      return original.call(this, tip)
    }
  })
  await set({ language: 'en' })
  await set({ language: 'zh', suggest: true, deskMode: 'next', deskSize: 42, deskSimulate: true })
  let tray
  for await (const mode of modes()) {
    const shot = (name, selector, page) => audit(mode + '-' + name, selector, page)
    await $('.playlist-nav').click({ button: 'right' })
    await shot('playlist', '.popup-menu')
    await escape('.popup-menu')
    await click('播放历史')
    await $('.hist-row').click({ button: 'right' })
    await shot('history-menu', '.popup-menu')
    await w.getByRole('menuitem', { name: '收听详情' }).click()
    await shot('history-detail', '.hist-detail')
    await click('关闭详情')
    await click('听歌报告')
    await $('.report-date').click()
    await shot('date', 'dialog.date-picker[open]')
    await escape('dialog.date-picker[open]')
    await click('搜索')
    const picker = $('.source-picker select')
    await picker.click()
    await shot('sources', '.source-picker select:open')
    await escape('select:open')
    await picker.selectOption('NC')
    const field = $('.search-field input')
    await field.fill('晨光')
    await shot('suggest', '.lookup-tips')
    await field.fill('')
    await click('本地音乐')
    if (process.platform !== 'win32') continue
    const next = tray ? Promise.resolve(tray) : app.waitForEvent('window')
    await app.evaluate(() => globalThis.testTray.emit('right-click', {}))
    tray = await next
    await tray.waitForURL(/#tray$/)
    tray.setDefaultTimeout(6000)
    await shot('tray', 'main:not(.closing) .tray-menu', tray)
    const play = tray.getByRole('button', { name: (await read()).playing ? '暂停' : '播放', exact: true })
    await tray.mouse.move(20, 20)
    await play.hover()
    await shot('tray-tip', '.control-hint:popover-open', tray)
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL().endsWith('#tray'))
        .emit('blur')
    )
    await w.waitForTimeout(290)
  }
  await send({ type: 'seek', session: (await read()).session, time: 10.75 })
  const desktop = app.waitForEvent('window')
  await send({ type: 'desktop' })
  const desk = await desktop
  desk.setDefaultTimeout(6000)
  for await (const mode of modes()) {
    // Setting a wallpaper can take focus away from the shaped window. Enter
    // after the theme change and follow the controls into the expanded strip.
    await desk.locator('.desk-reading').hover()
    await desk.locator('.desktop.editing').waitFor()
    await desk.locator('[data-tip="显示选项"]').click()
    await desk.locator('.desk-choices').hover()
    await audit(mode + '-desk', '.editing .desk-bar', desk)
    await audit(mode + '-desk-options', '.editing .desk-choices', desk)
    await desk.keyboard.press('Escape')
    await desk.locator('.desk-choices').waitFor({ state: 'hidden' })
  }
  await send({ type: 'desktop' })
  const created = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await created
  mini.setDefaultTimeout(6000)
  await mini.getByRole('button', { name: '更多操作' }).click()
  const tabs = mini.getByRole('tab')
  await tabs.first().waitFor()
  assert.ok((await tabs.count()) > 1)
  for await (const mode of modes(mini)) {
    for (let i = 0; i < (await tabs.count()); ++i) {
      await tabs.nth(i).click()
      await audit(mode + '-mini-' + i, '.mini-drawer', mini)
    }
  }
}
