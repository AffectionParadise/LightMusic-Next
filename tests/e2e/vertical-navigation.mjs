import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-vertical-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/vertical-navigation')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const prefs = {
  reduce: false,
  followOS: false,
  autoCheckUpdates: false,
  autoResume: false,
  annualTabEnabled: true,
  showTabText: true,
  onlineLyrics: false,
  suggest: false,
  hotSearch: false
}
const lists = [
  { id: 'local', title: '本地音乐', kind: 'local', ids: [] },
  { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] },
  ...Array.from({ length: 24 }, (_, i) => ({
    id: 'list-' + i,
    title: '歌单 Playlist ' + i,
    kind: 'collection',
    ids: []
  }))
]
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({ version: 1, prefs, lists, data: {} }))
const scale = process.argv.includes('--150') ? 1.5 : process.argv.includes('--125') ? 1.25 : 1
let app
try {
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.waitForSelector('main:not(.reduce)')
  const win = await app.browserWindow(w)
  const library = w.locator('.library > aside.sliding')
  const settings = w.locator('.pref-side nav.sliding')
  const update = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  async function resize(width, height) {
    const actual = await win.evaluate(
      (win, size) => {
        win.setContentSize(...size)
        return win.getContentSize()
      },
      [width, height]
    )
    // Windows rounds both window edges to physical pixels at fractional DPI.
    // Wait for Chromium to reach the actual native content size.
    assert.ok(Math.abs(actual[0] - width) <= 2 && Math.abs(actual[1] - height) <= 2, JSON.stringify(actual))
    await w.waitForFunction(
      ([x, y]) => Math.abs(innerWidth - x) < 2 && Math.abs(innerHeight - y) < 2,
      actual
    )
    assert.equal(await w.evaluate(() => devicePixelRatio), scale)
  }
  async function aligned(nav, immediate = false) {
    const result = await nav.evaluate(async (el) => {
      await new Promise(requestAnimationFrame)
      const mark = el.querySelector('.slide-mark')
      const moving = mark.getAnimations().length
      await Promise.allSettled(mark.getAnimations().map((a) => a.finished))
      const selected = el.querySelector('button[aria-current="page"]')
      const a = selected.getBoundingClientRect()
      const b = mark.getBoundingClientRect()
      const delta = ['top', 'left', 'width', 'height'].map((edge) => Math.abs(b[edge] - a[edge]))
      return { scroll: el.scrollTop, delta, moving }
    })
    assert.ok(Math.max(...result.delta) < 1, JSON.stringify(result))
    if (immediate) assert.equal(result.moving, 0)
    return result.scroll
  }

  // Interrupt actual CSS transitions before they reach their destination. The
  // next transition must start exactly where the previous one was interrupted.
  async function rapid(nav, selector) {
    await nav.locator(selector).first().click()
    await aligned(nav)
    const moves = await nav.evaluate(async (el, selector) => {
      const mark = el.querySelector('.slide-mark')
      const buttons = el.querySelectorAll(selector)
      const y = () => new DOMMatrix(getComputedStyle(mark).transform).f
      const trace = []
      for (const index of [2, 3, 1, 0, 3, 0]) {
        const from = y()
        const target = buttons[index]
        target.click()
        // Let React commit and the mutation observer retarget before the next
        // frame. A slow page mount can consume the entire animation duration.
        await new Promise(queueMicrotask)
        const move = mark.getAnimations().find((a) => a.transitionProperty === 'transform')
        if (!move)
          throw Error('Missing slide ' + JSON.stringify({ index, from, at: y(), to: target.offsetTop }))
        move.pause()
        move.currentTime = 0
        const start = y()
        move.currentTime = move.effect.getTiming().duration * 0.35
        const mid = y()
        el.scrollTop += index % 2 ? 9 : -9
        trace.push({ from, start, mid, scrolled: y(), to: target.offsetTop })
      }
      for (const move of mark.getAnimations()) move.finish()
      return trace
    }, selector)
    for (const m of moves) {
      assert.ok(Math.abs(m.start - m.from) < 1, JSON.stringify(m))
      assert.ok((m.mid - m.start) * (m.to - m.mid) > 0, JSON.stringify(m))
      assert.equal(m.scrolled, m.mid)
    }
    await aligned(nav)
    console.log('PASS rapid and reverse while scrolling', selector, scale)
  }

  // Also sample unpaused frames with real pointer input, including an immediate
  // reversal. While the destination stays put, distance must never increase.
  async function clickBurst(nav, selector) {
    const trace = await nav.evaluateHandle((el) => {
      const mark = el.querySelector('.slide-mark')
      const frames = []
      let frame
      function sample() {
        const target = el.querySelector('button[aria-current="page"]')
        const y = new DOMMatrix(getComputedStyle(mark).transform).f
        frames.push({ to: target.offsetTop, distance: Math.abs(y - target.offsetTop) })
        frame = requestAnimationFrame(sample)
      }
      sample()
      return () => {
        cancelAnimationFrame(frame)
        return frames
      }
    })
    const buttons = nav.locator(selector)
    for (const i of [3, 1, 2, 0, 3, 0]) await buttons.nth(i).click()
    await aligned(nav)
    const frames = await trace.evaluate((stop) => stop())
    await trace.dispose()
    assert.ok(new Set(frames.map((f) => f.to)).size > 1)
    for (const [i, f] of frames.entries()) {
      const previous = frames[i - 1]
      if (f.to === previous?.to) assert.ok(f.distance <= previous.distance + 1, JSON.stringify(frames))
    }
    console.log('PASS pointer burst', selector, frames.length, 'frames')
  }

  async function wheel(nav) {
    await nav.evaluate((el) => {
      el.scrollTop = 0
    })
    await nav.hover()
    const el = await nav.elementHandle()
    await w.mouse.wheel(0, 120)
    await w.waitForFunction((node) => node.scrollTop > 20, el)
    const down = await aligned(nav)
    await w.mouse.wheel(0, -120)
    await w.waitForFunction(([node, y]) => node.scrollTop < y, [el, down])
    await aligned(nav)
    await el.dispose()
  }

  async function hoverEdge(nav) {
    const row = nav.locator(':scope > *').nth(2)
    await row.waitFor()
    await w.mouse.move(2, 2)
    const clipped = await row.evaluate((row) => {
      const el = row.parentElement
      const view = el.getBoundingClientRect()
      el.scrollTop += row.getBoundingClientRect().top - view.top + 15
      return {
        before: el.scrollTop,
        x: view.left + 45,
        y: view.top + 6,
        top: row.getBoundingClientRect().top - view.top
      }
    })
    assert.ok(clipped.top < -10, JSON.stringify(clipped))
    await w.mouse.move(clipped.x, clipped.y)
    const picked = nav.locator(':scope > :is(.picked, [aria-selected=true])')
    await row.and(picked).waitFor()
    const after = await nav.evaluate(async (el) => {
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      return el.scrollTop
    })
    assert.ok(Math.abs(clipped.before - after) < 1, JSON.stringify({ ...clipped, after }))
    await w.keyboard.press('ArrowUp')
    await nav.locator(':scope > *').nth(1).and(picked).waitFor()
    assert.ok(
      await picked.evaluate(
        (b) => b.getBoundingClientRect().top >= b.parentElement.getBoundingClientRect().top - 1
      )
    )
    console.log('PASS clipped hover and keyboard reveal', clipped.before, after)
  }

  const playlists = library.locator('.playlist-nav')
  // An external page change has no preceding click to bring the item above
  // the floating player. Verify both the reveal and the available end padding.
  async function lastPlaylist() {
    await playlists.last().evaluate((b) => b.click())
    await aligned(library, true)
    const room = await library.evaluate((nav) => {
      const end = nav.querySelector('.playlist-nav:last-of-type')
      const inset = parseFloat(getComputedStyle(nav).scrollPaddingBottom)
      return nav.getBoundingClientRect().bottom - end.getBoundingClientRect().bottom - inset
    })
    await playlists.nth(-2).focus()
    await w.keyboard.press('Tab')
    assert.ok(await playlists.last().evaluate((b) => b === document.activeElement))
    return room
  }

  await resize(900, 570)
  await rapid(library, '.nav:not(.playlist-nav)')
  await clickBurst(library, '.nav:not(.playlist-nav)')
  await wheel(library)
  await library.locator('.nav').first().click()
  await library.evaluate((el) => {
    el.scrollTop = 350
  })
  const before = await aligned(library)
  await resize(900, 630)
  assert.ok(before > 300 && Math.abs(before - (await aligned(library))) <= 1)
  await w.locator('.open-cover').click()
  await library.waitFor({ state: 'hidden' })
  await w.keyboard.press('Escape')
  await library.locator('.slide-mark').waitFor()
  const restored = await aligned(library, true)
  assert.ok(Math.abs(before - restored) < 1, JSON.stringify({ before, restored }))
  await playlists.nth(6).click()
  await aligned(library, true)
  await update({ annualTabEnabled: false })
  await library.locator('[aria-label="听歌报告"]').waitFor({ state: 'detached' })
  await aligned(library, true)
  await update({ annualTabEnabled: true, showTabText: false })
  await w.waitForSelector('.library > aside.icons-only')
  await aligned(library, true)
  const compactRoom = await lastPlaylist()
  await rapid(library, '.playlist-nav')
  await library.screenshot({ path: join(shots, 'library-compact.png') })
  for (const showTabText of [true, false, true, false, true]) {
    await update({ showTabText })
    await w.waitForSelector('.library > aside' + (showTabText ? ':not(.icons-only)' : '.icons-only'))
    await aligned(library, true)
  }
  const fullRoom = await lastPlaylist()
  assert.ok(compactRoom >= -1 && fullRoom >= -1, JSON.stringify({ compactRoom, fullRoom }))
  console.log('PASS resize, playback return, menu removal, compact mode and last playlist', {
    before,
    restored,
    compactRoom,
    fullRoom
  })

  const opener = w.getByRole('button', { name: '设置', exact: true }).first()
  await opener.click()
  await rapid(settings, 'button[data-page]')
  await clickBurst(settings, 'button[data-page]')
  await wheel(settings)
  const search = w.locator('.pref-search input')
  await search.fill('播放')
  await hoverEdge(w.locator('.pref-results'))
  await search.fill('zzzz-no-such-setting')
  await settings.locator('.slide-mark').waitFor({ state: 'hidden' })
  await search.press('Escape')
  await aligned(settings, true)
  await update({ language: 'en', appearanceMode: 'light', theme: 'day' })
  await w.waitForSelector('main.light')
  await resize(690, 490)
  await rapid(settings, 'button[data-page]')
  const last = settings.locator('button[data-page]').last()
  await w.mouse.move(2, 2)
  await last.focus()
  await last.press('Enter')
  await aligned(settings, true)
  assert.ok(await last.evaluate((b) => b === document.activeElement && b.ariaCurrent === 'page'))
  await settings.screenshot({ path: join(shots, 'settings-en.png') })
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await settings.locator('button[data-page]').nth(-2).click()
  await aligned(settings, true)
  await w.keyboard.press('Escape')
  await settings.waitFor({ state: 'hidden' })
  assert.ok(
    await w
      .getByRole('button', { name: 'Settings', exact: true })
      .first()
      .evaluate((b) => b === document.activeElement)
  )
  await playlists.nth(1).click()
  await aligned(library, true)
  console.log('PASS settings search, keyboard, focus return, narrow window and reduced motion', scale)
  await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  await hoverEdge(w.locator('.command-list'))
  await w.keyboard.press('Escape')
  assert.deepEqual(errors, [])
} finally {
  try {
    await app?.close()
  } finally {
    profile.remove()
  }
}
