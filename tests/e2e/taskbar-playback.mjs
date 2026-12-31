import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'

// 检查 Windows 外壳实际使用的 PNG。此处卡片颜色取资源管理器常态和悬停背景的代表色。
async function verifyPalette(app) {
  const luminance = (rgb) =>
    rgb.reduce((sum, value, index) => {
      const v = value / 255
      return (
        sum + [0.2126, 0.7152, 0.0722][index] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      )
    }, 0)
  const palettes = {}
  for (const [theme, tiles] of Object.entries({
    dark: [
      [59, 81, 97],
      [96, 119, 134],
      [7, 98, 78]
    ],
    light: [
      [237, 241, 247],
      [202, 214, 228],
      [232, 177, 169]
    ]
  })) {
    const images = await app.evaluate(
      ({ nativeImage }, paths) =>
        paths.map((path) => {
          const icon = nativeImage.createFromPath(path)
          if (icon.isEmpty()) return null
          // 缩放滤镜会锐化最外层不透明像素。先比对原绘制，再单独测量缩放后的字形。
          const opaque = (pixels) => {
            const colors = []
            for (let i = 0; i < pixels.length; i += 4) {
              if (pixels[i + 3] === 255) colors.push([pixels[i + 2], pixels[i + 1], pixels[i]])
            }
            return colors
          }
          return {
            url: icon.toDataURL(),
            rgb: opaque(icon.toBitmap())[0],
            sizes: [16, 20, 24, 28, 32].map((size) => {
              const data = icon.resize({ width: size, height: size, quality: 'best' }).toBitmap()
              const corners = [0, size - 1, size * (size - 1), size * size - 1]
              return { size, colors: opaque(data), transparent: corners.every((i) => data[i * 4 + 3] === 0) }
            })
          }
        }),
      ['previous', 'play', 'pause', 'next'].map((name) =>
        join(resolve('resources/taskbar'), name + '-' + theme + '.png')
      )
    )
    for (const image of images) {
      assert.ok(image?.rgb)
      assert.deepEqual(image.rgb, images[0].rgb, theme + ' shared taskbar foreground')
      for (const { size, colors, transparent } of image.sizes)
        assert.ok(colors.length && transparent, theme + ' transparent glyph at ' + size + 'px')
    }
    for (const rgb of images.flatMap((image) => [image.rgb, ...image.sizes.flatMap((s) => s.colors)]))
      for (const tile of tiles) {
        const a = luminance(rgb),
          b = luminance(tile)
        assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 3, theme + ' glyph contrast ' + rgb)
      }
    palettes[theme] = images.map((i) => i.url)
    console.log('PASS 16–32px taskbar contrast, transparency and matching foreground', theme, images[0].rgb)
  }
  return palettes
}

async function verifySystemDpi(app, w, win) {
  const { default: koffi } = await import('koffi')
  const user = koffi.load('user32.dll')
  const find = user.func('intptr_t __stdcall FindWindowW(str16, str16)')
  const dpi = user.func('uint32 __stdcall GetDpiForWindow(intptr_t)')
  // 显示器的缩放通知可能早于资源管理器完成重排。每轮重找任务栏，避免沿用唤醒前的句柄。
  const deadline = Date.now() + 2000
  for (;;) {
    const [primary, display] = await app.evaluate(({ screen }, win) => [
      screen.getPrimaryDisplay().scaleFactor,
      screen.getDisplayMatching(win.getBounds()).scaleFactor
    ], win)
    const actual = await w.evaluate(() => devicePixelRatio)
    const taskbar = dpi(find('Shell_TrayWnd', null))
    if (taskbar === Math.round(primary * 96) && actual === display) {
      console.log('PASS Windows primary scale', primary, 'taskbar DPI', taskbar, 'renderer scale', actual)
      return
    }
    if (Date.now() >= deadline) {
      assert.equal(taskbar, Math.round(primary * 96), '主任务栏 DPI 应与主显示器一致')
      assert.equal(actual, display, '窗口设备缩放应与所在显示器一致')
    }
    await w.waitForTimeout(50)
  }
}

export async function checkTaskbar({ app, w, win, send, settings, manual, focusOnly, systemDpi }) {
  assert.equal(process.platform, 'win32')
  if (systemDpi) await verifySystemDpi(app, w, win)
  if (process.argv.includes('--sample-preview')) {
    assert.ok(systemDpi, '实测预览必须使用 --system-dpi')
    const { samplePreview } = await import('./taskbar-preview.mjs')
    return samplePreview({ app, win, settings })
  }
  const palettes = await verifyPalette(app)
  // 绕开应用原生绑定独立检查系统外壳偏好。Windows 的 AppsUseLightTheme 可能与其相反。
  const preferences = spawnSync(
    join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'),
    ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'],
    { windowsHide: true, encoding: 'utf8', timeout: 2500 }
  ).stdout
  const light = preferences?.match(/SystemUsesLightTheme\s+REG_DWORD\s+0x([01])\b/i)?.[1]
  const accented = /ColorPrevalence\s+REG_DWORD\s+0x1\b/i.test(preferences ?? '')
  const highContrast = await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseHighContrastColors)
  const expectedTheme = light && !highContrast ? (light === '0' || accented ? 'dark' : 'light') : undefined
  // 向 Electron 转发每个调用。保留注册回调，使测试无需向资源管理器输入即可验证同一命令。
  async function watch(window) {
    await window.evaluate((win, trace) => {
      const set = win.setThumbarButtons.bind(win)
      win.toolbarCalls = 0
      win.events = []
      win.record = (event) => {
        if (trace) win.events.push([Date.now(), event, win.isMinimized(), win.isFocused()])
      }
      win.setThumbarButtons = (buttons) => {
        if (trace)
          for (const button of buttons) {
            const click = button.click
            button.click = () => {
              win.record('click ' + button.tooltip)
              click()
            }
          }
        const ok = set(buttons)
        win.toolbarCalls++
        if (ok) win.registered = buttons
        win.record(ok ? 'registered ' + buttons[1].tooltip : 'registration failed')
        win.toolbarResult = ok
        return ok
      }
    }, manual)
  }
  async function verify(window, expected, enabled = [true, true, true]) {
    const state = await window.evaluate(async (win) => {
      for (let i = 0; i < 40 && !win.toolbarResult; i++) await new Promise((done) => setTimeout(done, 50))
      return {
        ok: win.toolbarResult,
        labels: win.registered?.map((b) => b.tooltip),
        flags: win.registered?.map((b) => b.flags),
        icons: win.registered?.map((b) => (b.icon.isEmpty() ? '' : b.icon.toDataURL()))
      }
    })
    assert.equal(state.ok, true, 'Windows thumbnail registration')
    assert.deepEqual(state.labels, expected)
    for (const [index, on] of enabled.entries()) {
      assert.deepEqual(state.flags[index], on ? [] : ['disabled'], expected[index])
    }
    assert.equal(new Set(state.icons).size, 3)
    assert.ok(state.icons.every(Boolean))
    const center = ['Play', '播放'].includes(expected[1]) ? 1 : 2
    const theme = Object.keys(palettes).find((key) => {
      const set = palettes[key]
      return state.icons[0] === set[0] && state.icons[1] === set[center] && state.icons[2] === set[3]
    })
    assert.ok(theme, 'registered artwork must match current action and palette')
    if (expectedTheme)
      assert.equal(theme, expectedTheme, 'use the taskbar theme, not the application theme')
    return state.icons[1]
  }
  const call = (win, index) => win.evaluate((win, i) => win.registered[i].click(), index)
  const visible = (window, expected) =>
    window
      .evaluate(async (win, expected) => {
        for (let i = 0; i < 80 && win.isVisible() !== expected; i++)
          await new Promise((done) => setTimeout(done, 15))
        return win.isVisible()
      }, expected)
      .then((value) => assert.equal(value, expected, 'player visibility'))
  const playback = () =>
    w.evaluate(async () => {
      const { current, playing, session } = await window.light.initial()
      return { current, playing, session }
    })
  const events = (...names) =>
    app.evaluate(({ powerMonitor }, names) => {
      for (const name of names) powerMonitor.emit(name)
    }, names)
  const wait = (current, playing) =>
    w.waitForFunction(
      async ([current, playing]) => {
        const s = await window.light.initial()
        return s.current === current && s.playing === playing && (!playing || s.time > 0.02)
      },
      [current, playing]
    )
  await watch(win)
  await settings({ language: 'en', appearanceMode: 'light' })
  await w.locator('main.light').waitFor()
  const en = ['Previous', 'Play', 'Next']
  const zh = ['上一首', '播放', '下一首']
  const initial = await verify(win, en)
  await settings({ language: 'zh', appearanceMode: 'dark' })
  await w.locator('main.dark').waitFor()
  assert.equal(await verify(win, zh), initial)
  // Windows 可能在末个窗口最小化后仍保留其焦点。为焦点提供隔离进程内另一个可观察目标。
  const witness = await app.evaluateHandle(async ({ BrowserWindow }) => {
    const probe = new BrowserWindow({
      title: '轻音 · 焦点记录',
      show: false,
      skipTaskbar: true,
      width: 254,
      height: 100,
      resizable: false,
      autoHideMenuBar: true,
      backgroundColor: '#202938',
      webPreferences: { sandbox: true, contextIsolation: true }
    })
    await probe.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<body style="color:#e9f3ff;text-align:center;font:14px system-ui">正在记录任务栏焦点变化</body>'
        )
    )
    return probe
  })
  await win.evaluate(async (win, probe) => {
    win.setTitle('轻音 · 任务栏实测')
    win.minimize()
    probe.show()
    probe.focus()
    for (let i = 0; i < 60 && (!win.isMinimized() || win.isFocused()); i++)
      await new Promise((done) => setTimeout(done, 25))
  }, witness)
  assert.deepEqual(
    await win.evaluate((win) => [win.isMinimized(), win.isFocused()]),
    [true, false],
    'minimized before playback'
  )
  await win.evaluate((win) => {
    win.unexpectedActivations = 0
    win.on('focus', () => win.unexpectedActivations++)
    win.on('restore', () => win.unexpectedActivations++)
  })
  if (process.argv.includes('--compare-background')) {
    console.log('请悬停「轻音 · 任务栏实测」图标并保持指针静止，5 秒后切换轻音外观。')
    await w.waitForTimeout(5000)
    // 仅切换应用主题，外壳的三块原生背景及前景图标应保持一致。
    try {
      await settings({ appearanceMode: 'light' })
      await w.locator('main.light').waitFor()
      assert.equal(await verify(win, zh), initial)
      console.log('轻音浅色，观察三个圆角矩形是否保留、明暗是否一致。')
      await w.waitForTimeout(3000)
    } finally {
      await settings({ appearanceMode: 'dark' })
    }
    await w.locator('main.dark').waitFor()
    assert.equal(await verify(win, zh), initial)
    console.log('轻音深色，观察按钮背景和图标有无异常变化。')
    await w.waitForTimeout(3000)
  }
  if (manual) {
    await app.evaluate(({ BrowserWindow, powerMonitor, screen }) => {
      const main = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
      const metrics = (_, display, changed) => {
        if (changed.includes('scaleFactor')) main.record('scale ' + display.scaleFactor)
      }
      screen.on('display-metrics-changed', metrics)
      main.once('closed', () => screen.off('display-metrics-changed', metrics))
      for (const name of ['lock-screen', 'unlock-screen', 'suspend', 'resume']) {
        powerMonitor.on(name, () => main.record(name))
      }
      for (const name of ['show', 'hide', 'minimize', 'restore', 'focus', 'blur'])
        main.on(name, () => main.record(name))
      main.hookWindowMessage(0x0112, (param) => {
        const command = param.readUInt32LE() & 0xfff0
        if (command === 0xf120) main.record('SC_RESTORE')
        if (command === 0xf020) main.record('SC_MINIMIZE')
      })
    })
    console.log('Ready for manual taskbar check', await win.evaluate((win) => win.getTitle()))
    const start = Date.now()
    let prev = ''
    let unlocked = false
    let clicks = 0
    let lastClick = 0
    while (Date.now() - start < (focusOnly ? 110000 : 180000)) {
      const events = await win.evaluate((win) => win.events.splice(0))
      for (const [time, name, minimized, focused] of events) {
        console.log(time - start, name, { minimized, focused })
        if (name === 'unlock-screen') unlocked = true
        if ((focusOnly || unlocked) && name.startsWith('click ')) {
          clicks++
          lastClick = time
        }
      }
      const status = await w.evaluate(async () => {
        const s = await window.light.initial()
        return [s.current, s.playing, s.time > 0.05]
      })
      const value = JSON.stringify(status)
      if (value !== prev) {
        console.log(
          value,
          await win.evaluate((win) => [win.isMinimized(), win.isFocused(), win.registered?.[1].tooltip])
        )
      }
      prev = value
      if (clicks >= 4 && !status[1] && Date.now() - lastClick > 5000) break
      await new Promise((done) => setTimeout(done, 125))
    }
    console.log('Manual check', {
      unlocked,
      clicks,
      activations: await win.evaluate((win) => win.unexpectedActivations)
    })
    await witness.evaluate((probe) => probe.destroy())
    return
  }
  await call(win, 1)
  await wait('B', true)
  const pause = await verify(win, ['上一首', '暂停', '下一首'])
  assert.notEqual(initial, pause)
  const count = await win.evaluate((win) => win.toolbarCalls)
  await call(win, 2)
  await wait('C', true)
  await call(win, 0)
  await wait('B', true)
  const startSession = (await playback()).session
  for (let i = 0; i < 24; i++) {
    const direction = [2, 0, 0, 2][i % 4]
    await call(win, direction)
    const snapshot = await playback()
    assert.equal(snapshot.current, ['C', 'B', 'A', 'B'][i % 4], 'rapid skip ' + i)
    assert.equal(snapshot.playing, true)
    assert.equal(snapshot.session, startSession + i + 1)
  }
  await wait('B', true)
  assert.equal(
    await win.evaluate((win) => win.toolbarCalls),
    count,
    'no rewrites on unchanged playback status'
  )
  const toggles = await win.evaluate(async (win) => {
    const results = []
    for (let i = 0; i < 24; i++) {
      win.registered[1].click()
      results.push([win.toolbarResult, win.registered[1].tooltip, win.registered[1].icon.toDataURL()])
      if (i % 4 === 3) await new Promise((done) => setTimeout(done, 30))
    }
    return results
  })
  for (const [i, [ok, label, icon]] of toggles.entries()) {
    assert.ok(ok)
    assert.equal(label, i % 2 ? '暂停' : '播放')
    assert.ok(icon === (i % 2 ? pause : initial), 'rapid toggle icon ' + i)
  }
  await wait('B', true)
  console.log('PASS 24 rapid bidirectional skips and 24 play/pause clicks, every session, glyph and label')
  // 此处注入生命周期通知，与 --manual 的真实 Windows 锁定、解锁和资源管理器点击分开。
  for (const sequence of [
    ['lock-screen', 'unlock-screen'],
    ['suspend', 'resume'],
    ['lock-screen', 'suspend', 'resume', 'unlock-screen'],
    ['suspend', 'lock-screen', 'unlock-screen', 'resume']
  ]) {
    const count = await win.evaluate((win) => win.toolbarCalls)
    const before = await playback()
    const stale = await win.evaluateHandle((win) => win.registered[2].click)
    await events(...sequence.slice(0, -1).flatMap((event) => [event, event]))
    await call(win, 2)
    assert.deepEqual(await playback(), before, 'ignored while suspended or locked')
    assert.equal(await win.evaluate((win) => win.toolbarCalls), count)
    await events(sequence.at(-1), sequence.at(-1))
    assert.equal(await win.evaluate((win) => win.toolbarCalls), count + 1, 'one registration per wake')
    assert.equal(await verify(win, ['上一首', '暂停', '下一首']), pause)
    await stale.evaluate((click) => click())
    await stale.dispose()
    assert.deepEqual(await playback(), before, 'pre-suspend callback survived recovery')
    await call(win, 2)
    await wait('C', true)
    await call(win, 0)
    await wait('B', true)
  }
  console.log('PASS four simulated power event sequences followed by native registration and transport')
  // 实测中用户可能在连续切歌之间按暂停。此时两次图标变化是必要更新，随后切歌不再重写。
  const recovered = await playback()
  const registrations = await win.evaluate((win) => win.toolbarCalls)
  await call(win, 1)
  assert.equal(await verify(win, zh), initial)
  await call(win, 2)
  assert.deepEqual(await playback(), { current: 'C', playing: true, session: recovered.session + 1 })
  assert.equal(await verify(win, ['上一首', '暂停', '下一首']), pause)
  await call(win, 0)
  await wait('B', true)
  assert.equal((await playback()).session, recovered.session + 2)
  assert.equal(await win.evaluate((win) => win.toolbarCalls), registrations + 2)
  console.log('PASS interleaved pause and skips after recovery')
  await call(win, 1)
  await wait('B', false)
  assert.equal(await verify(win, zh), initial)
  const paused = await w.evaluate(async () => (await window.light.initial()).time)
  await w.waitForTimeout(250)
  const still = await w.evaluate(async () => (await window.light.initial()).time)
  assert.ok(Math.abs(still - paused) < 0.05, 'clock moved while paused')
  assert.deepEqual(await win.evaluate((win) => [win.isMinimized(), win.isFocused()]), [true, false])
  assert.equal(await win.evaluate((win) => win.unexpectedActivations), 0)
  console.log(
    'PASS native registration, icons, locale, previous, play/pause, next, clock and minimized focus'
  )
  await win.evaluate((win) => win.restore())
  await witness.evaluate((probe) => probe.destroy())
  await settings({ minimizeToTray: true })
  for (let i = 0; i < 3; i++) {
    const before = await playback()
    const start = await win.evaluate((win) => win.toolbarCalls)
    await send({ type: 'min' })
    await visible(win, false)
    const stale = await win.evaluateHandle((win) => win.registered[2].click)
    await stale.evaluate((click) => click())
    assert.deepEqual(await playback(), before, 'closed preview changed song')
    await send({ type: 'main' })
    await visible(win, true)
    await stale.evaluate((click) => click())
    await stale.dispose()
    assert.deepEqual(await playback(), before, 'replaced preview changed song')
    assert.ok((await win.evaluate((win) => win.toolbarCalls)) > start)
    assert.equal(await verify(win, zh), initial)
    await call(win, 1)
    await wait('B', true)
    await call(win, 1)
    await wait('B', false)
  }
  console.log('PASS three minimize-to-tray and return cycles, stale callbacks rejected')
  await settings({ minimizeToTray: false })
  await settings({ hideTaskbarIcon: true })
  // 恢复前清除观测结果，不能把先前成功的注册算作本次恢复。
  await win.evaluate((win) => {
    win.toolbarResult = false
  })
  await settings({ hideTaskbarIcon: false })
  await verify(win, zh)
  const created = app.waitForEvent('window', { timeout: 8000 })
  await send({ type: 'mini' })
  const mini = await created
  await mini.locator('.mini-transport').waitFor()
  const miniWin = await app.browserWindow(mini)
  await watch(miniWin)
  await visible(win, false)
  const hiddenBefore = await playback()
  await call(win, 2)
  assert.deepEqual(await playback(), hiddenBefore)
  await settings({ language: 'en' })
  await verify(miniWin, en)
  await call(miniWin, 1)
  await wait('B', true)
  await verify(miniWin, ['Previous', 'Pause', 'Next'])
  await send({ type: 'main' })
  await w.waitForFunction(() => window.light.initial().then((s) => !s.mini))
  await visible(miniWin, false)
  assert.equal(await verify(win, ['Previous', 'Pause', 'Next']), pause)
  await call(win, 1)
  await wait('B', false)
  for (let i = 0; i < 3; i++) {
    await send({ type: 'mini' })
    await visible(win, false)
    await visible(miniWin, true)
    assert.equal(await verify(miniWin, en), initial)
    await call(miniWin, 1)
    await wait('B', true)
    await send({ type: 'main' })
    await visible(miniWin, false)
    await visible(win, true)
    assert.equal(await verify(win, ['Previous', 'Pause', 'Next']), pause)
    await call(win, 1)
    await wait('B', false)
  }
  // 在 230 毫秒交叉淡化完成前反向。
  for (let i = 0; i < 3; i++) {
    await send({ type: 'mini' })
    await send({ type: 'main' })
  }
  await visible(miniWin, false)
  await visible(win, true)
  assert.equal(await verify(win, en), initial)
  await call(win, 1)
  await wait('B', true)
  await call(win, 1)
  await wait('B', false)
  console.log('PASS 4 main/mini cycles and 3 mid-transition reversals')
  await send({ type: 'queueEdit', action: 'clear' })
  await verify(win, en, [false, true, false])
  await call(win, 1)
  await w.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.queue.length === 3 && s.playing && s.time > 0.02
  })
  await verify(win, ['Previous', 'Pause', 'Next'])
  console.log('PASS hiding and restoring taskbar entry, mini player, returning to main, empty queue')
}
