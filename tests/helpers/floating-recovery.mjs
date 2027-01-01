import assert from 'node:assert/strict'
import { join } from 'node:path'

// 仅在隔离的 Electron 进程内切换屏幕枚举，保留系统返回的旧主屏和旧匹配结果。
// Wayland 的全局坐标由合成器管理，仍要核对客户区、可见性和实际命中。
export async function auditFloatingWindow(app, kind, targets) {
  const managed = process.env.LIGHTMUSIC_UI_DESKTOP === 'wayland'
  const strictPip = kind === 'pip' && process.platform === 'win32'
  const edges = strictPip && process.argv.includes('--pip-edges')
  const surfaces = await Promise.all(targets.map(async ([page, selector]) => ({
    page, selector, win: await app.browserWindow(page)
  })))
  const wait = ms => surfaces[0].page.waitForTimeout(ms)
  const issues = []
  const firstBounds = new Map()
  const initial = await Promise.all(surfaces.map(({ win }) => win.evaluate(b => b.getContentBounds())))
  const frame = async page => page.evaluate(() =>
    new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  async function measure(stage, area) {
    for (const [index, { win, page, selector }] of surfaces.entries()) {
      const { bounds, outer, visible } = await win.evaluate(b => ({
        bounds: b.getContentBounds(), outer: b.getBounds(), visible: b.isVisible() && !b.isMinimized()
      }))
      const inset = ({ x, y, width, height }) => Math.min(
        x - area.x, y - area.y, area.x + area.width - x - width, area.y + area.height - y - height)
      const { width, height } = bounds
      const margin = inset(bounds)
      console.log('BACKEND', kind, stage, selector, JSON.stringify({ bounds, outer, visible, margin }))
      // 位置恢复允许读回取整，越过工作区则连 1 DIP 也不能放行。
      if (process.platform === 'win32' && (kind === 'pip' || kind === 'mini') && Math.min(margin, inset(outer)) < 0)
        issues.push(['edge', stage, outer, bounds, area])
      if (edges && stage.endsWith('-first')) firstBounds.set(page, bounds)
      if (edges && stage.endsWith('-settled')) {
        const first = firstBounds.get(page)
        if (['x', 'y', 'width', 'height'].some(k => bounds[k] !== first[k]))
          issues.push(['jump', stage, first, bounds])
      }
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
      if (edges && stage.endsWith('settled')) {
        await page.locator('.pip-player').hover()
        await page.locator('.pip-play').click({ trial: true })
        // 短片循环时进度组件随会话重新挂载。查找、量取和命中要在同一帧完成，不能读上轮已经卸载的按钮。
        const controls = await page.evaluate(() => Array.from(document.querySelectorAll('.pip-chrome button'), el => {
          const r = el.getBoundingClientRect()
          const x = r.left + r.width / 2, y = r.top + r.height / 2
          // 圆形按钮的四个角本来就不命中，检查中心和四个方向向内 4 像素处。
          const hit = [[x, y], [r.left + 4, y], [r.right - 4, y], [x, r.top + 4], [x, r.bottom - 4]]
            .every(([a, b]) => el.contains(document.elementFromPoint(a, b)))
          const inside = r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight
          return { name: el.getAttribute('data-tip') ?? el.className, icon: el.matches('.btn'),
            width: r.width, height: r.height, hit, inside }
        }))
        const icons = controls.filter(c => c.icon)
        const invalid = controls.filter(c => !c.hit || !c.inside ||
          (c.icon && (Math.abs(c.width - c.height) > 0.1 || c.width < 32)))
        console.log('PIP-CONTROLS', stage, icons.map(c => c.width + '×' + c.height).join(' '), '异常', invalid.length)
        if (icons.length < 8 || controls.length < 10 || invalid.length)
          issues.push(['controls', stage, controls.length, icons.length, invalid])
        if (process.env.LIGHTMUSIC_SHOTS)
          await page.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, 'pip-' + stage + '.png') })
      }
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
      compact(area) {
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
      const sizes = [{ x: 52, y: 70, width: 408, height: 262 }]
      if (edges) sizes.push(
        { x: 51, y: 73, width: 407, height: 261 },
        { x: 53, y: 71, width: 321, height: 201 },
        { x: 55, y: 75, width: 320, height: 180 })
      for (const [index, area] of sizes.entries()) {
        const reported = await app.evaluate((_, box) => globalThis.floatAudit.compact(box), area)
        assert.deepEqual(reported, area)
        if (edges) {
          await wait(350)
          await measure('compact-' + index + '-first', area)
        }
        await wait(edges ? 810 : 1160)
        await measure(edges ? 'compact-' + index + '-settled' : 'compact', area)
      }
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
