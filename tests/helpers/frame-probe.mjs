// 仅限 Windows 交互探测。在临时桌面核对系统前台和命中，禁止读取窗口标题或截取屏幕像素。
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import koffi from 'koffi'

const user = koffi.load('user32.dll')
const monitor = user.func('intptr_t __stdcall MonitorFromWindow(intptr_t,uint32)')
const info = user.func('int __stdcall GetMonitorInfoW(intptr_t, void *)')
const sync = koffi.load('dwmapi.dll').func('int32 __stdcall DwmFlush()')
const owner = user.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t,void*)')
const kernel = koffi.load('kernel32.dll')
const open = kernel.func('intptr_t __stdcall OpenProcess(uint32,int,uint32)')
const name = kernel.func('int __stdcall QueryFullProcessImageNameW(intptr_t,uint32,void *,void *)')
const close = kernel.func('int __stdcall CloseHandle(intptr_t)')

// 只分类实际遮住探针的根窗口。未知名称、进程号和路径均不得进入报告或应用运行时。
export function sourceOf(h) {
  const n = Buffer.alloc(4)
  if (!owner(h, n)) return 'gone'
  const p = open(0x1000, 0, n.readUInt32LE())
  if (!p) return 'inaccessible'
  try {
    n.writeUInt32LE(1024)
    const text = Buffer.alloc(2048)
    if (!name(p, 0, text, n)) return 'unavailable'
    const base = text
      .toString('utf16le', 0, n.readUInt32LE() * 2)
      .split('\\')
      .at(-1)
      .toLowerCase()
    return [
      'explorer',
      'shellexperiencehost',
      'startmenuexperiencehost',
      'textinputhost',
      'applicationframehost',
      'gamebar',
      'gamebarftserver',
      'nvidia overlay',
      'steamwebhelper',
      'codex',
      'msedge',
      'display-fixture',
      'electron',
      'lightmusic',
      'widgets',
      'solitaire'
    ]
      .map((s) => s + '.exe')
      .includes(base)
      ? base
      : 'external'
  } finally {
    close(p)
  }
}
export function displayOf(h) {
  const b = Buffer.alloc(40)
  b.writeUInt32LE(40)
  assert.ok(info(monitor(h, 2), b))
  return [4, 8, 12, 16].map((i) => b.readInt32LE(i))
}
export async function probeFrames(api) {
  const {
    ids,
    station,
    role,
    playerRoles,
    focus,
    saved,
    validate,
    box,
    center,
    hit,
    same,
    fg,
    knownRole,
    check,
    present,
    place,
    guarded,
    until,
    obstruction,
    openTray,
    visible
  } = api
  const w = station.hwnd,
    pip = ids.pip
  const [x, y, r, b] = displayOf(w)
  const primary = playerRoles().filter((k) => k !== 'main' && monitor(ids[k], 2) === monitor(w, 2))
  const current = () => same(fg(), w)
  await focus(role)
  const old = saved()
  await present(w)
  const normal = box(w)
  const move = (h, z, [l, t, right, bot]) => assert.ok(place(h, z, l, t, right - l, bot - t, 0x10))
  const tick = () => assert.equal(sync(), 0)
  const top = (h) => hit(...center(h))
  const issue = (k) => obstruction(ids[k])
  console.log('probe surfaces', role, JSON.stringify(primary.map((k) => [k, issue(k)])))
  // 阳性对照。将已知外部 HWND 置于画中画上方等待一次 DWM，再保持同一参照窗直到定时器执行一次。
  const [cx, cy] = center(pip)
  try {
    move(w, -1, [cx - 140, cy - 75, cx + 140, cy + 75])
    tick()
    const obstructionAtPip = issue('pip')
    move(w, -2, normal)
    tick()
    check(
      obstructionAtPip === 'witness' && same(top(pip), pip),
      'brief PiP obstruction identified and cleared',
      obstructionAtPip
    )
    move(w, -1, [cx - 140, cy - 75, cx + 140, cy + 75])
    await delay(345)
    check(
      same(top(pip), w) && sourceOf(w) === 'display-fixture.exe',
      'intentional external overlay respected',
      sourceOf(top(pip))
    )
  } finally {
    move(w, -2, normal)
  }
  await delay(340)
  assert.ok(current())
  const rounds = []
  // 同一前台 HWND 原地扩展且不置顶。统计所有浮动控件让位前等待 DWM 的次数。
  for (let i = 0; i < 4; i++) {
    const start = performance.now()
    move(w, 0, [x, y, r, b])
    try {
      const first = {},
        reappeared = new Set()
      let count = 0
      do {
        tick()
        count++
        assert.ok(current(), 'lost foreground while measuring')
        for (const k of primary) {
          const h = top(ids[k])
          if (same(h, w)) first[k] ??= { tick: count, ms: Math.round(performance.now() - start) }
          else if (first[k] && same(h, ids[k])) reappeared.add(k)
        }
      } while (performance.now() - start < 340 && count < 500)
      rounds.push({ count, first, reappeared: [...reappeared] })
    } finally {
      move(w, 0, normal)
    }
    await delay(315 + i * 21)
  }
  console.log('DWM samples', role, JSON.stringify(rounds))
  check(
    primary.length > 0 &&
      rounds.every((s) => s.count > 1 && primary.every((k) => s.first[k]) && !s.reappeared.length),
    'no reappearance after first yield'
  )
  // 禁止回退到 250 毫秒轮询。首次等待包含 Windows 执行 SetWindowPos 的时间，不代表面板扫描输出时间戳。
  check(
    rounds.every((s) => primary.every((k) => s.first[k]?.tick <= 2 && s.first[k]?.ms <= 50)),
    'yield by second DWM check and within 50 ms'
  )
  // 快速真实切换任务，避免在其他程序位于前台时发送按键。
  await focus(role)
  const contacts = []
  for (let i = 0; i < 8; i++) {
    const target = i % 2 ? role : 'witness'
    assert.ok(same(fg(), i % 2 ? w : ids[role]))
    guarded('alt')
    await until('rapid switch to ' + target, () => same(fg(), ids[target]))
    tick()
    contacts.push(knownRole(fg()))
    await delay(42)
  }
  check(
    contacts.every((v, i) => v === (i % 2 ? role : 'witness')),
    'rapid Alt+Tab foreground sequence',
    contacts
  )
  await openTray()
  guarded('alt')
  await delay(380)
  check(
    !visible(ids.tray) && !['tray', 'pip', 'desk', 'strip', 'card'].includes(knownRole(fg())),
    'menu did not reclaim rapid switch'
  )
  await delay(290)
  validate('rapid return', old)
}

// 在临时 Edge 资料中运行已安装的离线游戏。此为无边框游戏，独立于 DXGI 独占测试。
export async function surf(api) {
  const { chromium } = await import('playwright')
  const {
    ids,
    role,
    playerRoles,
    focus,
    saved,
    validate,
    box,
    center,
    hit,
    same,
    fg,
    check,
    until,
    guarded
  } = api
  await focus(role)
  const original = saved()
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: false,
    args: ['--no-first-run', '--disable-background-networking', '--mute-audio', '--start-fullscreen']
  })
  try {
    const session = await browser.newBrowserCDPSession()
    const browserPid = (await session.send('SystemInfo.getProcessInfo')).processInfo.find(
      (p) => p.type === 'browser'
    )?.id
    assert.ok(browserPid)
    const page = await browser.newPage({ viewport: null, offline: true })
    await page.goto('edge://surf/')
    await page.bringToFront()
    const game = await until('isolated game foreground', () => {
      const h = fg(),
        pid = Buffer.alloc(4)
      return owner(h, pid) && pid.readUInt32LE() === browserPid && h
    })
    ids.surf = game
    const { windowId } = await session.send('Browser.getWindowForTarget', {
      targetId: (await (await page.context().newCDPSession(page)).send('Target.getTargetInfo')).targetInfo
        .targetId
    })
    const full = () => box(game).every((p, i) => Math.abs(p - displayOf(game)[i]) <= 1)
    if (!full())
      await session.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } })
    await until('full-screen Edge game', full)
    assert.match(page.url(), /^edge:\/\/surf\//)
    const frame = await until('offline game canvas', async () => {
      for (const f of page.frames()) {
        if (
          /^(chrome-untrusted|edge):\/\/surf\//.test(f.url()) &&
          (await f.locator('canvas:visible').count())
        )
          return f
      }
    })
    const surface = frame.locator('canvas:visible').first()
    const canvas = await surface.evaluate((c) => [c.width, c.height])
    // 只在内存比较，不保留任何帧。浏览器全屏并不代表离线游戏已经启动。
    await page.keyboard.press('Space')
    await delay(450)
    const changed = await surface.evaluate(async (c) => {
      const before = c.toDataURL()
      await new Promise((resolve) => setTimeout(resolve, 240))
      return before !== c.toDataURL()
    })
    check(changed, 'offline game rendering changed', canvas)
    const local = playerRoles().filter((k) => monitor(ids[k], 2) === monitor(game, 2))
    const failures = new Set()
    let ticks = 0
    const started = performance.now()
    do {
      assert.equal(sync(), 0)
      ++ticks
      if (!same(fg(), game)) failures.add('focus')
      for (const k of local) if (!same(hit(...center(ids[k])), game)) failures.add(k)
    } while (performance.now() - started < 760 && ticks < 850)
    check(!!canvas.length && !!local.length && full() && !failures.size, 'Edge Surf full-screen game', {
      ticks,
      canvas,
      local,
      failures: [...failures]
    })
    assert.ok(same(fg(), game))
    guarded('alt')
    await until('game back to player', () => same(fg(), ids[role]))
    guarded('alt')
    await until('return to game', () => same(fg(), game))
    await delay(340)
    check(
      same(fg(), game) && local.every((k) => same(hit(...center(ids[k])), game)),
      'game Alt+Tab round trip'
    )
  } finally {
    delete ids.surf
    await browser.close()
  }
  await delay(470)
  check(
    !['desk', 'strip', 'card', 'pip', 'tray'].includes(api.knownRole(fg())),
    'passive game close',
    api.knownRole(fg())
  )
  validate('game closed', original)
}
