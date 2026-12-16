import assert from 'node:assert/strict'
async function checkPlayerSwitch(app, w, player, send, read) {
  await player.evaluate(() => {
    window.switchSizes = []
    window.recordSize = () => window.switchSizes.push([innerWidth, innerHeight])
    window.recordSize()
    window.addEventListener('resize', window.recordSize)
  })
  await w.evaluate(() => {
    const main = document.querySelector('main')
    window.offsets = []
    window.watchOffset = new MutationObserver(() => {
      if (main.style.translate) window.offsets.push(main.style.translate)
    })
    window.watchOffset.observe(main, { attributes: true, attributeFilter: ['style'] })
  })
  await app.evaluate(({ BrowserWindow }) => {
    const mini = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#mini'))
    globalThis.playerFrames = []
    globalThis.recordPlayer = setInterval(() => {
      if (mini.isVisible()) globalThis.playerFrames.push(mini.getBounds().y)
    }, 10)
  })
  const current = () =>
    app.evaluate(({ BrowserWindow }) => {
      const get = (role) => {
        const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#' + role))
        return { bounds: win.getBounds(), visible: win.isVisible(), opacity: win.getOpacity() }
      }
      return { main: get('main'), mini: get('mini'), frames: globalThis.playerFrames.splice(0) }
    })
  const before = await current()
  for (const type of ['main', 'mini']) {
    await send({ type })
    await w.waitForTimeout(360)
    const { main, mini, frames } = await current()
    const offsets = await w.evaluate(() => window.offsets.splice(0))
    assert.ok(new Set(frames).size >= 3, 'mini Y: ' + frames)
    const direction = type === 'main' ? 1 : -1
    assert.ok(
      frames.every((y, i) => !i || (y - frames[i - 1]) * direction >= 0),
      'unexpected reversal: ' + frames
    )
    assert.ok(new Set(offsets).size >= 3, 'main displacement: ' + offsets)
    assert.deepEqual(main, { ...before.main, visible: type === 'main' })
    assert.deepEqual(mini, { ...before.mini, visible: type === 'mini' })
  }
  await send({ type: 'main' })
  await w.waitForTimeout(80)
  await send({ type: 'mini' })
  await w.waitForTimeout(350)
  const reversed = await current()
  assert.deepEqual(reversed.main, before.main)
  assert.deepEqual(reversed.mini, before.mini)
  assert.equal((await read()).prefs.miniPosition, 513)
  await send({ type: 'settings', patch: { reduce: true } })
  await w.evaluate(() => window.offsets.splice(0))
  for (const type of ['main', 'mini']) {
    await send({ type })
    const { main, mini } = await current()
    assert.deepEqual(main, { ...before.main, visible: type === 'main' })
    assert.deepEqual(mini, { ...before.mini, visible: type === 'mini' })
  }
  assert.deepEqual(await w.evaluate(() => window.offsets), [])
  const sizes = await player.evaluate(() => {
    window.removeEventListener('resize', window.recordSize)
    window.recordSize()
    return window.switchSizes
  })
  assert.equal(new Set(sizes.map(String)).size, 1, 'mini changed size: ' + sizes)
  await send({ type: 'settings', patch: { reduce: false } })
  await w.evaluate(() => window.watchOffset.disconnect())
  await app.evaluate(() => clearInterval(globalThis.recordPlayer))
}
export async function testMini({ app, w, send, read, snap, click }) {
  const set = (patch) => send({ type: 'settings', patch })
  await click('暂停')
  await click('设置')
  await w.locator('.pref-grid nav button').nth(2).click()
  await w.getByRole('group', { name: '系统背景材质' }).getByRole('button', { name: 'Acrylic' }).click()
  const tint = w.getByRole('slider', { name: '材质底色浓度' })
  await tint.press('End')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.glassTint === 800)
  await w.locator('.material-note button').click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.glassTint === 125)
  await w.waitForTimeout(220)
  await snap('material', w)
  await w.keyboard.press('Escape')
  // Odd widths and offsets expose a DIP round-trip at 125% scaling.
  await set({ material: 'none', miniEdge: 'top', miniHide: false, miniWidth: 461, miniPosition: 513 })
  const created = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await created
  mini.setDefaultTimeout(4500)
  const errors = []
  mini.on('pageerror', (e) => errors.push(e.message))
  const select = (name) => mini.getByRole('tab', { name }).click()
  const btn = (name) => mini.getByRole('button', { name, exact: true }).click()
  const shot = async (name) => {
    await mini.waitForTimeout(350)
    await snap('mini-' + name, mini)
    assert.ok(await mini.locator('.mini-strip').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await mini.locator('.mini-strip').waitFor()
  await shot('strip')
  await checkPlayerSwitch(app, w, mini, send, read)
  const base = await mini.evaluate(() => innerHeight)
  await mini.evaluate(() => {
    window.sizes = []
    window.measure = () => {
      const play = document.querySelector('.mini-strip .play').getBoundingClientRect()
      const action = document.querySelector('.mini-actions button:nth-child(2)')?.getBoundingClientRect()
      return [innerWidth, screenX + play.x, screenY + play.y, action?.x, action?.y]
    }
    window.framesSeen = [window.measure()]
    window.addEventListener('resize', () => {
      window.sizes.push(innerHeight)
      window.framesSeen?.push(window.measure())
    })
  })
  await btn('更多操作')
  await shot('tools')
  assert.equal(await mini.getByText('歌词样式').count(), 0)
  const sizes = await mini.evaluate(() => window.sizes)
  assert.ok(
    sizes.some((h) => h > base && h < sizes.at(-1)),
    JSON.stringify(sizes)
  )
  assert.ok(
    sizes.every((height, i) => !i || height >= sizes[i - 1]),
    'opening should never reverse'
  )
  const frames = await mini.evaluate(() => [...window.framesSeen, window.measure()])
  for (const [i, name] of ['width', 'play X', 'play Y', 'menu X', 'menu Y'].entries()) {
    const values = frames.map((row) => row[i]).filter(Number.isFinite)
    assert.ok(
      values.length > 1 && Math.max(...values) - Math.min(...values) < 0.1,
      name + ' moved: ' + values
    )
  }
  // Interrupt both directions before the 200 ms transition completes.
  await mini.evaluate(async () => {
    for (const panel of [null, 'tools', null, 'tools']) {
      await window.light.send({ type: 'miniMenu', panel })
      await new Promise((resolve) => setTimeout(resolve, 70))
    }
  })
  await mini.waitForTimeout(250)
  const settled = await mini.evaluate(() => {
    const stable = window.framesSeen.every((row) => row[0] === innerWidth && row[1] === window.measure()[1])
    window.framesSeen = null
    return stable && document.querySelector('.mini-drawer')?.closest('[inert]') === null
  })
  assert.ok(settled, 'interrupted motion must preserve width and reopen the menu')
  assert.equal(await mini.evaluate(() => innerHeight), sizes.at(-1))
  await select('歌词')
  await mini.getByRole('button', { name: '歌词样式' }).waitFor()
  await shot('lyrics')
  assert.ok(await mini.locator('.mini-page').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
  await select('播放')
  await shot('speed')
  await btn('1.25×')
  assert.equal((await read()).prefs.speed, 1.25)
  await mini.getByRole('tab', { name: '播放' }).focus()
  await mini.keyboard.press('ArrowRight')
  await mini.getByRole('switch', { name: '窗口置顶' }).waitFor()
  await shot('window')
  assert.ok(await mini.locator('.mini-page').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
  await btn('340')
  await shot('compact')
  await btn('底部')
  await shot('bottom')
  assert.ok(await mini.locator('.mini').evaluate((el) => el.classList.contains('above')))
  await mini.keyboard.press('Escape')
  await shot('narrow')
  assert.ok(Math.abs((await mini.evaluate(() => innerHeight)) - base) <= 2)
  await btn('播放队列')
  await mini.locator('.mini-list [data-quality="sq"] img:visible').first().waitFor()
  await shot('queue')
  const expected = (await read()).queue[1].key
  await mini.locator('.mini-list button').first().focus()
  await mini.keyboard.press('ArrowDown')
  await mini.keyboard.press('Enter')
  await w.waitForFunction(async (key) => (await window.light.initial()).current === key, expected)
  await set({ theme: 'day', miniWidth: 640, language: 'en', miniEdge: 'bottom' })
  await shot('wide')
  await mini.locator('.song').click({ button: 'right' })
  await shot('light')
  await select('Window')
  await shot('wide-window')
  await set({ reduce: true })
  await mini.evaluate(() => (window.sizes = []))
  await mini.keyboard.press('Escape')
  await mini.waitForTimeout(260)
  assert.ok((await mini.evaluate(() => window.sizes)).every((h) => Math.abs(h - base) <= 2))
  await btn('More actions')
  await shot('actions')
  await btn('Track details')
  await w.locator('[role=dialog]').first().waitFor()
  assert.equal((await read()).mini, false)
  assert.deepEqual(errors, [])
  console.log('PASS material tint, mini player, docking, menus, motion, keyboard, queue, details')
}
