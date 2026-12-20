import { chromium } from 'playwright'
import { build } from 'vite'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

// Same React component and stylesheet as the player. Render only the
// controls under test. The temporary browser context never leaves this page.
const host = 'https://tooltips.test'
const entry = resolve('tests/e2e/virtual-hints-fixture.tsx')
const bundle = await build({
  configFile: false,
  logLevel: 'error',
  esbuild: { jsx: 'automatic' },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'hint-fixture',
      resolveId(id) {
        if (id === entry) return id
      },
      load(id) {
        if (id === entry)
          return `
    import {createRoot} from 'react-dom/client'
    import {Hints} from '../../src/renderer/src/ui/Tooltip'
    import { visibleRegions } from '../../src/shared/hintRegions'
    window.visibleRegions=visibleRegions
    createRoot(document.querySelector('main')).render(<>
      <button id="focus">Focus</button>
      <button id="target" data-tip="播放队列 · Queue and upcoming tracks" style={{position:'fixed',width:48,height:36,top:220,left:400}}>▶</button>
      <Hints/>
    </>)
  `
      }
    }
  ],
  build: {
    write: false,
    target: 'es2022',
    minify: false,
    cssCodeSplit: false,
    rollupOptions: { input: entry, output: { format: 'iife' } }
  }
})
const assets = bundle.output
const css = assets.find((a) => a.fileName.endsWith('.css')).source
const script = assets.find((a) => a.type === 'chunk').code
const html = '<meta charset="utf-8"><style>' + css + '</style><main></main>'
const channel =
  process.env.LIGHTMUSIC_TEST_BROWSER ||
  (existsSync(chromium.executablePath())
    ? 'chromium'
    : process.platform === 'win32'
      ? 'msedge'
      : 'chromium')
const browser = await chromium.launch({
  headless: true,
  channel,
  args: ['--window-size=960,680', '--screen-info={1920x1080 devicePixelRatio=1.25}']
})
try {
  const page = await browser.newPage({ viewport: null })
  page.setDefaultTimeout(5000)
  await page.route('**/*', (route) =>
    route.request().url() === host + '/'
      ? route.fulfill({ contentType: 'text/html', body: html })
      : route.abort()
  )
  await page.goto(host)
  await page.addScriptTag({ content: script })
  await page.locator('#target').waitFor()
  const cd = await page.context().newCDPSession(page)
  const call = (method, params = {}) => cd.send(method, params)
  const { windowId } = await call('Browser.getWindowForTarget')
  const screens = async () => (await call('Emulation.getScreenInfos')).screenInfos
  const move = async (left, top = 60, width = 940, height = 692) =>
    call('Browser.setWindowBounds', { windowId, bounds: { left, top, width, height } })
  const add = async (left = -1280, top = -144, devicePixelRatio = 1.75) =>
    (
      await call('Emulation.addScreen', {
        left,
        top,
        width: 1280 * devicePixelRatio,
        height: 900 * devicePixelRatio,
        devicePixelRatio,
        label: 'Side'
      })
    ).screenInfo
  const delay = (n) => page.waitForTimeout(n)

  const target = page.locator('#target'),
    active = page.locator('.control-hint:popover-open')

  // CDP supplies the virtual desktop. Calibrate the headless browser's
  // non-client border from a real input event rather than guessing its size.
  await page.evaluate(() => {
    addEventListener('pointermove', (e) => {
      window.border = [e.screenX - e.clientX - screenX, e.screenY - e.clientY - screenY]
    })
    window.opens = 0
    document.querySelector('.control-hint').addEventListener('beforetoggle', (e) => {
      if (e.newState === 'open') window.opens++
    })
  })
  await page.mouse.move(34, 56)
  const frame = () =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    )
  async function sync() {
    await frame()
    const monitors = await screens()
    return page.evaluate((ds) => {
      const [dx, dy] = window.border
      const win = { x: screenX + dx, y: screenY + dy, width: innerWidth, height: innerHeight }
      const regions = window.visibleRegions(
        win,
        ds.map((d) => ({ x: d.left, y: d.top, width: d.width, height: d.height }))
      )
      const data = regions ? JSON.stringify(regions) : ''
      if (document.documentElement.dataset.hintRegions !== data)
        document.documentElement.dataset.hintRegions = data
      return { ...win, dpr: devicePixelRatio, regions }
    }, monitors)
  }
  async function place(left, top = 60) {
    await move(left, top)
    await frame()
    // Chromium may resize the non-client frame when the destination has
    // a different DPI. Settle on the requested desktop origin.
    await move(left, top)
    return sync()
  }
  async function sample(d, x, y = 205) {
    await page.mouse.move(16, 36)
    const win = await sync()
    await target.evaluate(
      (el, p) => {
        el.style.left = p.x + 'px'
        el.style.top = p.y + 'px'
      },
      { x, y }
    )
    await target.hover()
    await active.waitFor()
    await delay(180)
    const error = await target.evaluate(
      async (el, { win, d }) => {
        let prev
        for (let i = 0; i < 8; i++) {
          await new Promise((done) => requestAnimationFrame(done))
          const t = document.querySelector('.control-hint:popover-open')
          if (!t || getComputedStyle(t).opacity !== '1') return 'flicker'
          const b = t.getBoundingClientRect(),
            r = el.getBoundingClientRect()
          if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight)
            return 'outside window'
          if (
            b.left + win.x < d.left ||
            b.top + win.y < d.top ||
            b.right + win.x > d.left + d.width ||
            b.bottom + win.y > d.top + d.height
          )
            return 'outside display: ' + JSON.stringify({ b: b.toJSON(), win, d })
          if (b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top)
            return 'occluded'
          if (prev && Math.hypot(prev.x - b.x, prev.y - b.y) > 0.15) return 'wander'
          prev = b
        }
        return ''
      },
      { win, d }
    )
    assert.equal(error, '')
  }
  const primary = async () => (await screens()).find((d) => d.isPrimary)
  const start = await primary()
  console.log('Headless browser', browser.version())
  assert.equal(start.devicePixelRatio, 1.25)
  await place(180)
  await sample(start, 370)
  const second = await add()
  const closed = () => active.waitFor({ state: 'detached' })
  await closed()
  assert.equal((await screens()).length, 2)
  assert(second.left < 0 && second.top < 0)
  const left = await place(-1150, 10)
  assert(Math.abs(left.dpr - 1.75) < 0.001)
  await sample(second, 300)
  console.log('PASS hot-add, negative left and top, 125% → 175%')
  const drag = async (from, to) => {
    const opens = await page.evaluate(() => window.opens)
    for (let step = 1; step <= 16; step++) {
      await move(Math.round(from + ((to - from) * step) / 16))
      await sync()
      await closed()
    }
    await delay(480)
    assert.equal(await page.evaluate(() => window.opens), opens, 'hover reopened in motion')
  }
  await drag(-1150, 180)
  assert(Math.abs((await place(180)).dpr - 1.25) < 0.001)
  await sample(start, 180)
  await drag(180, -1150)
  assert(Math.abs((await place(-1150)).dpr - 1.75) < 0.001)
  await sample(second, 450)
  console.log('PASS 32 native-bound moves in two directions and no stale reopen')
  // Put the window across the seam and move the trigger across it. Check
  // both sides independently, including when a button spans both displays.
  let across = await place(-380)
  const seam = Math.round(-across.x)
  assert.equal(across.regions.length, 2)
  await sample(second, seam - 56)
  await sample(start, seam + 8)
  await sample(second, seam - 32)
  await sample(start, seam - 16)
  console.log('PASS spanning window, single-side and split anchors on both sides')
  // A keyboard hint should remain open and choose the new screen when
  // only its anchor moves across the seam, without restarting its transition.
  await page.mouse.move(16, 36)
  await page.locator('#focus').focus()
  await page.keyboard.press('Tab')
  await active.waitFor()
  await delay(180)
  const initialOpens = await page.evaluate(() => window.opens)
  for (const dx of [-44, -36, -27, -23, -15, -5, 8]) {
    await target.evaluate((el, x) => (el.style.left = x + 'px'), seam + dx)
    await frame()
    const r = await page.evaluate(() => {
      const t = document.querySelector('.control-hint:popover-open')
      if (!t) return null
      const b = t.getBoundingClientRect()
      return [b.left, b.right, getComputedStyle(t).opacity, window.opens]
    })
    assert(r, 'lost keyboard hint while moving through seam')
    assert(dx < -24 ? r[1] < seam : r[0] > seam, 'keyboard hint did not follow its anchor')
    assert.equal(r[2], '1')
    assert.equal(r[3], initialOpens)
  }
  await page.keyboard.press('Escape')
  await closed()
  console.log('PASS keyboard anchor traverses seam without hiding')
  // Move the second screen down so that a strip along the top of the
  // window has no output. The tooltip must flip down, away from that gap.
  await call('Emulation.updateScreen', { screenId: second.id, top: 300 })
  const low = (await screens()).find((s) => s.id === second.id)
  across = await place(-380)
  const row = Math.ceil(low.top - across.y + 4)
  await sample(low, 130, row)
  assert.equal(await active.getAttribute('data-side'), 'bottom')
  await page.mouse.move(16, 36)
  await target.evaluate((el) => (el.style.top = '12px'))
  await target.hover()
  await delay(540)
  await closed()
  console.log('PASS offset monitor gap, flip and hidden trigger')
  // The primary change rebases the whole virtual desktop. Do not reuse the
  // negative origin, a cached ID or the old desktop's working area.
  await sample(start, 530)
  await call('Emulation.setPrimaryScreen', { screenId: second.id })
  await closed()
  const swapped = await primary()
  assert.equal(swapped.id, second.id)
  assert.equal(swapped.left, 0)
  assert.equal(swapped.top, 0)
  await place(105, 50)
  await sample(swapped, 380)
  const other = (await screens()).find((d) => d.id !== swapped.id)
  await place(other.left + 86, other.top + 35)
  await sample(other, 350)
  await call('Emulation.setPrimaryScreen', { screenId: start.id })
  await closed()
  assert.equal((await primary()).id, start.id)
  console.log('PASS primary swap and restore')
  const away = (await screens()).find((d) => d.id === second.id)
  await place(away.left + 50, away.top + 40)
  await sample(away, 285)
  await call('Emulation.removeScreen', { screenId: second.id })
  await closed()
  assert.equal((await screens()).length, 1)
  await place(80)
  await sample(await primary(), 230)
  console.log('PASS unplug active secondary and return to remaining screen')
  for (const ratio of [1, 1.5, 2]) {
    const first = await primary()
    const right = await add(first.left + first.width, 0, ratio)
    await closed()
    const pos = await place(right.left + 65)
    assert(Math.abs(pos.dpr - ratio) < 0.001)
    await sample(right, 310)
    await place(50)
    await page.mouse.move(45, 50)
    await target.hover()
    await call('Emulation.removeScreen', { screenId: right.id })
    await delay(540)
    await closed()
    await sample(await primary(), 250)
    console.log('PASS replug on right at ' + ratio * 100 + '%, remove during pending hover')
  }
} finally {
  await browser.close()
}
