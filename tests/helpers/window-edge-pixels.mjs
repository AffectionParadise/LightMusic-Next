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
    const scale = dpi(hwnd) / 96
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
      // 分数 DPI 下 Chromium 的合成表面会向外取整。始终以物理客户区限定采样，按位图自身的行宽寻址。
      assert(reference.width >= width && reference.width <= width + 1 &&
        reference.height >= height && reference.height <= height + 1, name + ' capture size')
    } else {
      assert(inRange(pixel(width >> 1, height >> 1), fill), name + ' fill')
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
          assert(inRange(pixel(Math.abs(x - i), y), profile[i]), name + ' row ' + [x, y, i])
          assert(inRange(pixel(x, Math.abs(y - i)), profile[i]), name + ' column ' + [x, y, i])
        }
      }
    }
    if (reference) {
      const mismatch = checkAlphaRim(width, height, alpha, (i, j) => matches(i, j, pixel(i, j)))
      if (mismatch) {
        const { x: i, y: j } = mismatch
        issues.push({ name: 'panel', ...mismatch, alpha: alpha(i, j), rgb: pixel(i, j) })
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
        assert(line(i, j, Math.min(i, width + 1 - i) < 10 * scale), name + ' outer row ' + [i, j] + ' ' + outside(i, j))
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
      const fit = testSize(route, size, minimum)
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

async function checkStill(app, page, name, mode, { resizeBacking = false } = {}) {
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
    // 将色板排在被测窗口正后方，不改变焦点或用户窗口的相对顺序。
    await delay(350)
    await win.evaluate((w) => w.moveTop())
    assert(order(BigInt(backdrop), BigInt(handle), 0, 0, 0, 0, 0x13))
    const reference = mode === 'alpha' && await win.evaluate(async (w) => {
      const img = await w.webContents.capturePage()
      return { ...img.getSize(), data: img.toBitmap().toString('base64') }
    })
    if (reference) reference.data = Buffer.from(reference.data, 'base64')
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
