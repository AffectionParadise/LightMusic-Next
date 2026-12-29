import { checkSurface } from './dialog-surfaces.mjs'
import { checkHoverContrast } from './hover-contrast.mjs'
import assert from 'node:assert/strict'
import { checkControls } from '../helpers/browser-ui.mjs'

// 在同一主题、设备缩放与播放会话下比较真实窗口。
function toolStyle(panel) {
  return panel.evaluate((node) => {
    const css = getComputedStyle(node)
    const track = node.querySelector('.switch-indicator')
    return {
      background: css.backgroundColor,
      foreground: css.color,
      accent: css.getPropertyValue('--accent'),
      border: css.border,
      corner: css.borderRadius,
      shadow: css.boxShadow,
      switch: [track.offsetWidth, track.offsetHeight, getComputedStyle(track, '::after').width]
    }
  })
}

export async function testTray({ app, w, send, read, snap }) {
  if (process.platform !== 'win32') return
  // 下次刷新语言时取得真实托盘，再用隔离 Electron 资料验证右击处理。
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
  await button('暂停').locator('[data-icon="pauseSolid"]').waitFor()
  await checkControls(menu, 'tray menu')
  await button('上一首').locator('[data-icon="previousSolid"]').waitFor()
  await button('下一首').locator('[data-icon="nextSolid"]').waitFor()
  await menu.waitForTimeout(320)
  assert.equal(await menu.locator('[title],svg title').count(), 0)
  assert.equal(await menu.locator('.control-hint:popover-open').count(), 0)
  const focused = (selector) => menu.locator(selector + ':focus').waitFor()
  await menu.keyboard.press('Tab')
  await focused('.tray-open')
  await menu.keyboard.press('ArrowDown')
  await focused('.tray-play')
  await menu.keyboard.press('ArrowRight')
  await focused('[aria-label="下一首"]')
  await menu.keyboard.press('ArrowLeft')
  await focused('.tray-play')
  await menu.keyboard.press('ArrowDown')
  await focused('.tray-volume input[type=range]')
  await menu.keyboard.press('Tab')
  await focused('.tray-volume .exact-readout')
  await menu.keyboard.press('Tab')
  await focused('[aria-label="迷你模式"]')
  await menu.keyboard.press('ArrowRight')
  await focused('[aria-label="音乐岛"]')
  await menu.keyboard.press('ArrowDown')
  await focused('.tray-lyrics > button')
  await menu.keyboard.press('End')
  await focused('.tray-quit')
  await menu.keyboard.press('Tab')
  await focused('.tray-open')
  await menu.keyboard.press('Shift+Tab')
  await focused('.tray-quit')
  await menu.mouse.move(10, 10)
  await button('暂停').hover()
  const hint = menu.locator('.control-hint:popover-open')
  await hint.filter({ hasText: '暂停' }).waitFor()
  assert.equal(await w.locator('.control-hint:popover-open').count(), 0)
  await button('上一首').hover()
  await hint.filter({ hasText: '上一首' }).waitFor()
  const volume=menu.getByRole('slider',{name:'音量'})
  await volume.focus()
  await menu.keyboard.press('Home')
  const percent = menu.getByRole('spinbutton', { name: '音量百分比' })
  await menu.waitForFunction(() => document.querySelector('.tray-volume output').textContent === '0%')
  assert.equal(await percent.count(), 0)
  assert.equal((await read()).prefs.volume,0)
  await button('静音').click()
  await button('取消静音').waitFor()
  assert.equal((await read()).prefs.mute,true)
  await settings({volume:0.43,mute:false})
  const readout = menu.locator('.tray-volume .exact-readout')
  await menu.waitForFunction(() => document.querySelector('.tray-volume output').textContent === '43%')
  await readout.click()
  await percent.fill('91')
  await percent.press('Escape')
  assert.equal(await readout.textContent(), '43%')
  await readout.click()
  await percent.fill('57')
  await percent.press('Enter')
  await menu.waitForFunction(()=>document.querySelector('.tray-volume input[type=range]').value==='57')
  assert.equal((await read()).prefs.volume,0.57)
  assert.ok(await volume.evaluate(el=>{
    const css=getComputedStyle(el)
    return parseFloat(css.getPropertyValue('--knob'))>=12 && Number(css.getPropertyValue('--value'))===0.57
  }))
  await menu.locator('.tray-menu').focus()
  await menu.mouse.move(5, 5)
  await menu.waitForTimeout(250)
  await snap('tray', menu)
  await checkSurface(menu, '.tray-menu')
  assert.ok(await menu.locator('.tray-menu').evaluate((el) => el.scrollHeight <= el.clientHeight))
  assert.equal(await menu.evaluate(() => window.light.initial()), undefined)
  assert.equal(await menu.evaluate(() => window.light.send({ type: 'quit' })), '无效操作')
  await menu.emulateMedia({ reducedMotion: 'no-preference' })
  await settings({ reduce: false })
  await menu.locator('main:not(.reduce)').waitFor()
  await menu.locator('.tray-menu').evaluate((node) => {
    node.addEventListener('transitionrun', (event) => {
      if (event.target === node && event.propertyName === 'transform') {
        node.dataset.motion = node.closest('.closing') ? 'close' : 'open'
      }
    })
  })
  await button('暂停').click()
  await button('播放').waitFor()
  await button('播放').locator('[data-icon="playSolid"]').waitFor()
  assert.equal((await read()).playing, false)
  await button('下一首').click()
  await menu.getByText('秋日回声').waitFor()
  await button('收藏').click()
  await button('取消收藏').waitFor()
  await menu.keyboard.press('Escape')
  await menu.locator('.tray-menu[data-motion=close]').waitFor({ state: 'attached' })
  const shown = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL().endsWith('#tray'))
        ?.isVisible()
    )
  await menu.waitForTimeout(270)
  assert.equal(await shown(), false)
  await open()
  await menu.locator('main:not(.closing) .tray-menu[data-motion=open]').waitFor()
  await menu.waitForTimeout(230)
  assert.equal(await menu.locator('.control-hint:popover-open').count(), 0)
  await menu.keyboard.press('Escape')
  await open()
  await menu.waitForTimeout(270)
  assert.equal(await shown(), true)
  await app.evaluate(({ BrowserWindow }) => {
    const windows = BrowserWindow.getAllWindows()
    const tray = windows.find((b) => b.webContents.getURL().endsWith('#tray'))
    if (tray.isFocusable()) windows.find((b) => b.webContents.getURL().endsWith('#main')).focus()
    else {
      // 检查关闭行为，避免将测试播放器带到前台。
      if (tray.getOpacity() !== 0 || tray.isAlwaysOnTop() || tray.isFocused())
        throw Error('visible test tray')
      tray.emit('blur')
    }
  })
  await menu.waitForTimeout(300)
  assert.equal(await shown(), false)
  for (const theme of ['night', 'day']) {
    await settings({ theme, followOS: false })
    await open()
    await menu.locator('main:not(.closing) .tray-menu').waitFor()
    const island = app.waitForEvent('window')
    await button('音乐岛').click()
    const strip = await island
    await strip.locator('.music-island[data-mode="strip"]').waitFor()
    assert.equal((await read()).island, true)
    const cardReady = app.waitForEvent('window')
    await strip.locator('.island-expand').click()
    const card = await cardReady
    const panelReady = app.waitForEvent('window')
    await card.locator('[data-action=position]').click()
    const panel = await panelReady
    await checkSurface(panel, '.island-position-menu')
    const panelStyle = await toolStyle(panel.locator('.island-position-menu'))
    await panel.waitForTimeout(230)
    await snap('tray-island-' + theme, panel)
    await checkHoverContrast(panel.locator('.island-moves button').first())
    await checkHoverContrast(panel.getByRole('menuitemcheckbox', { name: '卡片跟随播放条' }))
    await Promise.all([panel.waitForEvent('close'), panel.keyboard.down('Escape')])
    await card.keyboard.up('Escape')
    await open()
    await menu.locator('main:not(.closing) [aria-label="音乐岛"][aria-pressed=true]').waitFor()
    await checkSurface(menu, '.tray-menu')
    assert.deepEqual(panelStyle, await toolStyle(menu.locator('.tray-menu')))
    await menu.waitForTimeout(230)
    await snap('tray-active-' + theme, menu)
    await Promise.all([strip.waitForEvent('close'), button('音乐岛').click()])
    assert.equal((await read()).island, false)
  }
  console.log('PASS dark and light tray and island panel colors, edges and switch dimensions')
  await open()
  await menu.locator('main:not(.closing) .tray-menu').waitFor()
  const switchX = () => menu.locator('.switch-indicator').evaluate((el) => el.getBoundingClientRect().x)
  await menu.waitForTimeout(250)
  const offX = await switchX()
  await menu.locator('.switch-indicator').click()
  await menu.waitForTimeout(650)
  if (!(await shown())) await open()
  await menu.locator('main:not(.closing)').waitFor()
  await button('锁定桌面歌词').click()
  await button('解锁桌面歌词').waitFor()
  assert.equal((await read()).prefs.lock, true)
  await menu.waitForTimeout(300)
  assert.equal(await shown(), true)
  assert.ok(Math.abs(await switchX() - offX) <= 1)
  await menu.mouse.move(5, 5)
  await menu.waitForTimeout(200)
  await snap('tray-light', menu)
  await button('移回桌面歌词').click()
  assert.equal((await read()).desktop, true)
  await button('解锁桌面歌词').click()
  await button('桌面歌词').click()
  await menu.keyboard.press('Home')
  await menu.keyboard.press('End')
  assert.equal(await menu.evaluate(() => document.activeElement.textContent), '退出 LightMusic')
  const before=await read()
  const next=before.queue.find(row=>row.key===before.queueView.next)
  assert.ok(next)
  assert.ok((await button('播放队列').getAttribute('data-tip')).includes(before.tracks[next.id].title))
  await button('播放队列').click()
  await w.locator('.queue-panel').waitFor()
  assert.equal((await read()).session,before.session)
  await w.keyboard.press('Escape')
  await w.locator('.queue-panel').waitFor({state:'hidden'})
  await menu.waitForTimeout(260)
  assert.equal(await shown(),false)
  await open()
  await menu.locator('main:not(.closing)').waitFor()
  await button('设置').click()
  await w.locator('.settings.backdrop').waitFor()
  await w.waitForTimeout(300)
  assert.equal(await shown(), false)
  console.log('PASS tray menu, isolated IPC, playback, favorites, desktop lock, navigation and dismiss')
  // 验证真实托盘的极端情况，不改用户任务或下载媒体。上方播放与音量检查走真实 IPC。
  await w.keyboard.press('Escape')
  await open()
  await menu.locator('main:not(.closing)').waitFor()
  const sample = {
    en: true, reduce: false, wallpaperMode: true, desktop: true, locked: true,
    mini: true, island: true, volume: 1, mute: false, playing: false, liked: true, available: true,
    cardMaterial: 'aurora',
    cardTint: 2,
    track: {
      id: 'long', session: 1, title: 'Evening light in the mountains '.repeat(4),
      artist: 'Long artist name '.repeat(7),
      by: [{ name: 'Long artist name '.repeat(7), person: 'artist', direct: false }]
    },
    background: '#1a2530', foreground: '#f0f5ff', accent: '#85b6ff'
  }
  const display = async (patch, width = 368, height = 436) => {
    await app.evaluate(({ BrowserWindow }, { state, width, height }) => {
      const win = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().endsWith('#tray'))
      win.setContentSize(width, height)
      win.webContents.send('tray-view', state)
    }, { state: { ...sample, ...patch }, width, height })
    await menu.locator('main[lang="en"]').waitFor()
    await menu.waitForFunction((width) => Math.abs(innerWidth - width) < 2, width)
  }
  const layout = () => menu.locator('.tray-body').evaluate((body) => ({
    scroll: body.scrollHeight - body.clientHeight,
    overflow: [body, ...body.querySelectorAll('button, .tray-downloads, .tray-controls, .tray-volume')].some(
      (el) => el.scrollWidth > el.clientWidth + 1
    ),
    bottom: document.querySelector('.tray-bottom').getBoundingClientRect().top
  }))
  // 缺少可点击的歌手信息时，封面旁保留普通署名。
  await display({ corners: 'small', track: { id: 'plain', title: 'No links', artist: 'Plain credit' } })
  await menu.locator('main.corners-small .tray-byline', { hasText: 'Plain credit' }).waitFor()
  await display({})
  assert.equal(await menu.locator('main').getAttribute('data-card-material'), 'aurora')
  assert.equal(await menu.locator('main').getAttribute('data-card-tint'), '2')
  await menu.waitForTimeout(300)
  const initial = await layout()
  await display({ downloadActive: 12, downloadPaused: 3 })
  await button('Pause all downloads').waitFor()
  await button('Resume all downloads').waitFor()
  await menu.waitForTimeout(300)
  const full = await layout()
  assert.equal(full.overflow, false)
  assert.ok(full.scroll <= 1)
  assert.ok(Math.abs(initial.bottom - full.bottom) <= 1)
  await snap('tray-downloads', menu)
  await display({ downloadActive: 12, downloadPaused: 3, reduce: true }, 300, 332)
  await menu.locator('main.reduce').waitFor()
  assert.equal((await layout()).overflow, false)
  assert.equal(await menu.locator('main').evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  await button('Resume all downloads').focus()
  await menu.waitForFunction(() => document.querySelector('.tray-body').scrollTop > 0)
  assert.ok(await button('Resume all downloads').evaluate((el) => {
    const r = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
  }))
  await snap('tray-compact', menu)
  // 限制工作区后定时器与下载可以同时出现。只检查命中区域，不执行账号和下载命令。
  for (const [width, height] of [[280, 290], [240, 220], [184, 218]]) {
    await display({
      reduce: true, miniLocked: true, mainTop: true,
      sleep: { sleepId: 1, waitingKey: 'end', quitAfter: true },
      downloadActive: 12456, downloadPaused: 3412
    }, width, height)
    await button('Cancel timer').waitFor()
    const clipped = await menu.locator('.tray-menu').evaluate(panel => {
      const errors = []
      for (const el of panel.querySelectorAll('.tray-controls button, .tray-tool, .tray-lyrics > button, .tray-bottom button')) {
        el.focus()
        const box = el.closest('.tray-body, .tray-menu').getBoundingClientRect()
        const r = el.getBoundingClientRect()
        if (document.activeElement !== el || r.left < box.left - 1 || r.right > box.right + 1 ||
            r.top < box.top - 1 || r.bottom > box.bottom + 1 ||
            el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 ||
            !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
          errors.push(el.getAttribute('aria-label') || el.textContent)
      }
      for (const row of panel.querySelectorAll('.tray-bottom, .tray-downloads, .tray-modes'))
        if (row.scrollHeight > row.clientHeight + 1 || row.scrollWidth > row.clientWidth + 1)
          errors.push(row.className)
      return errors
    })
    assert.deepEqual(clipped, [], 'tray controls at ' + width + ' DIP')
    await button('Resume all downloads').focus()
  }
  await display({ track: undefined, desktop: false, available: false, liked: false, wallpaperMode: undefined })
  await menu.getByText('Nothing playing').waitFor()
  assert.equal(await button('Play').isDisabled(), true)
  assert.equal(await button('Previous').isDisabled(), true)
  assert.equal(await button('Next').isDisabled(), true)
  assert.equal(await button('Like').isDisabled(), true)
  assert.equal(await button('Live wallpaper').count(), 0)
  await menu.locator('.tray-jobs').waitFor({ state: 'detached' })
  await menu.waitForTimeout(280)
  await snap('tray-empty', menu)
  await focused('.tray-menu')
  await button('Open LightMusic').click()
  await menu.waitForTimeout(250)
  assert.equal(await shown(), false)
  console.log('PASS English, empty library, compact scrolling, long titles and simultaneous downloads')
}
