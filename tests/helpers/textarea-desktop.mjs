import assert from 'node:assert/strict'

// Use the production main window in a disposable profile. Only this Electron
// process receives synthetic monitor and power notifications.
export async function checkTextareaDesktop({ app, page, win, field, check, grab, frames, resize, sample }) {
  const displays = await app.evaluate(({ screen }) => {
    const primary = screen.getPrimaryDisplay()
    return [primary, ...screen.getAllDisplays().filter(d => d.id !== primary.id)]
      .map(({ id, workArea, scaleFactor }) => ({ id, workArea, scaleFactor }))
  })
  console.log('Native displays', displays)
  const other = displays.find(d => d.scaleFactor !== displays[0].scaleFactor)
  if (process.argv.includes('--require-cross-screen')) {
    assert.ok(other, 'Two extended displays with different scale factors are required')
  }
  const center = async () => {
    await field.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await frames()
    return check()
  }
  function stable(actual, expected) {
    for (const key of ['y', 'height', 'inner']) {
      assert.ok(Math.abs(actual[key] - expected[key]) < 2, key + ': ' + JSON.stringify({ actual, expected }))
    }
  }
  const moveTo = async ({ workArea, id, scaleFactor }) => {
    const { x, y, width, height } = await win.evaluate(b => b.getBounds())
    const dx = workArea.x + (workArea.width - width) / 2 - x
    const dy = workArea.y + (workArea.height - height) / 2 - y
    // Keep the requested DIP size fixed. Reusing rounded Windows bounds on
    // every move can make the test window itself grow a pixel per step.
    for (let i = 1; i <= 12; i++) {
      await win.evaluate((b, bounds) => b.setBounds(bounds), {
        x: Math.round(x + dx * i / 12), y: Math.round(y + dy * i / 12), width, height
      })
      await frames()
      await check()
    }
    const bounds = await win.evaluate(b => b.getBounds())
    assert.equal(await app.evaluate(({ screen }, box) => screen.getDisplayMatching(box).id, bounds), id)
    await page.waitForFunction(dpr => Math.abs(devicePixelRatio - dpr) < 0.001, scaleFactor)
    const initial = await check()
    const move = await grab()
    await move(-24)
    await frames()
    assert.ok((await check(true)).height < initial.height - 10)
    await move(0)
    await page.mouse.up()
    await frames()
    stable(await check(), initial)
  }
  if (other) {
    await resize(850, 620)
    for (const d of [displays[0], other, displays[0], other, displays[0]]) await moveTo(d)
    console.log('PASS native mixed-DPI window crossings and grip interaction')
  } else console.log('NOT RUN native mixed-DPI crossing (no second scale)')

  const toggleMax = async maximized => {
    await page.evaluate(() => window.light.send({ type: 'max' }))
    await page.waitForFunction(async expected => (await window.light.initial()).maximized === expected, maximized)
    await frames()
    assert.equal(await win.evaluate(b => b.isMaximized()), maximized)
  }
  await resize(710, 515)
  const low = await center()
  for (let i = 0; i < 3; i++) {
    await toggleMax(true)
    assert.ok((await check()).size[1] > low.size[1])
    await toggleMax(false)
    stable(await check(), low)
  }
  console.log('PASS maximize/restore with a centered editor', low.size)

  const interrupt = async () => {
    const move = await grab()
    await move(-15)
    await frames()
    return check(true)
  }
  const released = () => page.waitForSelector('.transfer-share textarea[data-resizing]', { state: 'detached' })
  const dragged = await interrupt()
  await win.evaluate(b => b.minimize())
  await released()
  assert.ok(await win.evaluate(b => b.isMinimized()))
  await win.evaluate(b => b.restore())
  await page.mouse.up()
  await frames()
  stable(await check(), dragged)
  console.log('PASS minimize in mid-drag and restore')

  await page.evaluate(() => {
    window.recoveries = 0
    window.addEventListener('desktop-recovered', () => window.recoveries++)
  })
  const power = (...events) => app.evaluate(({ powerMonitor }, names) => {
    for (const name of names) powerMonitor.emit(name)
  }, events)
  const count = () => page.evaluate(() => window.recoveries)
  const recovered = async (before, passes = 2) => {
    await page.waitForFunction(n => window.recoveries >= n, before + passes)
    await frames()
  }
  const paused = await interrupt()
  const asleep = await count()
  await power('suspend', 'lock-screen')
  await released()
  await page.mouse.up()
  const pad = await page.addStyleTag({ content: '.transfer-share { padding-block-start: 280px }' })
  await power('resume')
  await frames()
  assert.equal((await sample()).visible, false)
  assert.equal(await count(), asleep)
  await power('unlock-screen')
  await recovered(asleep, 1)
  stable(await check(), paused)
  // Deliberately scroll away before the delayed second pass. The focused
  // editor must not pull the settings pane back down.
  await field.evaluate(el => { el.closest('.pref-page').scrollTop = 0 })
  await recovered(asleep)
  assert.equal((await sample()).scroll, 0)
  await pad.evaluate(el => el.remove())
  await center()
  const locked = await count()
  await power('lock-screen', 'suspend', 'unlock-screen')
  await page.keyboard.press('Tab')
  assert.equal((await sample()).active, false)
  await power('resume')
  await recovered(locked)
  assert.equal((await sample()).active, false)
  console.log('PASS simulated sleep, both unlock orders, reflow, scroll away and focus transfer')

  await field.focus()
  await resize(1010, 700)
  const original = await center()
  const unplugged = await count()
  await app.evaluate(({ screen }) => screen.emit('display-removed', {}, { ...screen.getPrimaryDisplay(), id: -77 }))
  const spacer = await page.addStyleTag({ content: '.transfer-share { padding-block-start: 430px }' })
  await recovered(unplugged)
  const realigned = await check()
  stable(realigned, original)
  assert.ok(realigned.scroll > original.scroll + 350)
  await spacer.evaluate(el => el.remove())
  const home = await center()
  console.log('PASS simulated display removal with reflow and unchanged viewport')
  const cdp = await page.context().newCDPSession(page)
  try {
    // Snapshot the actual screen first. Remove it in the test process and
    // expose a smaller replacement at a different density, then reconnect.
    const detached = await count()
    await app.evaluate(({ screen }) => {
      const original = screen.getPrimaryDisplay()
      const area = { ...original.workArea, width: 752, height: 554 }
      const small = { ...original, id: -77, scaleFactor: 2, bounds: area, workArea: area }
      const { getAllDisplays, getDisplayMatching, getPrimaryDisplay } = screen
      globalThis.reconnect = () => {
        Object.assign(screen, { getAllDisplays, getDisplayMatching, getPrimaryDisplay })
        screen.emit('display-added', {}, original)
      }
      screen.getAllDisplays = () => [small]
      screen.getDisplayMatching = screen.getPrimaryDisplay = () => small
      screen.emit('display-removed', {}, original)
    })
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 0, height: 0, mobile: false, deviceScaleFactor: 2 })
    await recovered(detached)
    const small = await check()
    assert.ok(Math.abs(small.size[2] - 2) < 0.0001)
    assert.ok(small.size[0] <= 755 && small.size[1] <= 557, JSON.stringify(small))
    const attached = await count()
    await cdp.send('Emulation.clearDeviceMetricsOverride')
    await app.evaluate(() => globalThis.reconnect())
    await recovered(attached)
    stable(await check(), home)
    console.log('PASS simulated display removal and reconnect', home.size, small.size, (await check()).size)
  } finally {
    await cdp.detach()
  }

  // The same scrollTop points at different text when a line wraps. Exercise
  // both editing a visible selection and reading far below that selection.
  const content = await field.inputValue()
  const lines = Array.from({ length: 50 }, (_, i) =>
    String(i).padStart(2, '0') + ' 听歌报告与轻音长文本输入框在不同缩放比例下应当让编辑区保留选中的内容')
  await resize(710, 515)
  await field.fill(lines.join('\n'))
  await field.evaluate(el => {
    const offset = el.value.indexOf('20 ')
    el.setSelectionRange(offset, offset + 9)
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    const line = el.createValueRange(offset, offset)
    el.scrollTop += line.getBoundingClientRect().top - el.getBoundingClientRect().top - 50
    line.disconnect()
  })
  await frames()
  const read = () => field.evaluate(el => {
    const range = el.createValueRange(el.selectionStart, el.selectionEnd)
    const top = range.getBoundingClientRect().top - el.getBoundingClientRect().top
    range.disconnect()
    return { top, height: el.scrollHeight, bottom: el.scrollHeight - el.clientHeight - el.scrollTop }
  })
  const narrow = await read()
  assert.ok(Math.abs(narrow.top - 50) < 2)
  await toggleMax(true)
  const wide = await read()
  assert.ok(wide.height < narrow.height && Math.abs(wide.top - narrow.top) < 2, JSON.stringify({ narrow, wide }))
  await toggleMax(false)
  assert.ok(Math.abs((await read()).top - narrow.top) < 2)
  for (const end of [true, false]) {
    await field.evaluate((el, end) => { el.scrollTop = end ? el.scrollHeight : 0 }, end)
    await frames()
    for (const state of [true, false]) {
      await toggleMax(state)
      if (end) assert.ok(Math.abs((await read()).bottom) < 1)
      else assert.equal((await sample()).inner, 0)
    }
  }
  assert.equal(await field.inputValue(), lines.join('\n'))
  await field.fill(content)
  await field.evaluate(el => el.setSelectionRange(160, 165))
  await resize(1180, 800)
  await center()
  console.log('PASS wrapped selection and both scroll boundaries on maximize/restore')
}
