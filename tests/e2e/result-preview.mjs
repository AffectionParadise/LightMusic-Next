import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-preview-reset-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const scale = process.env.LIGHTMUSIC_TEST_SCALE || '1'
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  data: { a: { id: 'a', title: 'Test', duration: 20, qualityChecked: true, path: join(profile.path, 'a.wav'), filename: 'a.wav' } },
  lists: [{ id: 'liked', kind: 'collection', title: 'Liked', ids: ['a'] }],
  prefs: { style: 'normal', language: 'zh', followOS: false, appearanceMode: 'dark', hotSearch: false, suggest: false, autoCheckUpdates: false }
}))
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(5000)
  const main = await app.browserWindow(w)
  await w.locator('main').waitFor()
  const cdp = await w.context().newCDPSession(w)
  const calls = []
  w.on('pageerror', e => calls.push(e.message))
  const leave = async () => {
    await w.mouse.move(7, 5)
    await w.mouse.move(8, 7)
  }
  const interrupt = async () => {
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false })
    await w.evaluate(() => {
      window.focusLog = []
      for (const type of ['blur', 'focus'])
        window.addEventListener(type, e => window.focusLog.push([type, e.isTrusted]), { once: true })
    })
    await main.evaluate(win => win.blurWebView())
    await w.waitForFunction(() => !document.hasFocus())
    await main.evaluate(win => win.focusOnWebView())
    await w.waitForFunction(() => document.hasFocus())
    assert.deepEqual(await w.evaluate(() => window.focusLog), [['blur', true], ['focus', true]])
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  }
  const palette = w.locator('dialog.command-palette')
  const settings = w.locator('.pref-search input')
  const commands = palette.locator('.command-list [role=option]')
  const hits = w.locator('.pref-results button')
  const trigger = w.locator('header button[data-tip="主菜单"]')
  const hint = w.locator('.control-hint:popover-open')
  const press = key => w.keyboard.press(key)
  for (const [width, height] of [[1160, 760], [720, 530]]) {
    await main.evaluate((win, size) => win.setContentSize(...size), [width, height])
    console.log('SIZE', await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
    for (const [name, rows, chosen] of [['command', commands, '[aria-selected=true]'], ['settings', hits, '.picked']]) {
      if (name === 'command') {
        await press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
        await palette.getByRole('combobox').waitFor()
      } else {
        await w.locator('header [data-icon=settings]').first().click()
        await settings.fill('播放')
      }
      await rows.nth(3).waitFor()
      const selected = () => rows.evaluateAll((els, selector) => els.findIndex(el => el.matches(selector)), chosen)
      await press('ArrowDown')
      assert.equal(await selected(), 1)
      await rows.nth(3).hover()
      assert.equal(await selected(), 3)
      await leave()
      assert.equal(await selected(), 1, name + ' restore after leaving')
      await rows.nth(2).hover()
      await interrupt()
      await leave()
      assert.equal(await selected(), 1, name + ' restore after blur')
      await rows.nth(2).hover()
      await press('ArrowDown')
      await leave()
      assert.equal(await selected(), 3)
      const list = rows.first().locator('..')
      const top = await list.evaluate(el => {
        el.scrollTop = el.scrollHeight
        return el.scrollTop
      })
      if (top > 0) {
        await rows.last().hover()
        await leave()
        assert.equal(await list.evaluate(el => el.scrollTop), top)
        assert.equal(await selected(), 3)
      }
      console.log('PASS', name, 'preview, keyboard, focus recovery, scroll position')
      if (name === 'settings') await press('Escape')
      await press('Escape')
      await rows.first().waitFor({ state: 'hidden' })
    }
    for (let i = 0; i < 3; i++) {
      await trigger.click()
      await w.locator('.popup-menu').first().waitFor()
      await press('ArrowDown')
      await press('Escape')
      await w.locator('.popup-menu').first().waitFor({ state: 'hidden' })
      await leave()
      await w.waitForTimeout(200)
      assert.equal(await hint.count(), 0)
    }
    // A forced 200% display may be narrower than the wide test window.
    // A clipped button should not produce a hint. Bring the toolbar on screen.
    const screenWidth = await w.evaluate(() => screen.width)
    if (width > screenWidth)
      await main.evaluate((win, size) => {
        win.setContentSize(...size)
        win.setPosition(0, 0)
      }, [Math.min(width, Math.max(720, screenWidth)), height])
    await w.waitForFunction(() => {
      const rect = document.querySelector('header button[data-tip="主菜单"]').getBoundingClientRect()
      const regions = JSON.parse(document.documentElement.dataset.hintRegions || '[[0,0,1,1]]')
      return regions.some(([left, top, right, bottom]) => rect.left >= innerWidth * left &&
        rect.right <= innerWidth * right && rect.top >= innerHeight * top && rect.bottom < innerHeight * bottom)
    })
    console.log('TOOLBAR', await w.evaluate(() => [innerWidth, innerHeight, screen.width, screen.height]))
    const toolbarHover = () => trigger.evaluate(el => el.matches(':hover'))
    const active = () => trigger.evaluate(el => el === document.activeElement)
    const checkExit = async (reason) => {
      await hint.waitFor({ state: 'hidden' })
      assert.equal(await toolbarHover(), false, reason + ' left Chromium hover active')
      await trigger.hover({ position: { x: 12, y: 12 } })
      assert.ok(await toolbarHover(), reason + ' blocked re-entry')
    }
    await trigger.hover()
    await hint.waitFor()
    await interrupt()
    // Don't move the pointer first. Doing so covers up a missing mouseleave.
    await checkExit('blur')
    await trigger.focus()
    await interrupt()
    assert.ok(await active(), 'lost the toolbar focus target')
    await checkExit('repeat blur')
    await leave()
    console.log('PASS interrupted toolbar hint, host hover and re-entry')
    const saved = await main.evaluate(win => win.getBounds())
    // Simulate a pointer left on a negative-origin monitor while the
    // window itself travels on the available screen. Never move the OS cursor.
    await app.evaluate(({ screen }) => {
      globalThis.originalCursor = screen.getCursorScreenPoint
      screen.getCursorScreenPoint = () => ({ x: -1300, y: 180 })
    })
    try {
      await trigger.hover()
      assert.ok(await toolbarHover())
      await main.evaluate(win => {
        const [x, y] = win.getPosition()
        for (const dx of [14, 31, -9, 25]) win.setPosition(x + dx, y)
      })
      await w.waitForFunction(() => !document.querySelector('header button[data-tip="主菜单"]').matches(':hover'))
      await checkExit('window move')
      console.log('PASS native reposition, pointer on simulated negative display')
    } finally {
      await app.evaluate(({ screen }) => {
        screen.getCursorScreenPoint = globalThis.originalCursor
        delete globalThis.originalCursor
      })
      await main.evaluate((win, bounds) => win.setBounds(bounds), saved)
    }
    await leave()
    await leave()
    await trigger.press('Tab')
    await press('Shift+Tab')
    await hint.filter({ hasText: '主菜单' }).waitFor()
    // The pointer was parked on an unrelated blank element before focus
    // returned. A small movement within it produces no new pointerover.
    const anchor = await w.evaluate(() => document.elementFromPoint(8, 7) === document.elementFromPoint(10, 7))
    assert.ok(anchor)
    await w.mouse.move(10, 7)
    await hint.waitFor({ state: 'hidden', timeout: 1200 })
    assert.ok(await trigger.evaluate(el => document.activeElement === el))
    console.log('PASS keyboard hint retired on resumed mouse movement')
  }
  // A covered WebView may receive blur without pointerleave. Keep the
  // pointer stationary until the counter resumes, then re-enter by moving
  // *inside* the same toast. Keyboard focus has its own hold.
  await main.evaluate(win => win.setContentSize(840, 620))
  await leave()
  const send = (cmd) => w.evaluate(c => window.light.send(c), cmd)
  const card = w.locator('.folia-notice')
  const paused = () => card.evaluate(el =>
    el.getAnimations({ subtree: true }).find(a => a.id === 'folia-countdown')?.playState === 'paused')
  await send({ type: 'settings', patch: { style: 'lumiere' } })
  await card.hover()
  assert.ok(await paused())
  await interrupt()
  assert.equal(await paused(), false, 'hover hold survived blur')
  const box = await card.boundingBox()
  await w.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2)
  assert.ok(await paused(), 'motion over the same toast did not pause it again')
  const dismiss = card.getByRole('button')
  await dismiss.focus()
  await leave()
  assert.ok(await paused(), 'leaving the toast must preserve the keyboard hold')
  await dismiss.press('Escape')
  await card.waitFor({ state: 'detached' })
  await send({ type: 'favoriteRemove', keys: ['t:a'] })
  const undo = w.locator('.favorite-toast')
  await undo.getByRole('button').last().waitFor()
  await undo.hover()
  await interrupt()
  // The main process gives the undo action eight seconds after release.
  await undo.waitFor({ state: 'hidden', timeout: 9400 })
  console.log('PASS interrupted toast timers and keyboard hold')
  assert.deepEqual(calls, [])
} finally {
  await app.close()
}
