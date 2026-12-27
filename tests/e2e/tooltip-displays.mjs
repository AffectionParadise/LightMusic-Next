import assert from 'node:assert/strict'

// Hover coordinates are local to the window. A native entrance animation can
// move the window off the pointer even when the target's DOMRect never moves.
export async function stableHintWindow(page) {
  await page.evaluate(async () => {
    let last = '', same = 0
    for (let i = 0; i < 100; i++) {
      await new Promise((done) => requestAnimationFrame(done))
      const next = [screenX, screenY, innerWidth, innerHeight, devicePixelRatio].join(',')
      same = last === next ? same + 1 : 0
      if (same >= 5) return
      last = next
    }
    throw new Error('Hint window did not settle')
  })
}

// The test window is transparent, non-focusable and mouse-through. Do not
// use OS hotkeys or change the user's display scale or screen arrangement.
export async function testDisplays(app, w) {
  const win = await app.browserWindow(w)
  const old = await win.evaluate((b) => b.getBounds())
  const monitors = await app.evaluate(({ screen }) =>
    screen.getAllDisplays().map((d) => ({ area: d.workArea, scale: d.scaleFactor }))
  )
  const active = w.locator('.control-hint:popover-open')
  const closed = () => active.waitFor({ state: 'detached' })
  const wait = (ms) => w.waitForTimeout(ms)
  const set = (patch) => w.evaluate((p) => window.light.send({ type: 'settings', patch: p }), patch)
  const idle = () => stableHintWindow(w)
  const check = async (target, label) => {
    const hint = active.filter({ hasText: label })
    await hint.waitFor()
    // Start the six-frame stability check when the entrance has actually
    // finished. Window transitions can delay the start of the first frame.
    await hint.evaluate(async el => {
      await new Promise(resolve => requestAnimationFrame(resolve))
      await Promise.all(el.getAnimations().map(animation => animation.finished))
    })
    const error = await target.evaluate(async (el) => {
      let prev
      for (let i = 0; i < 6; i++) {
        await new Promise((done) => requestAnimationFrame(done))
        const t = document.querySelector('.control-hint:popover-open')
        if (!t || getComputedStyle(t).opacity !== '1') return 'flicker'
        const b = t.getBoundingClientRect(),
          r = el.getBoundingClientRect(),
          v = visualViewport
        if (
          b.left < v.offsetLeft ||
          b.top < v.offsetTop ||
          b.right > v.offsetLeft + v.width ||
          b.bottom > v.offsetTop + v.height
        )
          return 'outside'
        if (b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top) return 'overlap'
        const side = t.dataset.side
        const gap = {
          top: r.top - b.bottom,
          bottom: b.top - r.bottom,
          left: r.left - b.right,
          right: b.left - r.right
        }[side]
        const tolerance = 0.1 + 1 / (devicePixelRatio * v.scale)
        if (Math.abs(gap - 9) > tolerance) return 'gap ' + gap
        if (prev && Math.hypot(prev.x - b.x, prev.y - b.y) > 0.15) return 'wander'
        prev = b
        if (t.scrollWidth > t.clientWidth + 1) return 'overflow'
        for (const part of t.querySelectorAll('.hint-copy,strong,kbd,b')) {
          const p = part.getBoundingClientRect()
          if (
            p.left < b.left - 0.1 ||
            p.right > b.right + 0.1 ||
            p.top < b.top - 0.1 ||
            p.bottom > b.bottom + 0.1
          )
            return 'clipped ' + part.tagName
        }
      }
    })
    assert.equal(error, undefined, label.slice(0, 32) + ' ' + error)
  }
  const hover = async (target, label) => {
    await w.mouse.move(15, 150)
    await target.hover()
    await check(target, label)
  }
  const menu = w.locator('header button[data-tip="主菜单"]')
  const queue = w.locator('footer .queue-trigger')
  const move = async (bounds) => {
    await win.evaluate((b, rect) => b.setBounds(rect), bounds)
    await idle()
  }
  for (const { area, scale } of monitors) {
    const width = Math.min(1140, area.width),
      height = Math.min(778, area.height)
    const right = area.x + area.width - width,
      bottom = area.y + area.height - height
    for (const [x, y] of [
      [area.x, area.y],
      [right, area.y],
      [right, bottom],
      [area.x, bottom]
    ]) {
      await move({ x, y, width, height })
      const actual = await win.evaluate((b) => b.getBounds())
      assert(Math.abs(actual.x - x) <= 2 && Math.abs(actual.y - y) <= 2, 'native edge placement')
      await hover(y === bottom ? queue : menu, y === bottom ? '播放队列' : '主菜单')
    }
    console.log('PASS native corners at ' + scale * 100 + '%')
  }
  // Also verify real Electron main → preload → renderer clipping. Put part
  // of the transparent test window beyond the leftmost display on Windows.
  if (process.platform === 'win32') {
    const all = await app.evaluate(({ screen }) => screen.getAllDisplays().map((d) => d.bounds))
    const edge = all.reduce((a, b) => (a.x < b.x ? a : b))
    await move({ x: edge.x - 280, y: edge.y + 32, width: 980, height: 680 })
    await w.waitForFunction(() => document.documentElement.dataset.hintRegions)
    const content = await win.evaluate((b) => b.getContentBounds())
    const cut = await w.evaluate(
      ({ edge, content }) => ((edge.x - content.x) * innerWidth) / content.width,
      { edge, content }
    )
    assert(cut > 100, 'test window not clipped')
    await w.evaluate((left) => {
      const t = document.createElement('button')
      t.id = 'physical-boundary'
      t.style = 'position:fixed;top:185px;width:42px;height:36px;z-index:9999;-webkit-app-region:no-drag'
      t.style.left = left + 14 + 'px'
      t.textContent = 'Test'
      t.dataset.tip = '检查物理边缘 · Window crosses a screen boundary'
      document.querySelector('main').append(t)
    }, cut)
    const t = w.locator('#physical-boundary')
    await hover(t, '检查物理边缘')
    const box = await active.boundingBox()
    assert(box && box.x >= cut, 'tooltip extended outside the desktop')
    await t.evaluate((el) => el.remove())
    await closed()
    console.log('PASS Electron partial off-screen window and display clipping')
  }
  await move(old)
  for (const action of ['maximize', 'unmaximize', 'enter', 'exit']) {
    if (action === 'maximize' || action === 'unmaximize') await win.evaluate((b, a) => b[a](), action)
    else await w.keyboard.press('F11')
    await idle()
    const state = await win.evaluate((b) => [
      b.isMaximized(),
      b.isFullScreen() || (process.platform === 'darwin' && b.isSimpleFullScreen()) || false
    ])
    assert.equal(state[0], action === 'maximize')
    assert.equal(state[1], action === 'enter')
    await closed()
    await hover(queue, '播放队列')
    console.log('PASS native ' + action)
  }
  // CDP changes the backing scale while retaining real BrowserWindow
  // movement. It complements, but cannot manufacture, a second monitor.
  const cdp = await w.context().newCDPSession(w)
  const dpi = (factor) =>
    cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 0,
      height: 0,
      mobile: false,
      deviceScaleFactor: factor
    })
  try {
    for (const zoom of [100, 125]) {
      await set(zoom === 100 ? { uiZoomEnabled: false } : { uiZoomEnabled: true, uiZoomStep: zoom })
      await idle()
      const factor = await win.evaluate((b) => b.webContents.getZoomFactor())
      for (const scale of [1, 1.25, 1.5, 1.75, 2, 1]) {
        const oldScale = await w.evaluate(() => devicePixelRatio)
        await dpi(scale)
        await w.waitForFunction((expected) => Math.abs(devicePixelRatio - expected) < 0.001, scale * factor)
        if (Math.abs(oldScale - scale * factor) > 0.001) await closed()
        await idle()
        await hover(menu, '主菜单')
        console.log('PASS simulated ' + scale * 100 + '% display, app ' + zoom + '%')
      }
    }
    await w.mouse.move(15, 140)
    await queue.hover()
    await dpi(2)
    await wait(540)
    await closed()
    await hover(queue, '播放队列')
    for (let i = 0; i < 6; i++) {
      await win.evaluate((b, { left, top }) => b.setPosition(left, top), {
        left: old.x + i * 9,
        top: old.y + i * 4
      })
      await dpi(i % 2 ? 1.25 : 1.75)
    }
    await wait(545)
    await closed()
    await move(old)
    await hover(queue, '播放队列')
    console.log('PASS mixed movement, rapid DPI changes and pending hover cancellation')
  } finally {
    await cdp.send('Emulation.clearDeviceMetricsOverride')
    await cdp.detach()
    await set({ uiZoomEnabled: false })
  }
  await idle()
  await w.evaluate(() => {
    const host = document.createElement('div')
    host.id = 'display-probe'
    host.style = 'position:fixed;inset:0;z-index:10003;-webkit-app-region:no-drag'
    host.innerHTML =
      '<button id="before-key">start</button><button id="display-target" style="position:absolute;right:2px;top:46%;width:48px;height:34px" aria-labelledby="display-label"><svg width="16" height="16"></svg></button><span id="display-label">播放位置</span>'
    document.querySelector('main').append(host)
  })
  const target = w.locator('#display-target')
  await hover(target, '播放位置')
  await w.locator('#display-label').evaluate((e) => (e.textContent = 'Playback position'))
  await check(target, 'Playback position')
  const long = '在专辑中定位歌曲 · Find in album · ' + '山间的风和雨 / Live Take 🎵 '.repeat(100).trimEnd()
  await target.evaluate((el, text) => {
    el.dataset.tip = text
    el.setAttribute('aria-keyshortcuts', 'Shift+F10 ArrowDown Control+Alt+ArrowLeft')
  }, long)
  await check(target, 'Find in album')
  assert.equal(await active.locator('.hint-copy').textContent(), long)
  assert(
    await active
      .locator('.hint-copy')
      .evaluate(
        (c) =>
          c.scrollHeight > c.clientHeight &&
          c.clientHeight <= 12 * parseFloat(getComputedStyle(c).lineHeight) + 1
      )
  )
  assert.deepEqual(await active.locator('kbd').allTextContents(), ['Shift+F10', '↓', 'Control+Alt+←'])
  await target.evaluate((el) => {
    el.dataset.tip = '向左旋转 · Shift + R'
    el.dataset.tipKey = 'Shift + R'
    el.setAttribute('aria-label', '向左旋转')
    el.removeAttribute('aria-labelledby')
  })
  await check(target, '向左旋转')
  assert.deepEqual(await active.locator('kbd').allTextContents(), ['Shift + R'])
  assert.equal(await active.locator('.hint-copy').textContent(), '向左旋转')
  await target.evaluate((el) => {
    el.dataset.tip = 'A_very_long_filename_' + 'track-name'.repeat(35)
    delete el.dataset.tipKey
    el.removeAttribute('aria-keyshortcuts')
  })
  await check(target, 'A_very_long_filename')
  await w.mouse.move(40, 130)
  await w.locator('#before-key').focus()
  await w.keyboard.press('Tab')
  await check(target, 'A_very_long_filename')
  const id = await active.evaluate((t) => {
    const state = (window.focusSample = { frames: 0, unstable: 0, toggles: [], frame: 0 })
    const target = document.querySelector('#display-target')
    const sample = () => {
      const b = t.getBoundingClientRect(),
        r = target.getBoundingClientRect(),
        v = visualViewport
      ++state.frames
      if (
        !t.matches(':popover-open') ||
        getComputedStyle(t).opacity !== '1' ||
        b.left < v.offsetLeft ||
        b.top < v.offsetTop ||
        b.right > v.offsetLeft + v.width ||
        b.bottom > v.offsetTop + v.height ||
        (b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top)
      )
        ++state.unstable
      state.frame = requestAnimationFrame(sample)
    }
    const record = (e) => state.toggles.push(e.newState)
    t.addEventListener('beforetoggle', record)
    window.stopSampling = () => {
      cancelAnimationFrame(state.frame)
      t.removeEventListener('beforetoggle', record)
      return state
    }
    sample()
    return t.id
  })
  await win.evaluate((b) => b.maximize())
  await idle()
  await check(target, 'A_very_long_filename')
  await win.evaluate((b) => b.unmaximize())
  await idle()
  await check(target, 'A_very_long_filename')
  const sample = await w.evaluate(() => window.stopSampling())
  assert.deepEqual(sample.toggles, [], 'focus hint was hidden and reopened')
  assert.ok(sample.frames >= 10)
  assert.equal(
    sample.unstable,
    0,
    'focus hint moved outside the viewport or covered its target during resize'
  )
  assert.equal(await active.getAttribute('id'), id)
  console.log('PASS native resize stability across ' + sample.frames + ' frames')
  await w.keyboard.press('Escape')
  await closed()
  await w.locator('#display-probe').evaluate((e) => e.remove())
  console.log(
    'PASS external labels, multiline Chinese, long filenames, shortcut groups and keyboard repositioning'
  )
  const close = w.locator('header button[data-tip="关闭"]')
  await hover(close, '关闭')
  await set({ language: 'en' })
  await check(w.locator('header button[data-tip="Close"]'), 'Close')
  await set({ language: 'zh' })
  await check(close, '关闭')
  // End the adjacent-hover session before the next cold-dwell assertion.
  await w.keyboard.press('Escape')
  await closed()
  await w.mouse.move(25, 200)
  console.log('PASS in-place Chinese to English and back')
}
