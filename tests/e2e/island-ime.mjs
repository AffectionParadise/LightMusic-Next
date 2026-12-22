// Opt-in Windows desktop test for Sogou Pinyin's SoPY_Comp candidate window. Type into the focused fixture using the system IME.
// The test never changes the input language or sends global keys.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import koffi from 'koffi'

assert.ok(process.platform === 'win32' && process.argv.includes('--interactive'))
const user = koffi.load('user32.dll')
const getClass = user.func('int __stdcall GetClassNameW(uintptr_t,void *,int)')
const foreground = user.func('uintptr_t __stdcall GetForegroundWindow()')
const thread = user.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t,void *)')
const layout = user.func('uintptr_t __stdcall GetKeyboardLayout(uint32_t)')
const top = user.func('uintptr_t __stdcall GetTopWindow(uintptr_t)')
const next = user.func('uintptr_t __stdcall GetWindow(uintptr_t,uint32_t)')
const visible = user.func('int __stdcall IsWindowVisible(uintptr_t)')
const rect = user.func('int __stdcall GetWindowRect(uintptr_t,void *)')
user.func('intptr_t __stdcall SetThreadDpiAwarenessContext(intptr_t)')(-4)

// Identify the system input surface close to the editor. Do not capture
// candidate text, window titles, screenshots or the user's typing history.
function candidates(hwnd) {
  const area = Buffer.alloc(16),
    b = Buffer.alloc(16),
    pid = Buffer.alloc(4)
  assert.ok(rect(hwnd, area))
  const matches = []
  const cls = Buffer.alloc(256)
  thread(hwnd, pid)
  const owner = pid.readUInt32LE()
  for (let w = top(0), i = 0; w && i < 512; w = next(w, 2), i++) {
    if (!visible(w) || !rect(w, b)) continue
    const [x, y, r, d] = [0, 4, 8, 12].map((i) => b.readInt32LE(i))
    if (
      r <= x ||
      d <= y ||
      r < area.readInt32LE(0) ||
      x > area.readInt32LE(8) ||
      d < area.readInt32LE(4) - 100 ||
      y > area.readInt32LE(12) + 100
    )
      continue
    thread(w, pid)
    if (pid.readUInt32LE() !== owner) continue
    const n = getClass(w, cls, 128)
    const name = cls.toString('utf16le', 0, n * 2)
    if (name === 'SoPY_Comp') matches.push([name, r - x, d - y])
  }
  return matches
}

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-island-ime-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [],
    prefs: {
      language: 'zh',
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      onlineLyrics: false
    }
  })
)
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const main = await app.firstWindow()
  await main.waitForSelector('main')
  const send = (c) => main.evaluate((c) => window.light.send(c), c)
  const spawn = async (fn, selector) => {
    const created = app.waitForEvent('window', { timeout: 6000 })
    await fn()
    const page = await created
    await page.waitForSelector(selector, { timeout: 5000 })
    return page
  }
  const strip = await spawn(() => send({ type: 'island' }), '.island-expand')
  const win = await app.browserWindow(strip)
  const get = () => win.evaluate((w) => w.getBounds())
  const menu = () => spawn(() => strip.keyboard.press('Shift+F10'), '.island-position-menu')
  const original = await menu()
  await Promise.all([
    original.waitForEvent('close'),
    original.locator('.island-grid button').nth(4).click()
  ])
  await sleep(500)
  const baseline = await get()
  const state = () =>
    main.evaluate(async () => {
      const { session, playing, islandPosition } = await window.light.initial()
      return { session, playing, islandPosition }
    })
  const prior = await state()
  // Keyboard movement deliberately cancels on blur. Acquire the foreground
  // before entering movement, including when Windows blocks activation.
  const target = await win.evaluate((w) => {
    w.setTitle('轻音 · I13 输入法验收')
    w.show()
    w.focus()
    return Number(w.getNativeWindowHandle().readBigUInt64LE())
  })
  console.log('WAIT foreground')
  const until = Date.now() + 120000
  while (Number(foreground()) !== target && Date.now() < until) await sleep(125)
  assert.equal(Number(foreground()), target)
  await strip.locator('.island-expand').focus()
  const moving = await menu()
  await Promise.all([moving.waitForEvent('close'), moving.keyboard.down('Enter')])
  await strip.keyboard.up('Enter')
  await strip.locator('main[data-moving]').waitFor()
  const check = async (page, selector, expected, step) => {
    const native = await app.browserWindow(page)
    const hwnd = await native.evaluate((w) => {
      w.setTitle('轻音 · I13 输入法验收')
      if (!w.isFocused()) w.focus()
      return Number(w.getNativeWindowHandle().readBigUInt64LE())
    })
    const input = page.locator(selector)
    await input.focus()
    await input.evaluate((el) => {
      el.dataset.stage = 'idle'
      el.addEventListener(
        'input',
        (e) => {
          if (e.isTrusted) el.dataset.trusted = 'yes'
        },
        { once: true }
      )
      el.addEventListener(
        'compositionstart',
        (e) => {
          if (e.isTrusted) el.dataset.stage = 'started'
        },
        { once: true }
      )
      el.addEventListener(
        'compositionend',
        (e) => {
          if (e.isTrusted) el.dataset.stage = 'ended'
        },
        { once: true }
      )
    })
    await sleep(300)
    const priorHosts = candidates(hwnd)
    if (page === strip)
      assert.equal(await strip.locator('main[data-moving]').count(), 1, 'movement lost focus before input')
    console.log(
      'READY',
      step,
      'focus',
      Number(foreground()) === hwnd,
      'layout',
      Number(layout(thread(hwnd, null))) & 65535,
      'baseline',
      priorHosts
    )
    const deadline = Date.now() + 180000
    let seen = false
    let samples = 0
    while (Date.now() < deadline) {
      const v = await input.evaluate((el) => ({
        stage: el.dataset.stage,
        focus: el === document.activeElement && document.hasFocus()
      }))
      if (v.focus && Number(foreground()) === hwnd) {
        const hosts = candidates(hwnd)
        if (!hosts.length && seen) break
        if (hosts.length) {
          samples++
          assert.deepEqual(await get(), baseline, 'position changed with candidates shown')
          if (page === strip) assert.equal(await strip.locator('main[data-moving]').count(), 1)
        }
        if (hosts.length && !seen && !priorHosts.length) {
          assert.equal(Number(layout(thread(hwnd, null))) & 65535, 2052)
          console.log('CANDIDATE', step, hosts)
          seen = true
        }
      }
      await sleep(65)
    }
    assert.equal(candidates(hwnd).length, 0, 'candidate must close')
    console.log('DOM composition', await input.getAttribute('data-stage'))
    assert.ok(seen && samples >= 2, 'no stable Windows candidate surface during preedit')
    console.log('candidate samples', samples)
    await sleep(220)
    assert.ok(await input.evaluate((el) => el === document.activeElement && document.hasFocus()))
    if (!expected.test('')) assert.equal(await input.getAttribute('data-trusted'), 'yes')
    assert.ok(expected.test(await input.inputValue()), 'unexpected composition result')
    assert.deepEqual(await get(), baseline)
    assert.deepEqual(await state(), prior)
    assert.equal(app.windows().filter((w) => w.url().endsWith('#island-menu')).length, 0)
    console.log('PASS I13', step)
  }
  // The strip has no editable field. Use a transient probe in the real moving
  // window, then cross-check the actual settings search with the island open.
  await strip.evaluate(() => {
    const el = document.createElement('input')
    el.id = 'ime-probe'
    el.setAttribute('aria-label', 'I13 输入法验收')
    el.style.cssText =
      'position:fixed;top:3px;left:12px;width:320px;height:34px;z-index:1000;background:#151924;color:white;padding:6px'
    document.body.append(el)
  })
  for (const [hint, result] of [
    ['1/3  ni → 候选窗 → 右方向键 → Esc', /^$/],
    ['2/3  hao → 候选窗 → 回车', /^hao$/]
  ]) {
    await strip.locator('#ime-probe').evaluate((el, hint) => {
      el.placeholder = hint
    }, hint)
    await check(strip, '#ime-probe', result, hint)
    assert.equal(await strip.locator('main[data-moving]').count(), 1)
  }
  await win.evaluate((w) => w.setTitle('轻音 · I13 播放条'))
  await strip.evaluate(() => document.getElementById('ime-probe').remove())
  await strip.locator('.island-expand').focus()
  await strip.keyboard.press('ArrowRight')
  await strip.waitForFunction((x) => Math.abs(window.screenX - x) <= 1, baseline.x + 8)
  console.log('PASS keyboard resumed after IME')
  await strip.keyboard.press('Escape')
  await strip.locator('main:not([data-moving])').waitFor()
  assert.deepEqual(await get(), baseline)
  await main.bringToFront()
  await main.getByRole('button', { name: '设置', exact: true }).first().click()
  const search = '.pref-search input'
  await main.locator(search).waitFor()
  await main.locator(search).evaluate((el) => {
    el.placeholder = '3/3  ni → 候选窗 → 空格'
  })
  await check(main, search, /\p{Script=Han}/u, '3/3  ni → 候选窗 → 空格')
  assert.equal(await strip.locator('[aria-expanded=true]').count(), 0)
  console.log('PASS native IME, keyboard recovery, no island side effects')
} finally {
  await app?.close()
  profile.remove()
}
