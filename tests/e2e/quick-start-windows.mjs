// Windows 11 integration. Only control the Electron test HWND. Neither the
// audio stream nor the accessibility tree leaves the test processes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import koffi from 'koffi'
import { guideWave } from '../helpers/guide-wave.mjs'
import { checkDisplays } from '../helpers/guide-displays.mjs'

assert.equal(process.platform, 'win32', 'Run on Windows 11 with the Chinese system voice installed.')
const hotplugOnly = process.argv.includes('--hotplug')
const interactive = hotplugOnly || process.argv.includes('--interactive-displays')
const restoreFocus = process.argv.includes('--restore-focus')
const dpiOnly = interactive || restoreFocus || process.argv.includes('--dpi')
const requireCross = process.argv.includes('--require-cross-screen')
const getAttribute = koffi
  .load('dwmapi.dll')
  .func('int __stdcall DwmGetWindowAttribute(intptr_t,uint32,void *,uint32)')
const getDpi = koffi.load('user32.dll').func('uint32 __stdcall GetDpiForWindow(intptr_t)')

// Read real control names from Windows UI Automation, then synthesize a
// single utterance in memory. Never start a global reader or use speakers.
function readControls(handle, pid, expected) {
  const script = `
    $ErrorActionPreference='Stop'
    [Console]::OutputEncoding=[Text.Encoding]::UTF8
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Runtime.WindowsRuntime
    $root=[System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]${handle})
    if ($root.Current.ProcessId -ne ${pid}) {throw "Unexpected process $($root.Current.ProcessId) for test window owned by ${pid}"}
    $all=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
    $lines=foreach($el in $all) {
      $current=$el.Current
      $role=$current.ControlType.ProgrammaticName
      if($role -in 'ControlType.Text','ControlType.Button','ControlType.Group') {
        $role.Substring(12)+'|'+$current.Name
      }
    }
    $wanted=ConvertFrom-Json $env:GUIDE_NAMES
    $words=foreach($key in $wanted) {
      $hits=@($lines | Where-Object { $_ -eq $key })
      if($hits.Count -ne 1){ throw "Expected one $key. Found $($hits.Count)" }
      $hits[0].Split('|')[1]
    }
    $synth=[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]::new()
    $synth.Voice=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object Language -eq 'zh-CN' | Select-Object -First 1
    $kind=[Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
    $method=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
    } | Select-Object -First 1
    $op=$synth.SynthesizeTextToStreamAsync(($words -join '。'))
    $audio=$method.MakeGenericMethod($kind).Invoke($null,@($op)).GetAwaiter().GetResult()
    try {
      [int64]$audio.Size
    } finally {
      $audio.Dispose()
      $synth.Dispose()
    }
  `
  const result = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, GUIDE_NAMES: JSON.stringify(expected) },
    windowsHide: true,
    encoding: 'utf8'
  })
  const bytes = Number(result.trim())
  assert.ok(bytes > 4096, 'Missing speech data')
  console.log('PASS UIA and speech', expected, bytes)
}

const temp = mkdtempSync(join(tmpdir(), 'lightmusic-guide-native-'))
const song = join(temp, '晨光.wav')
writeFileSync(song, guideWave(interactive ? 360 : 90))
writeFileSync(join(temp, '晨光.lrc'), '[00:00]清晨的风\n[00:03]朝霞升起')
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: join(temp, 'profile'),
  LIGHTMUSIC_TEST_WINDOWS: interactive || restoreFocus ? 'visible' : 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({
    env,
    args: [
      resolve('.'),
      '--mute-audio',
      '--disable-audio-output',
      '--force-renderer-accessibility=complete'
    ]
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const handle = await app.evaluate(({ BrowserWindow, dialog }, file) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    const raw = win.getNativeWindowHandle()
    return raw.length === 8 ? Number(raw.readBigUInt64LE()) : raw.readUInt32LE()
  }, song)
  const pid = await app.evaluate(() => process.pid)
  const read = (...keys) => {
    if (!dpiOnly) readControls(handle, pid, keys)
  }
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const press = (key) => w.keyboard.press(key)
  const frames = () =>
    w.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    )
  const info = () => w.evaluate(() => window.light.initial())
  const at = w.locator('.qs-player')
  const cdp = await w.context().newCDPSession(w)
  await cdp.send('Accessibility.enable')
  const checkDescription = async (role, name, needle) => {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    const matches = nodes.filter((n) => n.role?.value === role && n.name?.value === name && !n.ignored)
    assert.equal(matches.length, 1, name)
    assert.match(matches[0].description?.value || '', needle)
  }
  const backdrop = async (material, expected) => {
    await settings({ material })
    await frames()
    assert.equal((await info()).materialActive, material !== 'none')
    assert.equal(await w.locator('main.system-material').count(), Number(material !== 'none'))
    const buffer = Buffer.alloc(4)
    assert.equal(getAttribute(handle, 38, buffer, 4), 0)
    assert.equal(buffer.readInt32LE(), expected)
  }
  await w.locator('.qs-inline').waitFor()
  await settings({ reduce: true, onlineLyrics: false, language: 'zh', followOS: false, theme: 'default' })
  await backdrop('none', 1)
  await backdrop('mica', 2)
  await w.locator('.qs-inline .qs-caption button').first().press('Enter')
  await w.waitForFunction(() => document.activeElement.matches('.guide .primary'))
  await checkDescription('button', '选择文件', /添加后由你决定何时播放/)
  read('Text|先选一首喜欢的歌', 'Button|选择文件', 'Button|添加文件夹')
  await press('Enter')
  await w.waitForFunction(() => document.activeElement.matches('[data-guide-track]'))
  await checkDescription('group', '晨光', /已添加.*按回车键播放.*第 2 步/)
  assert.equal(await w.locator('[data-guide-track]').getAttribute('aria-keyshortcuts'), 'Enter')
  read('Group|晨光', 'Text|已添加 1 首到本地音乐', 'Button|播放这首歌')
  await press('Enter')
  await w
    .locator('.open-cover.qs-target')
    .waitFor()
    .catch(async (error) => {
      const { playing, error: failed, time } = await info()
      console.error('Guide startup', { playing, failed: !!failed, time, cards: await at.count() })
      throw error
    })
  const session = (await info()).session
  await w.locator('.open-cover:focus').waitFor()
  await checkDescription('button', '打开播放页', /正在播放.*晨光.*回车键.*Esc/)
  await at.evaluate((el) => {
    const status = el.querySelector('[role="status"]')
    const observer = new MutationObserver(() => {
      status.dataset.changed = 'true'
    })
    observer.observe(status, { childList: true, subtree: true, characterData: true })
  })
  const startTime = (await info()).time
  read('Text|正在播放', 'Text|点击底栏封面看歌词，按 Esc 返回。', 'Button|收藏这首歌')
  await w.waitForFunction(async (start) => (await window.light.initial()).time > start + 0.5, startTime)
  assert.equal(await at.locator('[role="status"]').getAttribute('data-changed'), null)
  await backdrop('acrylic', 3)
  await press('Enter')
  await w.waitForFunction(() => document.activeElement.matches('header .collapse'))
  assert.equal(await w.locator(':focus').getAttribute('aria-label'), '返回曲库')
  await press('Escape')
  await w.waitForFunction(() => document.activeElement.matches('footer .open-cover'))
  await at.getByText(/试着自己播放另一首歌/).waitFor()
  await checkDescription('button', '打开播放页', /试着自己播放另一首歌.*Esc 收起指南/)
  // Keep keyboard focus visible as the expanded list moves into a scroller.
  await at.locator('summary').press('Enter')
  const shortcut = at.locator('details[open] button')
  await shortcut.focus()
  const assertShortcut = async () => {
    await frames()
    const state = await shortcut.evaluate((el) => {
      const b = el.getBoundingClientRect()
      const box = el.closest('.qs-player').getBoundingClientRect()
      return {
        focus: document.activeElement === el,
        inside: b.top >= box.top && b.bottom <= box.bottom + 1,
        hit: el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)),
        bottom: b.bottom,
        edge: box.bottom
      }
    })
    assert.ok(state.focus && state.inside && state.hit, JSON.stringify(state))
  }
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 690,
    height: 490,
    deviceScaleFactor: 1.5,
    mobile: false
  })
  await w.locator('.content > .qs-player details[open]').waitFor()
  await assertShortcut()
  await cdp.send('Emulation.clearDeviceMetricsOverride')
  await w.locator('main > .qs-player details[open]').waitFor()
  await assertShortcut()
  console.log('PASS expanded shortcut focus after resize')
  await press('Escape')
  await at.waitFor({ state: 'detached' })
  assert.equal(await w.locator('[aria-describedby*="qs-"],.qs-target').count(), 0)
  console.log(
    'PASS keyboard, accessibility descriptions, focus return, DWM backdrop type 1/2/3',
    getDpi(handle),
    'DPI'
  )
  await w.locator('header').getByRole('button', { name: '主菜单' }).press('Enter')
  await w.locator('.popup-menu').getByText('首次使用指南').waitFor()
  await press('End')
  assert.match(await w.locator(':focus').innerText(), /首次使用指南/)
  await press('Enter')
  await w.locator('.guide .primary').waitFor()
  assert.equal(await w.locator('.guide .primary').innerText(), '带我看底栏')
  await w.waitForFunction(() => document.activeElement.matches('.guide .primary'))
  await press('Enter')
  await at.waitFor()
  const checkGeometry = async (compact, sound = false) => {
    await frames()
    const result = await at.evaluate((el, sound) => {
      const r = el.getBoundingClientRect()
      const inline = !!el.closest('.content')
      const bar = document.querySelector('footer.playback-bar').getBoundingClientRect()
      const anchor = document
        .querySelector(sound ? 'footer .volume' : 'footer .open-cover')
        .getBoundingClientRect()
      const arrow = parseFloat(getComputedStyle(el).getPropertyValue('--pointer'))
      const hit = [...el.querySelectorAll('button')]
        .filter((btn) => btn.offsetWidth)
        .every((btn) => {
          const b = btn.getBoundingClientRect()
          return btn.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2))
        })
      return {
        inline,
        hit,
        dpr: devicePixelRatio,
        inside:
          r.left >= 10 &&
          r.top >= 10 &&
          r.bottom <= bar.top &&
          r.right <= innerWidth - 10 &&
          el.scrollWidth <= el.clientWidth + 1,
        points:
          !inline &&
          el.hasAttribute('data-point') &&
          Math.abs(r.left + arrow - anchor.left - anchor.width / 2) < 2 &&
          Math.abs(bar.top - r.bottom - 10) < 2,
        descriptions: document.querySelectorAll('[aria-describedby*="qs-instructions"]').length,
        status: el.querySelectorAll('[role=status]').length,
        animated: el.getAnimations().length
      }
    }, sound)
    assert.equal(result.inline, compact)
    assert.ok(result.inside && result.hit, JSON.stringify(result))
    assert.equal(result.points, !compact, JSON.stringify(result))
    assert.equal(result.descriptions, compact && sound ? 0 : 1)
    assert.equal(result.status, 1)
    assert.equal(result.animated, 0)
    assert.equal((await info()).session, session)
    return result.dpr
  }
  await checkGeometry(false)
  const help = at.getByRole('button', { name: '听不到声音？' })
  await help.focus()
  if (restoreFocus) {
    await press('Enter')
    const action = at.getByRole('button', { name: '返回提示' })
    await action.waitFor()
    const focused = () => action.evaluate((el) => el === document.activeElement)
    assert.ok(await focused())
    const win = await app.browserWindow(w)
    try {
      // Background audio can keep document.hidden false even while minimized.
      await win.evaluate((win) => win.minimize())
      assert.ok(await win.evaluate((win) => win.isMinimized()))
      await new Promise((resolve) => setTimeout(resolve, 600))
      const retained = await action.count()
      await win.evaluate((win) => win.restore())
      await checkGeometry(false, true)
      assert.ok(await win.evaluate((win) => win.isVisible() && !win.isMinimized()))
      assert.ok(await focused(), 'Lost guide focus after minimize and restore')
      assert.equal(retained, 1, 'Guide removed while minimized')
      await press('Enter')
      await help.waitFor()
      assert.ok(await help.evaluate((el) => el === document.activeElement))
      console.log('PASS guide focus after minimize and restore')
    } finally {
      await win.dispose()
    }
  }
  const checks = { app, w, dpi: () => getDpi(handle), checkGeometry, help }
  if (interactive) {
    const { checkDisplayGestures } = await import('../helpers/guide-display-gestures.mjs')
    await checkDisplayGestures({ ...checks, hotplugOnly })
  }
  const crossed = await checkDisplays(checks)
  // Keep the same renderer, playback clock and target while changing both
  // scale and viewport. This emulates renderer metrics only, not a monitor.
  for (const [width, height, scale, compact = width < 844] of [
    [1100, 740, 1],
    [1100, 740, 1.5],
    [940, 615, 1.25],
    [843, 600, 1.25],
    [844, 600, 1.5, true],
    [867, 600, 1.25, true],
    [868, 600, 1.25, false],
    [690, 490, 1.5],
    [900, 620, 1.5],
    [1100, 740, 1]
  ]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: scale,
      mobile: false
    })
    await w.waitForFunction(
      ([width, scale]) => innerWidth === width && Math.abs(devicePixelRatio - scale) < 0.01,
      [width, scale]
    )
    await w.locator(compact ? '.content > .qs-player' : 'main > .qs-player').waitFor()
    assert.ok(Math.abs((await checkGeometry(compact)) - scale) < 0.01)
    assert.equal(
      await help.evaluate((el) => el === document.activeElement),
      true,
      'Focus should survive a layout change'
    )
    console.log('PASS renderer transition', width, height, scale)
  }
  await press('Enter')
  const back = at.getByRole('button', { name: '返回提示' })
  await back.waitFor()
  const mute = w.locator('footer .volume button[aria-describedby="qs-instructions"]')
  await mute.waitFor()
  const muteName = (await info()).prefs.mute ? '取消静音' : '静音'
  await checkDescription('button', muteName, /检查音量和输出设备/)
  assert.equal(
    await back.evaluate((el) => el === document.activeElement),
    true,
    'Help should retain keyboard focus'
  )
  for (const width of [690, 900]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height: width < 844 ? 490 : 620,
      deviceScaleFactor: 1.25,
      mobile: false
    })
    await w.locator(width < 844 ? '.content > .qs-player' : 'main > .qs-player').waitFor()
    await checkGeometry(width < 844, true)
    assert.equal(await back.evaluate((el) => el === document.activeElement), true)
  }
  await press('Enter')
  await help.waitFor()
  assert.equal(
    await help.evaluate((el) => el === document.activeElement),
    true,
    'Return should retain keyboard focus'
  )
  await cdp.send('Emulation.clearDeviceMetricsOverride')
  await backdrop('none', 1)
  await checkGeometry(false)
  await press('Escape')
  await at.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.activeElement.matches('[data-row][aria-current]'))
  assert.equal((await info()).session, session)
  assert.equal(await w.locator('[aria-describedby*="qs-"],.qs-target').count(), 0)
  console.log('PASS volume help, keyboard focus and dismissal across layout changes')
  await cdp.detach()
  assert.deepEqual(errors, [])
  if (requireCross)
    assert.ok(crossed, 'No two usable screens with different scaling. Cross-screen acceptance pending.')
} finally {
  await app?.close()
  rmSync(temp, { recursive: true, force: true, maxRetries: 4 })
}
