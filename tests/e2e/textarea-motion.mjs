import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { checkTextareaDesktop } from '../helpers/textarea-desktop.mjs'

using tmp = mkdtempDisposableSync(join(tmpdir(), 'lm-textarea-'))
const prefs = { autoCheckUpdates: false, hotSearch: false, suggest: false, onlineLyrics: false }
writeFileSync(join(tmp.path, 'library.json'), JSON.stringify({ version: 1, data: {}, lists: [], prefs }))
const env = { ...process.env, LIGHTMUSIC_PROFILE: tmp.path, LIGHTMUSIC_TEST_WINDOWS: process.env.LIGHTMUSIC_TEST_WINDOWS || 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  const win = await app.browserWindow(page)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const resize = async (width, height, scale = 1) => {
    await win.evaluate((browser, [w, h, z]) => {
      browser.setContentSize(w, h)
      browser.webContents.setZoomFactor(z)
    }, [width, height, scale])
    await page.waitForFunction(([w, h, z]) => Math.abs(innerWidth * z - w) < 6 && Math.abs(innerHeight * z - h) < 6,
      [width, height, scale])
    await frames()
  }
  await resize(1180, 800)
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  await page.locator('.pref-grid nav [data-page="storage"]').click()
  await page.locator('[data-pref="transferPrefs"] button.pill').click()
  const field = page.locator('.transfer-share textarea')
  const content = Array.from({ length: 90 }, (_, i) => 'Line ' + i).join('\n')
  await field.fill(content)
  await field.evaluate(async el => {
    // The tab strip uses scroll timelines. Their edge fades may remain
    // mid-progress indefinitely while the user edits the page below.
    await Promise.allSettled(el.closest('.dialog').getAnimations({ subtree: true })
      .filter(a => a.timeline === document.timeline && a.effect.getTiming().iterations !== Infinity)
      .map(a => a.finished))
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    el.setSelectionRange(160, 165)
    el.scrollTop = 300
  })
  const sample = () => field.evaluate(el => {
    const box = el.getBoundingClientRect()
    const hit = y => document.elementFromPoint(box.right - 6, y) === el
    return {
      size: [innerWidth, innerHeight, devicePixelRatio],
      x: box.right - 6, y: box.bottom - 6, height: box.height, width: box.width,
      scroll: el.closest('.pref-page').scrollTop, inner: el.scrollTop,
      visible: hit(box.bottom - 6) && hit(box.top + box.height / 2),
      active: el === document.activeElement, selection: [el.selectionStart, el.selectionEnd],
      dragging: el.hasAttribute('data-resizing')
    }
  })
  const check = async (dragging = false) => {
    const result = await sample()
    assert.ok(result.active && result.visible, JSON.stringify(result))
    assert.equal(result.dragging, dragging)
    assert.deepEqual(result.selection, [160, 165])
    return result
  }
  async function grab() {
    const { x, y } = await check()
    await page.mouse.move(x, y)
    await page.mouse.down()
    return delta => page.mouse.move(x, y + delta)
  }
  // Repeatedly cross the scroll edge in one gesture, then immediately re-grab.
  const initial = await check()
  for (let round = 0; round < 4; round++) {
    const move = await grab()
    for (const delta of [275, 35, 270, 12, 285]) await move(delta)
    await frames()
    const high = await check(true)
    assert.ok(high.scroll > initial.scroll + 20 && high.height > initial.height + 100)
    await move(0)
    await page.mouse.up()
    const low = await check()
    assert.ok(Math.abs(low.scroll - initial.scroll) < 2 && Math.abs(low.width - initial.width) < 2)
    assert.ok(Math.abs(low.inner - initial.inner) < 2)
  }
  console.log('PASS rapid drag reversals', process.env.LIGHTMUSIC_UI_DESKTOP || process.platform, initial.size)
  // The native grip can be the first interaction, before a click in the text.
  await field.blur()
  const idle = await sample()
  assert.equal(idle.active, false)
  await page.mouse.move(idle.x, idle.y)
  await page.mouse.down()
  await page.mouse.move(idle.x, idle.y + 275)
  await frames()
  await check(true)
  await resize(920, 605)
  await check(true)
  await page.mouse.up()
  // Do not scroll the element back into view from the test. Reflow alone must
  // keep the grip visible, including when the header becomes scrollable.
  for (const factor of [1, 1.25, 1.5, 1.75, 2, 1.5, 1]) {
    await resize(690, 490, factor)
    const stable = await check()
    await frames()
    assert.ok(Math.abs((await check()).y - stable.y) < 2)
    console.log('PASS viewport', factor, stable.size)
  }
  await resize(1180, 800)
  await check()
  const cdp = await page.context().newCDPSession(page)
  const [width, height] = await page.evaluate(() => [innerWidth, innerHeight])
  // A density change must not re-center the field under a held pointer.
  await field.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await frames()
  const held = await grab()
  await held(-90)
  await frames()
  const baseline = await check(true)
  for (const dpr of [1, 1.25, 1.5, 1.75, 2, 1]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false })
    await frames()
    const actual = await check(true)
    assert.ok(Math.abs(actual.size[2] - dpr) < 0.0001)
    for (const key of ['y', 'scroll', 'inner']) assert.ok(Math.abs(actual[key] - baseline[key]) < 2, key)
  }
  await held(0)
  await page.mouse.up()
  await frames()
  await check()
  console.log('PASS simulated density changes during native resize')
  // Simulate a preceding block reflowing at a monitor boundary without a
  // window resize. This would hide the handle if only resize were observed.
  const reflow = await page.addStyleTag({
    content: '@media (min-resolution: 1.6dppx) { .transfer-share { padding-block-start: 230px } }'
  })
  for (const dpr of [1, 1.75, 2, 1.25]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false })
    await frames()
    const actual = await check()
    assert.deepEqual(actual.size.slice(0, 2), [width, height])
    assert.ok(Math.abs(actual.size[2] - dpr) < 0.0001)
  }
  await reflow.evaluate(el => el.remove())
  await cdp.send('Emulation.clearDeviceMetricsOverride')
  await cdp.detach()
  await frames()
  console.log('PASS simulated density changes with a fixed CSS viewport')
  if (process.platform === 'win32' || process.argv.includes('--require-cross-screen')) {
    await checkTextareaDesktop({ app, page, win, field, check, grab, frames, resize, sample })
  }
  await field.evaluate(el => { el.scrollTop = el.scrollHeight })
  const before = await check()
  await page.mouse.move(before.x - 30, before.y - 25)
  await page.mouse.wheel(2, 150)
  await page.waitForTimeout(200)
  assert.equal((await check()).scroll, before.scroll, 'diagonal wheel at the bottom')
  await field.evaluate(el => { el.closest('.pref-page').scrollTop = 0 })
  await frames()
  await resize(890, 640)
  assert.equal((await sample()).scroll, 0, 'respect scrolling away from an editor')
  assert.equal(await field.inputValue(), content)
  assert.deepEqual(errors, [])
  console.log('PASS wheel boundaries, selection and manual scroll')
} finally {
  await app.close()
}
