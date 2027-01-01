// 桌面合成包含系统标题栏、轮廓和缩放边界。只采集独立测试窗口，不保存屏幕图像。
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { desktopProbe } from './main-corner-scan.mjs'
import { blended, checkAlphaRim, checkRim, inRange } from './window-rim.mjs'
import { capabilities, scenes, testSize } from './window-motion-model.mjs'

const user = koffi.load('user32.dll')
const gdi = koffi.load('gdi32.dll')
const ctx = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
const client = user.func('int __stdcall GetClientRect(uintptr_t,void*)')
const origin = user.func('int __stdcall ClientToScreen(uintptr_t,void*)')
const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
const rect = user.func('int __stdcall GetWindowRect(uintptr_t,void*)')
const region = user.func('int __stdcall GetWindowRgn(uintptr_t,uintptr_t)')
const make = gdi.func('uintptr_t __stdcall CreateRectRgn(int,int,int,int)')
const contains = gdi.func('int __stdcall PtInRegion(uintptr_t,int,int)')
const release = gdi.func('int __stdcall DeleteObject(uintptr_t)')
const target = user.func('uintptr_t __stdcall WindowFromPoint(int64)')
const ancestor = user.func('uintptr_t __stdcall GetAncestor(uintptr_t,uint32)')
const below = user.func('uintptr_t __stdcall GetWindow(uintptr_t,uint32)')
const order = user.func('int __stdcall SetWindowPos(uintptr_t,uintptr_t,int,int,int,int,uint32)')
const thread = user.func('uint32 __stdcall GetWindowThreadProcessId(uintptr_t,void*)')
const className = user.func('int __stdcall GetClassNameW(uintptr_t,void*,int)')
const attribute = koffi.load('dwmapi.dll')
  .func('int32 __stdcall DwmGetWindowAttribute(uintptr_t,uint32,void*,uint32)')
const board = [29, 29, 29]
const fill = [75, 58, 27]
const { percent } = JSON.parse(process.env.LIGHTMUSIC_WINDOW_AUDIT || '{}')

export async function frameOrigin(app, win) {
  const handle = await win.evaluate((w) => {
    const h = w.getNativeWindowHandle()
    return String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
  })
  const old = ctx(-4n)
  const box = Buffer.alloc(16)
  try {
    assert(rect(BigInt(handle), box))
  } finally {
    ctx(old)
  }
  return app.evaluate(({ screen }, xy) => screen.screenToDipPoint(xy), {
    x: box.readInt32LE(), y: box.readInt32LE(4)
  })
}

function measure(hwnd, mode, reference, name, edge) {
  const old = ctx(-4n)
  const scan = desktopProbe()
  const mask = make(0, 0, 0, 0)
  try {
    const box = Buffer.alloc(16)
    const point = Buffer.alloc(8)
    assert(mask && client(hwnd, box) && origin(hwnd, point))
    const width = box.readInt32LE(8)
    const height = box.readInt32LE(12)
    const x = point.readInt32LE()
    const y = point.readInt32LE(4)
    // 系统标题栏与 DWM 圆角服从原生 DPI。只有应用自绘的圆角和透明轮廓跟随强制设备比例。
    const scale = percent && ['clip', 'soft', 'alpha'].includes(mode) ? percent / 100 : dpi(hwnd) / 96
    assert(width > 40 && height > 20 && scale > 0)
    assert(rect(hwnd, box))
    const dx = x - box.readInt32LE()
    const dy = y - box.readInt32LE(4)
    const shape = region(hwnd, mask)
    if (mode !== 'alpha' && mode !== 'flat') {
      for (const u of [0.1, 0.9]) {
        for (const v of [0.2, 0.8]) {
          point.writeInt32LE(x + Math.round(u * width))
          point.writeInt32LE(y + Math.round(v * height), 4)
          assert.equal(BigInt(ancestor(target(point.readBigInt64LE()), 2)), hwnd, name + ' occluded')
        }
      }
    }
    if (mode === 'system' || edge) assert.equal(shape, 0, name)
    if (mode === 'clip' || mode === 'soft') assert.equal(shape, 3, name)
    const read = (bounds) => {
      const { pixels, stride } = scan.read(bounds, true)
      return (i, j) => {
        const k = (j * stride + i) * 4
        return [pixels[k + 2], pixels[k + 1], pixels[k]]
      }
    }
    const smooth = mode === 'system' || mode === 'soft' || edge
    const outside = smooth || mode === 'clip'
      ? read([x - 1, y - 1, width + 2, height + 2]) : undefined
    const pixel = outside ? (i, j) => outside(i + 1, j + 1) : read([x, y, width, height])
    // 深浅材质的系统投影浓度不同。用同一帧紧挨切角的衬底来比对，不把阴影误报成黑点。
    const shadow = (i, j) => outside(i < width / 2 ? 0 : width + 1, j < height / 2 ? 0 : height + 1)
    const radius = Math.ceil(26 * scale)
    if (reference) {
      // Chromium 先按整 DIP 分配视口，再转换为物理像素。验证实际位图行距，逐像素检查整个客户区。
      const fits = (value, extent, viewport) => value >= extent && value - extent <= Math.ceil(scale) &&
        (value === extent || value === Math.ceil(viewport) || value === Math.floor(viewport))
      assert(fits(reference.width, width, reference.viewport[0]) && fits(reference.height, height, reference.viewport[1]) &&
        reference.data.length === reference.width * reference.height * 4,
        name + ' 位图与客户区不符 ' + [reference.width, reference.height, width, height, ...reference.viewport, scale])
      if (name.startsWith('mini alpha')) {
        assert(reference.mini && Math.abs(reference.mini[0] - width) < 0.5 && Math.abs(reference.mini[1] - height) < 0.5,
          name + ' 迷你窗外壳未贴合客户区 ' + [reference.mini, width, height])
      }
    } else {
      const center = pixel(width >> 1, height >> 1)
      assert(inRange(center, fill), name + ' 中心测试色不符 ' + center + ' 客户区 ' + [x, y, width, height])
      if (outside) {
        for (const i of [0, width - 1]) for (const j of [0, height - 1]) {
          assert(inRange(shadow(i, j), [17, 17, 17], board), name + ' shadow ' + [i, j])
          assert(inRange(pixel(i, j), shadow(i, j)), name + ' corner ' + [i, j] + ' ' + pixel(i, j))
        }
      }
    }
    const alpha = (i, j) => reference.data[(j * reference.width + i) * 4 + 3]
    function matches(i, j, rgb) {
      if (shape && !contains(mask, i + dx, j + dy)) {
        // 允许裁掉外侧投影，但不能把面板本身也裁掉。
        if (reference && alpha(i, j) >= 160) return false
        return inRange(rgb, board, board, 10)
      }
      if (reference) {
        // Chromium 位图是预乘 BGRA。保留控件设计中的半透明边框和阴影，只比较合成时新增的偏差。
        const k = (j * reference.width + i) * 4
        const { data } = reference
        const back = 29 * (1 - data[k + 3] / 255)
        const expected = [data[k + 2] + back, data[k + 1] + back, data[k] + back]
        return inRange(rgb, expected, expected, 10)
      }
      const nearSide = Math.min(i, width - 1 - i) < 10 * scale
      const curve = nearSide && Math.min(j, height - 1 - j) < 10 * scale
      // 带标题栏的系统窗下圆角同时占用客户区和边框，下方按完整外框统一验证。
      if (mode === 'native' && nearSide && height - j < 10 * scale) return true
      if (edge && j === 0 && !nearSide) return inRange(rgb, edge)
      if (edge && curve && (inRange(rgb, edge, shadow(i, j)) || inRange(rgb, edge, fill))) return true
      return inRange(rgb, fill, curve && smooth ? shadow(i, j) : fill)
    }
    const issues = checkRim({ width, height, radius, pixel, expected: matches })
    if (mode === 'soft') {
      // 分数缩放下 capturePage 会重采样最后一行。用实色测试面直接比较屏幕上八条圆角切线。
      const reach = Math.ceil(10 * scale)
      const profile = Array.from({ length: reach }, (_, i) => pixel(i, 0))
      assert(profile.some((rgb) => !inRange(rgb, board) && !inRange(rgb, fill)), name + ' antialias')
      for (const x of [0, width - 1]) for (const y of [0, height - 1]) {
        for (let i = 0; i < reach; i++) {
          const row = pixel(Math.abs(x - i), y)
          const column = pixel(x, Math.abs(y - i))
          const mismatch = ' ' + [x, y, i] + ' expected ' + profile[i] + ' actual '
          assert(inRange(row, profile[i]), name + ' row' + mismatch + row)
          assert(inRange(column, profile[i]), name + ' column' + mismatch + column)
        }
      }
    }
    if (reference) {
      const mismatch = checkAlphaRim(width, height, alpha, (i, j) => matches(i, j, pixel(i, j)))
      if (mismatch) {
        const { x: i, y: j } = mismatch
        const k = (j * reference.width + i) * 4
        issues.push({ name: 'panel', ...mismatch, alpha: alpha(i, j), rgb: pixel(i, j),
          source: [...reference.data.subarray(k, k + 4)], size: [width, height, reference.width, reference.height],
          clipped: !!shape && !contains(mask, i + dx, j + dy) })
      }
    }
    if (outside) {
      // 外侧阴影只能使衬底变暗。整窗材质的轮廓位于左右和底部的第一个外侧像素。
      const line = (i, j, corner) => {
        const rgb = outside(i, j)
        if (!edge || !j) return rgb.every((v) => v <= 36)
        return inRange(rgb, edge, corner ? [17, 17, 17] : edge)
      }
      for (const j of [0, height + 1]) for (let i = 0; i <= width + 1; i++)
        assert(line(i, j, Math.min(i, width + 1 - i) < 10 * scale),
          name + ' outer row ' + [i, j] + ' ' + outside(i, j) + ' expected ' + edge)
      for (const i of [0, width + 1]) for (let j = 1; j <= height; j++)
        assert(line(i, j, Math.min(j, height + 1 - j) < 10 * scale), name + ' outer column ' + [i, j] + ' ' + outside(i, j))
    }
    if (mode === 'native') {
      // 有系统标题栏时还要检查实际外框。保留系统一像素线条，边框色与标题栏色从同一窗口取样。
      assert.equal(attribute(hwnd, 9, box, 16), 0)
      const left = box.readInt32LE()
      const top = box.readInt32LE(4)
      const w = box.readInt32LE(8) - left
      const h = box.readInt32LE(12) - top
      const outer = read([left, top, w, h])
      const caption = outer(w >> 1, 4)
      const border = outer(w >> 1, 0)
      const r = Math.ceil(10 * scale)
      issues.push(...checkRim({ width: w, height: h, radius: r, pixel: outer, expected(i, j, rgb) {
        const side = Math.min(i, w - 1 - i)
        const end = Math.min(j, h - 1 - j)
        const base = j < y - top ? caption : fill
        if (side < r && end < r)
          return blended(rgb, board, base) || blended(rgb, board, border) || blended(rgb, base, border)
        if (side === 0 || end === 0) return inRange(rgb, border)
        return inRange(rgb, base)
      } }))
    }
    assert.deepEqual(issues, [], name + ' ' + JSON.stringify(issues))
    console.log('PASS', name, width, height, scale, mode)
  } finally {
    if (mask) release(mask)
    scan.close()
    ctx(old)
  }
}

export async function checkWindowPixels(app, page, name, mode, options = {}) {
  const motion = process.env.LIGHTMUSIC_WINDOW_AUDIT && Object.hasOwn(scenes, name)
  if (motion) {
    const { route } = JSON.parse(process.env.LIGHTMUSIC_WINDOW_AUDIT)
    const win = await app.browserWindow(page)
    const { size, minimum, resizable } = await win.evaluate(w => ({
      size: w.getSize(), minimum: w.getMinimumSize(), resizable: w.isResizable()
    }))
    if (capabilities(name, { resizable }).resize) {
      const fit = testSize(route, size, minimum, percent)
      if (fit.some((v, i) => size[i] !== v)) {
        await win.evaluate((w, values) => { w.setSize(...values); w.center() }, fit)
        await delay(350)
      }
    }
  }
  await checkStill(app, page, name, mode, options)
  if (motion) {
    const { checkMotion } = await import('./window-motion.mjs')
    await checkMotion(app, page, name, (label, maximized) =>
      checkStill(app, page, name + ' ' + label, maximized ? 'flat' : mode))
  }
}

// 分数缩放时 capturePage 会按 DIP 重新取样，个别边缘颜色与实际提交的像素不同。
// 从被测窗口读取合成表面，保留透明通道和原始行距。连接仅用于当前独立测试窗，不保存图像。
async function surfaceReference(app, win, page) {
  const layout = await page.evaluate(() => {
    const box = document.querySelector('.mini')?.getBoundingClientRect()
    const physical = (width, height) => [width * devicePixelRatio, height * devicePixelRatio]
    return { viewport: physical(innerWidth, innerHeight), mini: box && physical(box.width, box.height) }
  })
  const frame = await app.evaluate(async ({ nativeImage }, w) => {
    const debuggerClient = w.webContents.debugger
    debuggerClient.attach('1.3')
    try {
      const { data } = await debuggerClient.sendCommand('Page.captureScreenshot', {
        format: 'png', fromSurface: true, captureBeyondViewport: false
      })
      const image = nativeImage.createFromBuffer(Buffer.from(data, 'base64'))
      return { ...image.getSize(), data: image.toBitmap().toString('base64') }
    } finally {
      debuggerClient.detach()
    }
  }, win)
  return { ...frame, ...layout, data: Buffer.from(frame.data, 'base64') }
}

async function checkStill(app, page, name, mode, { resizeBacking = false, layers } = {}) {
  const win = await app.browserWindow(page)
  if (mode === 'native') {
    // 指针停在系统标题栏按钮上时，悬停色会延伸到第一行。只挪动测试窗口，保留用户的指针位置。
    await app.evaluate(({ screen }, w) => {
      const bounds = w.getBounds()
      const { x, y, width, height } = bounds
      const cursor = screen.getCursorScreenPoint()
      if (cursor.x < x || cursor.x >= x + width || cursor.y < y || cursor.y >= w.getContentBounds().y) return
      const work = screen.getDisplayMatching(bounds).workArea
      const bottom = work.y + work.height - height
      const next = cursor.y - work.y > bottom - cursor.y ? work.y : bottom
      w.setPosition(x, Math.max(work.y, next))
    }, win)
  }
  const [handle, backdrop] = await win.evaluate(async (w, mode) => {
    if (w.isMinimized()) throw Error('被测窗口已最小化，无法核对桌面像素')
    if (!w.isVisible() || w.getOpacity() !== 1) throw Error('Window not ready')
    const { x, y, width, height } = w.getBounds()
    w.testTop = w.isAlwaysOnTop()
    if (!w.testTop) w.setAlwaysOnTop(true)
    const board = new w.constructor({
      show: false, frame: false, thickFrame: false, focusable: false, skipTaskbar: true,
      hasShadow: false, backgroundColor: '#1d1d1d', alwaysOnTop: true,
      parent: w.getParentWindow() ?? undefined,
      x: x - 20, y: y - 20, width: width + 40, height: height + 40
    })
    w.testBoard = board
    await board.loadURL('data:text/html,<style>html{background:%231d1d1d}</style>')
    // 透明主窗先按原画面检查。测量圆角对称性时去掉实色层下的渐变，防止各角不同的底色参与混合。
    if (mode !== 'alpha') w.testFill = await w.webContents.insertCSS(`
      ${mode === 'soft' ? 'html > body { opacity: 0 !important }' : ''}
      html::after { content: ""; position: fixed; inset: 0; background: #4b3a1b;
        z-index: 2147483647; pointer-events: none; }`)
    board.showInactive()
    w.moveTop()
    return [w, board].map((item) => {
      const h = item.getNativeWindowHandle()
      return String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE())
    })
  }, mode)
  try {
    // 先把衬底排在被测窗口正后方，再等桌面合成稳定。取样前才调换层级会读到上一帧的衬底。
    const stack = () => {
      // 不激活参照板，也不改变所属主窗顺序。系统焦点变化时重新确认两个测试窗口的相对位置。
      assert(order(BigInt(handle), -1n, 0, 0, 0, 0, 0x213))
      assert(order(BigInt(backdrop), BigInt(handle), 0, 0, 0, 0, 0x213))
    }
    stack()
    await delay(350)
    assert(await win.evaluate(w => !w.isMinimized() && w.isVisible()), name + ' 取样期间窗口不可见')
    // 往返切换材质和最大化时等待定位层提交，避免把测试面尚未显示的旧帧用作静态基准。
    const settled = async () => {
      stack()
      // 歌词窗经过指针时，编辑边框和工具栏会独立淡入淡出。静态比对需在同一显示状态下读取两份像素。
      await page.waitForFunction(() => new Promise(resolve => {
        const stable = () => !document.querySelector('.desktop')?.getAnimations({ subtree: true })
          .some(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime))
        requestAnimationFrame(() => {
          const ready = stable()
          requestAnimationFrame(() => resolve(ready && stable()))
        })
      }), null, { timeout: 3000 })
    }
    if (layers) {
      // 原生衬底的创建和释放会改变指针命中。先放好衬底，再在同一次交互中逐层测量。
      assert.equal(mode, 'alpha')
      await layers(async label => {
        await settled()
        const surface = await surfaceReference(app, win, page)
        try {
          measure(BigInt(handle), mode, surface, label)
        } catch (error) {
          console.error('层级复核', await page.evaluate(() => [document.hasFocus(), document.querySelector('.desktop')?.className,
            !!document.querySelector('.control-hint:popover-open'), !!document.querySelector('.desk-choices')]),
          BigInt(below(BigInt(handle), 2)) === BigInt(backdrop), await win.evaluate(w => w.isAlwaysOnTop()))
          throw error
        }
      })
      return
    }
    if (percent || name.startsWith('desktop ')) await settled()
    const reference = mode === 'alpha' && await surfaceReference(app, win, page)
    let edge
    if (mode === 'material') {
      const color = await page.locator('main').first().evaluate((el) => getComputedStyle(el).getPropertyValue('--base').trim())
      assert.match(color, /^#[\da-f]{6}$/i)
      edge = [...Buffer.from(color.slice(1), 'hex')]
    }
    measure(BigInt(handle), mode, reference, name, edge)
    if (resizeBacking) {
      // 只向隔离实例模拟获得焦点后的放大通知，不向用户桌面发送鼠标输入。
      await win.evaluate((w) => {
        const { width, height } = w.getBounds()
        w.isFocused = () => true
        try {
          w.emit('will-resize', {}, { width: width + 100, height: height + 100 })
        } finally {
          delete w.isFocused
        }
      })
      const hwnd = BigInt(handle)
      const layer = below(hwnd, 2) // GW_HWNDNEXT 为下一个堆叠窗口。
      const text = Buffer.alloc(64)
      assert.equal(thread(layer, null), thread(hwnd, null))
      assert.equal(text.toString('utf16le', 0, 2 * className(layer, text, 32)), 'Static')
      measure(hwnd, mode, reference, 'resize backing')
      await delay(550)
      assert.notEqual(below(hwnd, 2), layer, 'resize backing still present')
    }
  } finally {
    await win.evaluate(async (w) => {
      w.testBoard.destroy()
      if (!w.testTop) w.setAlwaysOnTop(false)
      if (w.testFill) await w.webContents.removeInsertedCSS(w.testFill)
      delete w.testTop
      delete w.testBoard
      delete w.testFill
    })
  }
}
