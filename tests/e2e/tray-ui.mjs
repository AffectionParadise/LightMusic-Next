import assert from 'node:assert/strict'

export async function testTray({ app, w, send, read, snap }) {
  if (process.platform !== 'win32') return
  // Capture the real tray on the next language refresh, then exercise its
  // right-click handler with an isolated Electron profile.
  await app.evaluate(({ Tray }) => {
    const original = Tray.prototype.setToolTip
    Tray.prototype.setToolTip = function (tip) {
      globalThis.testTray = this
      Tray.prototype.setToolTip = original
      return original.call(this, tip)
    }
  })
  const settings = (patch) => send({ type: 'settings', patch })
  await settings({ language: 'en' })
  await settings({ language: 'zh' })
  const open = () => app.evaluate(() => globalThis.testTray.emit('right-click', {}))
  const window = app.waitForEvent('window', { timeout: 6000 })
  await open()
  const menu = await window
  menu.setDefaultTimeout(6000)
  await menu.waitForURL(/#tray$/)
  const button = (name) => menu.getByRole('button', { name, exact: true })
  await button('暂停').waitFor()
  await menu.waitForTimeout(320)
  const volume=menu.getByRole('slider',{name:'音量'})
  await volume.focus()
  await menu.keyboard.press('Home')
  await menu.waitForFunction(()=>document.querySelector('.tray-volume output').textContent==='0%')
  assert.equal((await read()).prefs.volume,0)
  await button('静音').click()
  await button('取消静音').waitFor()
  assert.equal((await read()).prefs.mute,true)
  await settings({volume:0.43,mute:false})
  await menu.waitForFunction(()=>document.querySelector('.tray-volume output').textContent==='43%')
  await snap('tray', menu)
  assert.ok(await menu.locator('.tray-menu').evaluate((el) => el.scrollHeight <= el.clientHeight))
  assert.equal(await menu.evaluate(() => window.light.initial()), undefined)
  assert.equal(await menu.evaluate(() => window.light.send({ type: 'quit' })), '无效操作')
  await button('暂停').click()
  await button('播放').waitFor()
  assert.equal((await read()).playing, false)
  await button('下一首').click()
  await menu.getByText('秋日回声').waitFor()
  await button('收藏').click()
  await button('取消收藏').waitFor()
  await menu.keyboard.press('Escape')
  const shown = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL().endsWith('#tray'))
        ?.isVisible()
    )
  await menu.waitForTimeout(270)
  assert.equal(await shown(), false)
  await open()
  await menu.locator('main:not(.closing)').waitFor()
  await menu.keyboard.press('Escape')
  await open()
  await menu.waitForTimeout(270)
  assert.equal(await shown(), true)
  await app.evaluate(({ BrowserWindow }) => {
    const windows = BrowserWindow.getAllWindows()
    const tray = windows.find((b) => b.webContents.getURL().endsWith('#tray'))
    if (tray.isFocusable()) windows.find((b) => b.webContents.getURL().endsWith('#main')).focus()
    else {
      // Exercise dismissal without bringing the test player to the front.
      if (tray.getOpacity() !== 0 || tray.isAlwaysOnTop() || tray.isFocused())
        throw Error('visible test tray')
      tray.emit('blur')
    }
  })
  await menu.waitForTimeout(300)
  assert.equal(await shown(), false)
  await settings({ theme: 'day', followOS: false })
  await open()
  await menu.locator('main:not(.closing) .tray-menu').waitFor()
  await button('桌面歌词').click()
  await menu.waitForTimeout(650)
  if (!(await shown())) await open()
  await menu.locator('main:not(.closing)').waitFor()
  await button('锁定桌面歌词').click()
  await button('解锁桌面歌词').waitFor()
  assert.equal((await read()).prefs.lock, true)
  await menu.waitForTimeout(300)
  assert.equal(await shown(), true)
  await snap('tray-light', menu)
  await button('解锁桌面歌词').click()
  await button('桌面歌词').click()
  await menu.keyboard.press('Home')
  await menu.keyboard.press('End')
  assert.equal(await menu.evaluate(() => document.activeElement.textContent), '退出 LightMusic')
  await button('设置').click()
  await w.locator('.settings.backdrop').waitFor()
  await w.waitForTimeout(300)
  assert.equal(await shown(), false)
  console.log('PASS tray menu, isolated IPC, playback, favorites, desktop lock, navigation and dismiss')
}
