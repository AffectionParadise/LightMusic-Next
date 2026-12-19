import assert from 'node:assert/strict'

// Monitor identity, renderer pixels and Win32 DPI are separate observations.
// A browser zoom or a CDP override must never count as a native handoff.
export async function checkDisplays({ app, w, dpi, checkGeometry, help }) {
  const win = await app.browserWindow(w)
  const original = await win.evaluate((win) => ({
    bounds: win.getBounds(),
    zoom: win.webContents.getZoomFactor()
  }))
  const getScreen = () =>
    app.evaluate(({ screen, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
      const current = screen.getDisplayMatching(win.getBounds())
      return { id: current.id, scale: current.scaleFactor, area: current.workArea }
    })
  const screens = await app.evaluate(({ screen }) =>
    screen.getAllDisplays().map((d) => ({ id: d.id, scale: d.scaleFactor, area: d.workArea }))
  )
  const home = await getScreen()
  const base = dpi()
  assert.equal(base, Math.round(96 * home.scale))
  const focus = async (target = help) =>
    assert.ok(await target.evaluate((el) => el === document.activeElement), 'The focused help action moved')
  const waitForScale = async (scale) =>
    w.waitForFunction((expected) => Math.abs(devicePixelRatio - expected) < 0.01, scale)
  const monitor = await win.evaluateHandle((win) => {
    const changes = []
    const message = 0x02e0 // WM_DPICHANGED
    if (win.isWindowMessageHooked(message)) throw Error('DPI message already hooked')
    win.hookWindowMessage(message, (wParam) => changes.push(wParam.readUInt16LE(0)))
    return changes
  })
  try {
    // Move the real window on the current monitor and vary Chromium page
    // zoom. Neither the desktop DPI nor the user's profile is changed.
    const { area } = home
    const width = Math.min(area.width - 16, Math.max(900, Math.ceil(1080 / home.scale)))
    const height = Math.min(area.height - 16, Math.max(620, Math.ceil(750 / home.scale)))
    if (width >= 690 && height >= 490) {
      for (const [i, scale] of [1, 1.25, 1.5, 1.25, 1].entries()) {
        const x = area.x + (i % 2 ? area.width - width - 8 : 8)
        const y = area.y + (i % 2 ? area.height - height - 8 : 8)
        const zoom = scale / home.scale
        if (width / zoom < 689 || height / zoom < 489) {
          console.log('Below minimum viewport at this zoom, CDP test only', scale)
          continue
        }
        await win.evaluate(
          (win, { x, y, width, height, zoom }) => {
            win.setBounds({ x, y, width, height })
            win.webContents.setZoomFactor(zoom)
          },
          { x, y, width, height, zoom }
        )
        await waitForScale(scale)
        await w.waitForFunction((expected) => Math.abs(innerWidth - expected) < 2, width / zoom)
        const actual = await win.evaluate((win) => win.getBounds())
        assert.ok(
          Math.abs(actual.x - x) <= 2 && Math.abs(actual.y - y) <= 2,
          'Window did not reach requested corner'
        )
        assert.equal((await getScreen()).id, home.id)
        assert.equal(dpi(), base)
        const compact = width / zoom < 844
        await w.locator(compact ? '.content > .qs-player' : 'main > .qs-player').waitFor()
        await checkGeometry(compact)
        await focus()
        console.log('PASS same monitor move and zoom', scale, 'rendered DPR, native DPI', dpi())
      }
    }
    assert.deepEqual(await monitor.jsonValue(), [])
    await win.evaluate((win, zoom) => win.webContents.setZoomFactor(zoom), original.zoom)
    await waitForScale(home.scale)
    const usable = screens.filter(({ area }) => area.width >= 930 && area.height >= 620)
    const first = usable.find((d) => d.id === home.id) ?? usable[0]
    const second = usable.find((d) => d.id !== first.id && d.scale !== first.scale)
    if (!second) {
      console.log(
        'PENDING native display moves. Available display scales:',
        screens.map((d) => d.scale)
      )
      return false
    }
    const back = w.locator('.qs-player').getByRole('button', { name: '返回提示' })
    const move = async (from, screen, step, sound = false) => {
      assert.equal((await getScreen()).id, from.id)
      const action = sound ? back : help
      console.log(
        'Moving to',
        step,
        'scale',
        screen.scale,
        'work area',
        screen.area.width,
        screen.area.height
      )
      const count = (await monitor.jsonValue()).length
      await win.evaluate(
        (win, area) => win.setBounds({ x: area.x + 8, y: area.y + 8, width: 900, height: 600 }),
        screen.area
      )
      await waitForScale(screen.scale)
      const before = await w.evaluate(async () => (await window.light.initial()).time)
      await w.waitForFunction(async (t) => (await window.light.initial()).time > t, before, { polling: 80 })
      // The native DPI change can resize the viewport before the requested
      // bounds take effect. Check the actual landing before resizing again.
      const [width, height] = await w.evaluate(() => [innerWidth, innerHeight])
      const compact = width < 844
      console.log('Landed', width, height, 'DPI', dpi())
      await w.locator(compact ? '.content > .qs-player' : 'main > .qs-player').waitFor()
      const dpr = await checkGeometry(compact, sound)
      await focus(action)
      assert.equal((await getScreen()).id, screen.id)
      const native = dpi()
      assert.equal(native, Math.round(screen.scale * 96))
      assert.ok(Math.abs(dpr - screen.scale) < 0.01, 'Renderer scale changed after handoff')
      const events = (await monitor.jsonValue()).slice(count)
      if (from.scale !== screen.scale) {
        assert.notEqual(from.id, screen.id)
        assert.ok(events.length > 0, 'DPI notification missing')
        assert.equal(events.at(-1), native)
      }
      console.log('PASS native position', step, 'DPI', native, 'DPR', dpr, 'WM_DPICHANGED', events)
      if (from.id !== screen.id || compact) {
        await win.evaluate((win) => win.setSize(900, 600))
        await w.waitForFunction(() => Math.abs(innerWidth - 900) <= 2 && Math.abs(innerHeight - 600) <= 2)
        await w.locator('main > .qs-player').waitFor()
        const restored = await checkGeometry(false, sound)
        await focus(action)
        assert.equal((await getScreen()).id, screen.id)
        assert.equal(dpi(), native)
        assert.equal(restored, dpr)
        console.log('PASS wide layout after handoff', step)
      }
    }
    await move(home, first, 'A')
    await move(first, second, 'A → B')
    await move(second, first, 'B → A')
    await w.keyboard.press('Enter')
    await back.waitFor()
    await focus(back)
    await checkGeometry(false, true)
    await move(first, second, 'A → B (volume help)', true)
    await move(second, first, 'B → A (volume help)', true)
    await w.keyboard.press('Enter')
    await help.waitFor()
    await focus()
    console.log('PASS native display moves')
    return true
  } finally {
    await win.evaluate((win, original) => {
      win.unhookWindowMessage(0x02e0)
      win.webContents.setZoomFactor(original.zoom)
      win.setBounds(original.bounds)
    }, original)
    await monitor.dispose()
    await win.dispose()
  }
}
