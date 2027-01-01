import assert from 'node:assert/strict'
import { release } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'
import { desktopProbe } from './main-corner-scan.mjs'
import { centered } from './window-hardware.mjs'
import {
  capabilities, checkEvidence, frameDefect, itinerary, motionBands, pathBetween, registration,
  reversals, rimSpeck, scenes, stressPath
} from './window-motion-model.mjs'

const user = koffi.load('user32.dll')
const gdi = koffi.load('gdi32.dll')
const context = user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')
const client = user.func('int __stdcall GetClientRect(uintptr_t,void*)')
const origin = user.func('int __stdcall ClientToScreen(uintptr_t,void*)')
const dpi = user.func('uint32 __stdcall GetDpiForWindow(uintptr_t)')
const rect = user.func('int __stdcall GetWindowRect(uintptr_t,void*)')
const region = user.func('int __stdcall GetWindowRgnBox(uintptr_t,void*)')
const mask = user.func('int __stdcall GetWindowRgn(uintptr_t,uintptr_t)')
const make = gdi.func('uintptr_t __stdcall CreateRectRgn(int,int,int,int)')
const readMask = gdi.func('uint32 __stdcall GetRegionData(uintptr_t,uint32,void*)')
const dispose = gdi.func('int __stdcall DeleteObject(uintptr_t)')
const place = user.func('int __stdcall SetWindowPos(uintptr_t,uintptr_t,int,int,int,int,uint32)')
const monitor = user.func('uintptr_t __stdcall MonitorFromWindow(uintptr_t,uint32)')
const info = user.func('int __stdcall GetMonitorInfoW(uintptr_t,void*)')
const pressed = user.func('int16 __stdcall GetAsyncKeyState(int)')
const owner = user.func('uint32 __stdcall GetWindowThreadProcessId(uintptr_t,void*)')

// 歌词拖动时，工具栏和阅读区共同组成原生裁剪区。阅读区横贯窗口，工具栏只占中段。
function readingRect(hwnd, box) {
  if (region(hwnd, box) === 2) return box
  const handle = make(0, 0, 0, 0)
  assert(handle)
  try {
    assert(mask(hwnd, handle) >= 2, '桌面歌词尚未显示阅读区')
    const bytes = readMask(handle, 0, null)
    assert(bytes >= 48 && bytes <= 4096)
    const data = Buffer.alloc(bytes)
    assert.equal(readMask(handle, bytes, data), bytes)
    let widest = data.subarray(32, 48)
    const width = b => b.readInt32LE(8) - b.readInt32LE()
    for (let i = 48; i + 16 <= bytes; i += 16) {
      const rect = data.subarray(i, i + 16)
      if (width(rect) > width(widest)) widest = rect
    }
    return widest
  } finally {
    dispose(handle)
  }
}

function geometry(hwnd, name) {
  const box = Buffer.alloc(104)
  const point = Buffer.alloc(8)
  function bounds(content = false) {
    assert((content ? client : rect)(hwnd, box), '窗口已关闭')
    const x = box.readInt32LE(), y = box.readInt32LE(4)
    const width = box.readInt32LE(8) - x, height = box.readInt32LE(12) - y
    if (!content) return [x, y, width, height]
    assert(origin(hwnd, point.fill(0)))
    return [point.readInt32LE(), point.readInt32LE(4), width, height]
  }
  function display() {
    box.writeUInt32LE(box.length)
    assert(info(monitor(hwnd, 0), box))
    return box.toString('utf16le', 40).split('\0')[0]
  }
  function surface() {
    const content = bounds(true)
    if (name !== 'desktop lyrics') return content
    // 桌面歌词空闲时只保留文字所在的矩形。外部留白是用户桌面，不能把它当成歌词的边缘。
    const [x, y] = bounds()
    const area = readingRect(hwnd, box)
    // 分数缩放时 setShape 可能将末端向外取整。客户区以外的那一列属于桌面，不能采作歌词边缘。
    const [cx, cy, width, height] = content
    const left = Math.max(cx, x + area.readInt32LE()), top = Math.max(cy, y + area.readInt32LE(4))
    const right = Math.min(cx + width, x + area.readInt32LE(8))
    const bottom = Math.min(cy + height, y + area.readInt32LE(12))
    return [left, top, right - left, bottom - top]
  }
  const process = Buffer.alloc(4)
  assert(owner(hwnd, process))
  const id = process.readUInt32LE()
  function change([x, y, width, height]) {
    // 拒绝继续操作已被其他进程复用的原生句柄。只移动测试窗口，不发送输入或抢焦点。
    assert(owner(hwnd, process) && process.readUInt32LE() === id, '测试窗口已被替换')
    assert(place(hwnd, 0, x, y, width || 0, height || 0, width ? 0x14 : 0x15))
  }
  return { bounds, display, change, surface }
}

// 屏幕之间可能有不能显示的空洞。仅读取四角都在活动桌面内的客户区。
// 几何信息在合成期间发生变化的帧另计，禁止将没有有效样本的场景记为通过。
function sampler(scan, geometry, route, item, depth) {
  const inside = (x, y) => route.some(d => x >= d.left && x < d.right && y >= d.top && y < d.bottom)
  return (phase) => {
    scan.flush()
    const box = geometry.surface()
    const [x, y, width, height] = box
    if (width < 20 || height < 20 || ![x, x + width - 1].every(i =>
      [y, y + height - 1].every(j => inside(i, j)))) {
      item.excluded++
      return 0
    }
    const { pixels, stride } = scan.read(box)
    if (geometry.surface().some((v, i) => v !== box[i])) {
      item.excluded++
      return 0
    }
    const k = ((height >> 1) * stride + (width >> 1)) * 4
    const middle = [pixels[k + 2], pixels[k + 1], pixels[k]]
    const bands = motionBands(pixels, stride, width, height)
    const expected = depth()
    const { aligned, marks } = registration(pixels, stride, width, height, expected)
    const visit = item.visits.at(-1)
    const exposed = (phase === '最大化' || phase === '还原') && bands.some(b => b[2] > 95)
    // 系统先回报最大化终点，再把画面放大到工作区。衬底色可证明最外一行还在画面之外。
    // 已覆盖后又露出衬底必须报错。无论定位线如何，黑白帧和已对齐的黑白边仍单独判定。
    const entering = exposed && !visit[phase === '最大化' ? 'maxFrames' : 'restoreFrames']
    const fault = frameDefect(bands, phase === '手动拖动' ? [] : middle) ||
      (exposed && !entering ? '覆盖后重新露出衬底' : undefined) ||
      (aligned && phase !== '手动拖动' ? rimSpeck(pixels, stride, width, height, expected) : undefined)
    if (entering && !fault) {
      visit.backdropFrames = (visit.backdropFrames ?? 0) + 1
      item.excluded++
      return 0
    }
    if (!aligned && fault !== '白帧' && fault !== '黑帧' && !(exposed && !entering)) {
      item.excluded++
      const missed = visit.missed ??= {}
      if (!missed[phase]) missed[phase] = { marks, expected, count: 0 }
      missed[phase].count++
      if (fault && item.unaligned.length < 12) item.unaligned.push({ phase, box, fault, marks, expected, middle })
      return 0
    }
    if (fault && item.defects.length < 12)
      item.defects.push({ phase, box, fault, marks, expected, middle, bands })
    item.frames++
    return 1
  }
}

async function until(predicate, reason, limit = 4000) {
  const end = performance.now() + limit
  do {
    if (await predicate()) return
    await delay(20)
  } while (performance.now() < end)
  throw Error(reason)
}

// 辅助拖动只观察测试窗口。操作者亲自拖动，不改变鼠标位置或模拟按键。
async function watchDrag(win, page, geometry, target, sample, visit, name) {
  console.log('请在 60 秒内用鼠标将' + scenes[name] + '拖到 ' + target.name + ' 的中央，松开鼠标。')
  const before = geometry.bounds()
  let down = false
  // 桌面歌词等自绘手柄用指针捕获移动，不进入系统标题栏的移动循环。
  await page.evaluate(() => {
    const abort = new AbortController()
    const state = { abort, capture: null, ended: false }
    window.edgePointer = state
    const options = { capture: true, signal: abort.signal }
    addEventListener('gotpointercapture', e => {
      if (e.isTrusted && e.buttons === 1) state.capture = e.pointerId
    }, options)
    addEventListener('lostpointercapture', e => {
      if (e.isTrusted && state.capture === e.pointerId) state.ended = true
    }, options)
  })
  try {
    await until(async () => {
      const active = pressed(1) < 0
      const frame = geometry.bounds()
      if (active && (frame[0] !== before[0] || frame[1] !== before[1])) {
        down = true
        visit.moveFrames += sample('手动拖动')
      }
      if (!down || active || geometry.display() !== target.name) return false
      return await win.evaluate(w => w.edgeMoves.enter > 0 && w.edgeMoves.exit > 0) ||
        await page.evaluate(() => window.edgePointer.ended)
    }, '未检测到本窗口完整的鼠标跨屏拖动', 60000)
    visit.dragged = true
    if (name === 'desktop lyrics') {
      console.log('请将指针移出歌词区域，等待工具栏收起。')
      await page.locator('.desktop.editing').waitFor({ state: 'hidden', timeout: 15000 })
    }
  } finally {
    if (!page.isClosed()) await page.evaluate(() => {
      window.edgePointer.abort.abort()
      delete window.edgePointer
    })
  }
}

// 桌面歌词在主进程保存阅读区和所属屏。仅移动 HWND 会在下一次排版时跳回原屏。
async function moveWindow(app, page, name, geometry, points, visit, sample, rapid) {
  const observed = new Set()
  const desk = name === 'desktop lyrics'
  const [x, y, w, h] = geometry.bounds()
  const positions = [x]
  const started = performance.now()
  const path = desk && await app.evaluate(({ screen }, points) =>
    points.map(([x, y]) => screen.screenToDipPoint({ x, y })),
  [[x, y], ...points].map(([l, t]) => [l + (w >> 1), t + (h >> 1)]))
  const send = (type, point) => page.evaluate(action => window.light.desk(action), { type, ...point })
  if (desk) await send('move', path[0])
  try {
    for (const [i, position] of points.entries()) {
      if (desk) await send('drag', path[i + 1])
      else geometry.change(position)
      await delay(rapid ? 2 : 12)
      visit.moveFrames += sample('原生移窗')
      const actual = geometry.bounds()
      positions.push(actual[0])
      observed.add(actual.slice(0, 2).join(','))
    }
  } finally {
    if (desk) await send('end')
  }
  visit.moveMs = Math.round(performance.now() - started)
  visit.moveReversals = reversals(positions)
  visit.moveDistance = positions.slice(1).reduce((n, x, i) => n + Math.abs(x - positions[i]), 0)
  assert(observed.size > 1, '测试窗口实际位置未改变')
}

async function resize(geometry, visit, screen, sample, limits, name, rounds, fitGuide) {
  const [x, y, w, h] = geometry.bounds()
  const scale = visit.pixelRatio / visit.zoom
  const max = limits.maximum[0] ? Math.floor(limits.maximum[0] * scale) : Infinity
  const room = Math.min(screen.work.right - x - w - 5, max - w)
  const dx = room >= 16 ? Math.min(64, room) : -Math.min(64, w - Math.ceil(limits.minimum[0] * scale))
  // 歌词和迷你窗口只提供左右拖柄，高度由工具栏和内容决定。
  const horizontal = name === 'desktop lyrics' || name.startsWith('mini ')
  const dy = horizontal || (limits.maximum[1] && limits.maximum[1] === limits.minimum[1]) ? 0 :
    Math.max(0, Math.min(42, screen.work.bottom - y - h - 5))
  const start = [w, h], end = [w + dx, h + dy]
  const sizes = new Set()
  const widths = [w]
  const legs = (rounds || 2) * 2
  // 快速反向后保留最早的取样，最后一轮在每个尺寸额外观察后续合成帧。
  for (let i = 0; i < legs; i++) {
    const [from, to] = i % 2 ? [end, start] : [start, end]
    for (const [width, height] of pathBetween(from, to, 6)) {
      geometry.change([x, y, width, height])
      await fitGuide()
      await delay(rounds ? 2 : 8)
      visit.resizeFrames += sample('连续缩放')
      if (i >= legs - 2) {
        await delay(45)
        visit.resizeFrames += sample('连续缩放')
      }
      const actual = geometry.bounds()
      widths.push(actual[2])
      sizes.add(actual.slice(2).join('×'))
    }
  }
  visit.sizes = sizes.size
  visit.resizeReversals = reversals(widths)
  visit.reversed = visit.resizeReversals > 0
}

async function maximize(app, win, page, name, geometry, visit, sample, check, rounds, fitGuide) {
  // 最大化期间窗口外侧可能是白色应用或黑色壁纸。用独立、不接收输入的参照板标识未覆盖区域。
  const work = await app.evaluate(({ screen }, w) => screen.getDisplayMatching(w.getBounds()).workArea, win)
  try {
    await win.evaluate(async (w, area) => {
      const board = new w.constructor({
        ...area, show: false, frame: false, thickFrame: false, hasShadow: false,
        focusable: false, skipTaskbar: true, alwaysOnTop: true, backgroundColor: '#277649'
      })
      w.edgeBoard = board
      board.setIgnoreMouseEvents(true)
      await board.loadURL('data:text/html,<style>html{background:%23277649}</style>')
      board.showInactive()
      w.moveTop()
    }, work)
    await delay(180)
    const before = geometry.bounds()
    visit.cycles = []
    for (let i = 0; i < (rounds || 1); i++) {
      await checkMaximize(win, page, name, geometry, visit, sample, check, before, fitGuide)
      const { maxFrames, restoreFrames, maxBounds, restoredBounds } = visit
      visit.cycles.push({ maxFrames, restoreFrames, maxBounds, restoredBounds })
    }
  } finally {
    if (!page.isClosed()) await win.evaluate(w => {
      w.edgeBoard?.destroy()
      delete w.edgeBoard
    })
  }
}

function mainScene(name) {
  return ['startup', 'compatibility', 'player acrylic', 'player transparent'].includes(name)
}

async function checkMaximize(win, page, name, geometry, visit, sample, check, before, fitGuide) {
  const main = mainScene(name)
  for (const large of [true, false]) {
    // 透明主窗与 Windows 10 有独立的精确还原逻辑，必须经标题栏所用命令进入。
    if (main) await page.evaluate(() => window.light.send({ type: 'max' }))
    else await win.evaluate((w, max) => max ? w.maximize() : w.unmaximize(), large)
    const phase = large ? '最大化' : '还原'
    const key = large ? 'maxFrames' : 'restoreFrames'
    visit[key] = 0
    await until(async () => {
      await fitGuide()
      visit[key] += sample(phase)
      return main ? page.evaluate(async max => (await window.light.initial()).maximized === max, large)
        : win.evaluate((w, max) => w.isMaximized() === max, large)
    }, phase + '状态未生效')
    for (let i = 0; i < 8; i++) {
      await delay(22)
      await fitGuide()
      visit[key] += sample(phase)
    }
    await delay(160)
    await fitGuide()
    visit[key] += sample(phase)
    const after = geometry.bounds()
    visit[large ? 'maxBounds' : 'restoredBounds'] = after
    if (large) {
      assert(after[2] > before[2] || after[3] > before[3], '最大化没有改变实际尺寸')
      visit.maximized = true
    } else {
      const exact = name === 'player transparent' || (main && Number(release().split('.')[2]) < 22000)
      assert(after.every((v, i) => Math.abs(v - before[i]) <= (exact ? 0 : 2)),
        '还原后物理边界漂移 ' + JSON.stringify({ before, after }))
      visit.restored = true
    }
    await check(phase, large)
  }
}

export async function checkMotion(app, page, name, check) {
  if (!Object.hasOwn(scenes, name)) return
  const { route, manual, percent, rounds } = JSON.parse(process.env.LIGHTMUSIC_WINDOW_AUDIT)
  const win = await app.browserWindow(page)
  const setup = await win.evaluate(w => {
    const h = w.getNativeWindowHandle()
    return {
      handle: String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE()),
      top: w.isAlwaysOnTop(), movable: w.isMovable(), resizable: w.isResizable(), zoom: w.webContents.getZoomFactor(),
      maximizable: w.isMaximizable(), minimum: w.getMinimumSize(), maximum: w.getMaximumSize()
    }
  })
  const hwnd = BigInt(setup.handle)
  const caps = capabilities(name, setup)
  const item = { name, caps, percent, rounds, visits: [], defects: [], unaligned: [], frames: 0, excluded: 0 }
  const old = context(-4n)
  const g = geometry(hwnd, name)
  const saved = g.bounds()
  const scan = desktopProbe()
  const scale = () => percent ? percent / 100 : dpi(hwnd) / 96
  const sample = sampler(scan, g, route, item, () => Math.max(1, Math.floor(4 * scale() * setup.zoom + 0.0001)))
  let layer, expandedReading = false
  // 分数倍率下，视口按整 DIP 向外取整会使右、下定位线多偏离两个物理像素。
  // 只为测试层指定实际客户区宽高，不调整窗口或应用内容，仍按原来的四边误差判定。
  const fractional = !!percent && percent % 100 !== 0
  let guideSize
  const fitGuide = async () => {
    if (!fractional) return
    const [, , width, height] = g.surface()
    if (guideSize?.width === width && guideSize.height === height) return
    guideSize = { width, height }
    await page.evaluate(({ width, height }) => {
      const style = document.documentElement.style
      style.setProperty('--audit-width', width / devicePixelRatio + 'px')
      style.setProperty('--audit-height', height / devicePixelRatio + 'px')
    }, guideSize)
  }
  // 实际内容在每次停稳后逐像素核对。过渡中使用深色测试面，避免视频、登录页或浅色主题被判作闪屏。
  const paint = async (guide = false, resizing = false) => {
    const reading = name === 'desktop lyrics'
    if (reading && !guide) {
      // 实际按下歌词拖柄会先展开整行阅读区。空闲时的文字裁剪会在重排时暂时失效，
      // 不能把移窗前测到的文字宽度继续用作缩放后的采样边界。手动模式由真实指针驱动。
      expandedReading = true
      await page.evaluate(() => window.light.desk({ type: 'tools' }))
      await until(() => Math.abs(g.surface()[2] - g.bounds(true)[2]) <= 1, '未展开歌词拖动区域')
    }
    let inset = 'inset:0;'
    if (reading) {
      // 125% 下 DOM 尺寸与原生区域可能相差两个物理像素。移窗时固定实际行宽，拖边时跟随布局。
      const scale = await page.evaluate(() => window.devicePixelRatio)
      const [, top, , height] = g.surface()
      const [, y, width] = g.bounds(true)
      const horizontal = resizing ? 'right:0;' : 'width:' + width / scale + 'px;'
      inset = 'left:0;' + horizontal + 'top:' + (top - y) / scale + 'px;height:' + height / scale + 'px;'
    }
    if (fractional) {
      await fitGuide()
      inset += 'width:var(--audit-width);height:var(--audit-height);'
    }
    layer = await win.evaluate((w, { guide, inset }) => w.webContents.insertCSS(
      'html::after {position:fixed; content:"";' + inset + 'box-sizing:border-box; border:4px solid #4b3a1b;' +
      'box-shadow:inset 0 0 0 3px #1263b1; background:' + (guide ? 'transparent' : '#4b3a1b') +
      '; z-index:2147483647; pointer-events:none}'), { guide, inset })
    await delay(140)
  }
  const clear = async () => {
    if (layer) await win.evaluate((w, key) => w.webContents.removeInsertedCSS(key), layer)
    layer = undefined
    if (guideSize) {
      await page.evaluate(() => {
        document.documentElement.style.removeProperty('--audit-width')
        document.documentElement.style.removeProperty('--audit-height')
      })
      guideSize = undefined
    }
    if (expandedReading) {
      // 经过真实指针时工具栏可能已经显示，不能只在主进程收起裁剪区域。
      await page.evaluate(() => window.light.desk({ type: document.querySelector('.desktop.editing') ? 'tools' : 'idle' }))
      expandedReading = false
    }
  }
  const inspect = async (phase, large) => {
    await clear()
    await delay(320)
    if (name === 'player transparent' && !large) {
      await page.waitForFunction(() => document.getAnimations().every(a =>
        a.playState !== 'running' || !Number.isFinite(a.effect?.getComputedTiming().endTime)), null, { timeout: 3000 })
    }
    await check(phase, large)
    await paint(false, phase === '移窗后')
  }
  try {
    await win.evaluate(w => {
      if (!w.isAlwaysOnTop()) w.setAlwaysOnTop(true)
      w.moveTop()
      w.edgeMoves = { dpi: [], enter: 0, exit: 0 }
      w.edgeHooks = []
      for (const [message, key] of [[0x2e0, 'dpi'], [0x231, 'enter'], [0x232, 'exit']]) {
        if (w.isWindowMessageHooked(message)) throw Error('窗口已绑定该系统消息')
        w.hookWindowMessage(message, wp => {
          if (key === 'dpi') w.edgeMoves.dpi.push(wp.readUInt16LE(0))
          else w.edgeMoves[key]++
        })
        w.edgeHooks.push(message)
      }
    })
    await paint()
    for (const [i, screen] of itinerary(route).entries()) {
      const visit = { display: '', dpi: 0, moveFrames: 0, resizeFrames: 0, notices: [] }
      item.visits.push(visit)
      const current = g.bounds()
      const target = centered(screen.work, current[2], current[3])
      await win.evaluate(w => { w.edgeMoves = { dpi: [], enter: 0, exit: 0 } })
      if (i && manual && caps.drag) {
        await clear()
        await paint(true)
        await watchDrag(win, page, g, screen, sample, visit, name)
        await clear()
        await paint()
      } else {
        const begin = current.slice(0, 2)
        // 同屏初次检查也要真正移动，不能用重复读取同一个位置代替移动采样。
        const via = i ? target : [target[0] + 22, target[1]]
        const points = rounds ? stressPath(begin, target, screen.work, current.slice(2), rounds)
          : [...pathBetween(begin, via, i ? 28 : 8), ...pathBetween(via, target, 6)]
        await moveWindow(app, page, name, g, points, visit, sample, rounds)
      }
      await until(() => g.display() === screen.name && dpi(hwnd) === screen.dpi, '未到达目标屏幕或实际 DPI 不符')
      if (i && name !== 'desktop lyrics') g.change(centered(screen.work, ...g.bounds().slice(2)))
      await delay(360)
      visit.display = g.display()
      visit.dpi = dpi(hwnd)
      visit.zoom = await win.evaluate(w => w.webContents.getZoomFactor())
      visit.pixelRatio = await page.evaluate(() => window.devicePixelRatio)
      assert(Math.abs(visit.pixelRatio / visit.zoom - scale()) < 0.01, '实际渲染比例与目标不符')
      visit.notices = await win.evaluate(w => w.edgeMoves.dpi)
      visit.bounds = g.bounds()
      await inspect('移窗后')
      if (caps.resize) {
        await resize(g, visit, screen, sample, setup, name, rounds, fitGuide)
        await inspect('连续缩放后')
      }
      if (caps.maximize) await maximize(app, win, page, name, g, visit, sample, inspect, rounds, fitGuide)
      assert(g.display() === screen.name && dpi(hwnd) === screen.dpi, '缩放或还原后离开了目标屏幕')
      visit.corners = true
    }
    const reasons = checkEvidence(item, route, manual, { percent, rounds })
    assert(!reasons.length, reasons.join('、') + ' ' + JSON.stringify(item.defects))
    item.passed = true
  } catch (error) {
    item.error = error.message
    throw error
  } finally {
    console.log('WINDOW_AUDIT ' + JSON.stringify(item))
    scan.close()
    try {
      if (!page.isClosed()) {
        await clear()
        // 透明主窗可能已记录最大化，Electron 的 isMaximized 却因工作区向外取整返回假。
        // 即使本次检查失败，也要通过原命令恢复，避免污染后续独立外观检查。
        const main = mainScene(name)
        if (main) await page.evaluate(async () => {
          if ((await window.light.initial()).maximized) await window.light.send({ type: 'max' })
        })
        await win.evaluate((w, { top, main }) => {
          for (const message of w.edgeHooks ?? []) w.unhookWindowMessage(message)
          delete w.edgeHooks
          delete w.edgeMoves
          if (!main && w.isMaximized()) w.unmaximize()
          if (!top) w.setAlwaysOnTop(false)
        }, { top: setup.top, main })
        if (name === 'desktop lyrics') {
          // 同步还原主进程保存的阅读区，否则后续悬停会让工具栏跳回上次拖动的位置。
          const [x, y, w, h] = g.bounds()
          const [from, to] = await app.evaluate(({ screen }, points) =>
            points.map(([x, y, width, height]) =>
              screen.screenToDipPoint({ x: x + (width >> 1), y: y + (height >> 1) })),
          [[x, y, w, h], saved])
          await page.evaluate(([from, to]) => {
            window.light.desk({ type: 'move', ...from })
            window.light.desk({ type: 'drag', ...to })
            window.light.desk({ type: 'end' })
          }, [from, to])
        } else g.change(saved)
        await delay(350)
      }
    } finally {
      context(old)
    }
  }
}
