import assert from 'node:assert/strict'

// 仅在隔离的 Electron 进程内切换屏幕枚举，保留系统返回的旧主屏和旧匹配结果。
// Wayland 的全局坐标由合成器管理，仍要核对客户区、可见性和实际命中。
export async function auditFloatingWindow(app, kind, targets) {
  const managed = process.env.LIGHTMUSIC_UI_DESKTOP === 'wayland'
  const surfaces = await Promise.all(targets.map(async ([page, selector]) => ({
    page, selector, win: await app.browserWindow(page)
  })))
  const wait = ms => surfaces[0].page.waitForTimeout(ms)
  const issues = []
  const initial = await Promise.all(surfaces.map(({ win }) => win.evaluate(b => b.getContentBounds())))
  const frame = async page => page.evaluate(() =>
    new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  async function measure(stage, area) {
    for (const [index, { win, page, selector }] of surfaces.entries()) {
      const { bounds, visible } = await win.evaluate(b => ({
        bounds: b.getContentBounds(), visible: b.isVisible() && !b.isMinimized()
      }))
      const { x, y, width, height } = bounds
      const margin = Math.min(x - area.x, y - area.y, area.x + area.width - x - width, area.y + area.height - y - height)
      console.log('BACKEND', kind, stage, selector, JSON.stringify({ bounds, visible, margin }))
      if (!visible || width < 1 || height < 1 || width > area.width + 2 || height > area.height + 2 ||
          (!managed && margin < -2)) issues.push([stage, selector, bounds, area])
      if (stage === 'return') {
        const keys = managed ? ['width', 'height'] : ['x', 'y', 'width', 'height']
        if (keys.some(key => Math.abs(bounds[key] - initial[index][key]) > 2))
          issues.push(['drift', selector, initial[index], bounds])
      }
      await frame(page)
      const state = await page.evaluate(() => ({
        width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth,
        opacity: Number(getComputedStyle(document.body).opacity)
      }))
      if (state.overflow > 1 || state.opacity !== 1) issues.push([stage, selector, state])
    }
  }
  for (const { page, selector } of surfaces) {
    const session = await page.context().newCDPSession(page)
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    try {
      for (const deviceScaleFactor of [1, 1.75, 2, 1.25]) {
        await session.send('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor, mobile: false })
        await frame(page)
        const { ratio, clipped } = await page.locator(selector).first().evaluate(el => {
          const b = el.getBoundingClientRect()
          return {
            ratio: devicePixelRatio,
            clipped: b.width <= 0 || b.height <= 0 || b.left < -1 || b.right > innerWidth + 1 ||
              b.top < -1 || b.bottom > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1
          }
        })
        assert.ok(Math.abs(deviceScaleFactor - ratio) < 0.01, kind + ' DPR ' + ratio)
        if (clipped) issues.push(['DPR', selector, ratio])
      }
    } finally {
      await session.send('Emulation.clearDeviceMetricsOverride')
      await session.detach()
    }
  }
  const areas = await app.evaluate(({ screen, powerMonitor }) => {
    const original = screen.getPrimaryDisplay()
    const saved = screen.getAllDisplays
    const workArea = { x: 52, y: 70, width: 840, height: 580 }
    const replacement = { ...original, id: original.id + 100, scaleFactor: 1.75, workArea, bounds: workArea }
    let displays = []
    globalThis.floatAudit = {
      connect() {
        displays = [replacement]
        screen.emit('display-added', {}, replacement)
        screen.emit('display-metrics-changed', {}, replacement, ['workArea', 'scaleFactor'])
      },
      compact() {
        const area = { x: 52, y: 70, width: 408, height: 262 }
        const small = { ...original, workArea: area, bounds: area, scaleFactor: 2 }
        displays = [small]
        screen.emit('display-metrics-changed', {}, small, ['bounds', 'workArea', 'scaleFactor'])
        return area
      },
      reset() {
        screen.getAllDisplays = saved
        delete globalThis.floatAudit
        screen.emit('display-added', {}, original)
      }
    }
    powerMonitor.emit('suspend')
    powerMonitor.emit('lock-screen')
    screen.getAllDisplays = () => displays
    screen.emit('display-removed', {}, original)
    powerMonitor.emit('resume')
    powerMonitor.emit('unlock-screen')
    // 浮窗均未开启覆盖任务栏，恢复后也应完整落在原工作区内。
    return { fallback: workArea, original: original.workArea }
  })
  try {
    await wait(280)
    await app.evaluate(() => globalThis.floatAudit.connect())
    await wait(390)
    await measure('fallback', areas.fallback)
    await wait(850)
    await measure('settled', areas.fallback)
    if (kind === 'pip') {
      const compact = await app.evaluate(() => globalThis.floatAudit.compact())
      await wait(1160)
      await measure('compact', compact)
    }
  } finally {
    await app.evaluate(() => globalThis.floatAudit.reset())
  }
  await wait(1160)
  await measure('return', areas.original)
  for (const { page, selector } of surfaces) {
    if (kind === 'desktop') await page.locator('.desk-reading').hover()
    if (kind === 'pip') await page.locator('.pip-player').hover()
    const action = page.locator(selector).first()
    await action.hover()
    await action.click({ trial: true })
    const hit = await action.evaluate(el => {
      const r = el.getBoundingClientRect()
      return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 &&
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })
    if (!hit) issues.push(['hit', selector])
  }
  assert.deepEqual(issues, [], kind + ' ' + JSON.stringify(issues))
  console.log('PASS display recovery', kind, targets.length, managed ? 'compositor positioning' : 'native bounds')
}
