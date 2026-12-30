import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { checkControls } from '../helpers/browser-ui.mjs'

// 用真实隐藏的 BrowserWindow 验证 Windows 停靠，不播放或修改系统任务栏。
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-island-lyrics-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = resolve('.scratch/runs/island-lyrics')
const scale = process.argv.includes('--200') ? 2 : process.argv.includes('--100') ? 1 : 1.25
const errors = []
let app, main
async function launch() {
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
  })
  main = await app.firstWindow()
  main.setDefaultTimeout(6500)
  main.on('pageerror', (e) => errors.push(e.message))
  await main.locator('main').waitFor()
}
const send = (cmd) => main.evaluate((c) => window.light.send(c), cmd)
const prefs = () =>
  main.evaluate(async () => {
    const { islandLyricOnly, islandLyricAlign, islandLyricBackground, islandLyricSize } = (
      await window.light.initial()
    ).prefs
    return [islandLyricOnly, islandLyricAlign, islandLyricBackground, islandLyricSize]
  })
async function open(trigger, selector) {
  const created = app.waitForEvent('window', { timeout: 6000 })
  await trigger()
  const page = await created
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.locator(selector).waitFor()
  return page
}
const popup = (trigger) => open(trigger, '.island-position-menu')
const dismiss = async (menu, parent) => {
  await Promise.all([menu.waitForEvent('close'), menu.keyboard.down('Escape')])
  await parent.keyboard.up('Escape')
}
const settle = (page) =>
  page.locator('.island-position-menu').evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))
  })
async function check(page, name) {
  await settle(page)
  await checkControls(page, '.island-position-menu')
  const insets = await page.locator('.island-position-menu').evaluate((el) => {
    const menu = el.getBoundingClientRect()
    const rows = [...el.children]
      .filter((row) => !row.classList.contains('menu-highlight'))
      .map((row) => row.getBoundingClientRect())
      .filter((row) => row.width > 0)
    const left = Math.min(...rows.map((row) => row.left)) - menu.left
    const right = menu.right - Math.max(...rows.map((row) => row.right))
    return { left, right }
  })
  assert.ok(Math.abs(insets.left - insets.right) < 1, `menu insets are uneven: ${JSON.stringify(insets)}`)
  await page.screenshot({ path: join(shots, name + '-' + scale + '.png') })
  assert.deepEqual(
    await page
      .locator('.island-position-menu')
      .evaluate((el) =>
        [
          el,
          ...el.querySelectorAll(
            'button,button > span,.menu-heading,.island-lyric-controls,.island-lyric-size'
          )
        ]
          .filter((row) => row.scrollWidth > row.clientWidth + 1)
          .map((row) => row.className)
      ),
    []
  )
}
try {
  mkdirSync(shots, { recursive: true })
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      lists: [],
      data: {},
      prefs: {
        language: 'zh',
        followOS: false,
        appearanceMode: 'dark',
        autoCheckUpdates: false,
        onlineLyrics: false,
        hotSearch: false,
        suggest: false,
        reduce: false
      }
    })
  )
  await launch()
  const strip = await open(() => send({ type: 'island' }), '.island-expand')
  // 静音期间音量配置仍能变化，相同的静音提示必须按原定时限退场。
  const original = await main.evaluate(async () => (await window.light.initial()).prefs.volume)
  const volume = original < 0.5 ? 0.75 : 0.25
  await send({ type: 'settings', patch: { mute: true } })
  const status = strip.locator('.island-volume')
  await status.filter({ hasText: '静音' }).waitFor()
  await send({ type: 'settings', patch: { volume } })
  const changed = await main.evaluate(async () => (await window.light.initial()).prefs)
  assert.equal(changed.volume, volume)
  assert.equal(changed.mute, true)
  await status.waitFor({ state: 'detached' })
  await send({ type: 'settings', patch: { mute: false, volume: original } })
  await status.waitFor()
  await status.waitFor({ state: 'detached' })
  console.log('PASS muted volume changes release the strip for lyrics')
  const checkLine = async (align, pixels, background) => {
    // 按当前菜单发布的偏好重放合成短句。
    const view = await strip.evaluate(
      () =>
        new Promise((resolve) => {
          const unwatch = window.light.watch(
            (state) => {
              unwatch()
              resolve(state)
            },
            () => {},
            () => {}
          )
        })
    )
    await (
      await app.browserWindow(strip)
    ).evaluate(
      (w, state) =>
        w.webContents.send('island-state', {
          ...state,
          time: 1,
          duration: 10,
          lines: [{ time: 0, text: '音乐岛预览', words: [] }]
        }),
      view
    )
    const line = strip.locator('.island-current .desktop-line')
    await line.waitFor()
    await line.evaluate(async (el) => {
      await Promise.allSettled(el.parentElement.getAnimations().map((a) => a.finished))
    })
    const layout = await line.evaluate((el) => [
      getComputedStyle(el).textAlign,
      getComputedStyle(el.parentElement).fontSize,
      getComputedStyle(el.closest('main')).backgroundImage !== 'none'
    ])
    assert.deepEqual(layout, [align, pixels + 'px', background])
  }
  const expand = strip.locator('.island-expand')
  const menu = await popup(() => expand.click({ button: 'right' }))
  await menu.emulateMedia({ reducedMotion: 'no-preference' })
  await settle(menu)
  const toggle = menu.getByRole('menuitemcheckbox', { name: '任务栏仅显示歌词' })
  const background = menu.getByRole('menuitemcheckbox', { name: '显示歌词背景' })
  const range = menu.getByRole('slider', { name: '歌词文字字号' })
  assert.deepEqual(await prefs(), [false, 'left', true, 13])
  assert.equal(await range.count(), 0)
  await menu.evaluate(() => {
    window.samples = []
    function sample() {
      const el = document.querySelector('.island-lyric-reveal')
      if (el) window.samples.push([el.offsetHeight, +getComputedStyle(el).opacity, el.inert])
      if (window.samples.length < 360) requestAnimationFrame(sample)
    }
    sample()
  })
  await toggle.click()
  await range.waitFor()
  await settle(menu)
  await menu.getByText('贴靠后生效').waitFor()
  await check(menu, 'free')
  await toggle.focus()
  await menu.keyboard.press('ArrowDown')
  await menu.locator('.segments button[data-value=left]:focus').waitFor()
  await menu.keyboard.press('ArrowRight')
  await menu.locator('.segments button[data-value=center][aria-pressed=true]:focus').waitFor()
  await menu.keyboard.press('ArrowDown')
  assert.ok(await background.evaluate((el) => el === document.activeElement))
  await menu.keyboard.press('Space')
  await menu.locator('.island-lyric-controls [aria-checked=false]').waitFor()
  await menu.keyboard.press('ArrowDown')
  assert.ok(await range.evaluate((el) => el === document.activeElement))
  assert.ok(
    await range.evaluate((el) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', keyCode: 229, bubbles: true, cancelable: true })
      )
    )
  )
  assert.equal(await range.inputValue(), '13')
  for (const [key, n] of [
    ['End', 22],
    ['Home', 11],
    ['ArrowRight', 12]
  ]) {
    await menu.keyboard.press(key)
    await menu.locator('.island-lyric-size output', { hasText: n + ' px' }).waitFor()
    assert.equal((await prefs())[3], n)
  }
  assert.deepEqual(await prefs(), [true, 'center', false, 12])
  assert.equal(await strip.locator('.island-lyric-only').count(), 0)
  await toggle.click()
  await menu.locator('.island-lyric-reveal').waitFor({ state: 'detached' })
  const trace = await menu.evaluate(() => window.samples)
  for (const closing of [true, false])
    assert.ok(
      trace.some(([h, o, exit]) => closing === exit && h > 0 && o > 0 && o < 1),
      JSON.stringify([closing, trace.slice(0, 10), trace.slice(-10)])
    )
  await toggle.click()
  await menu.waitForFunction(() => {
    const el = document.querySelector('.island-lyric-reveal')
    return el && +getComputedStyle(el).opacity > 0 && +getComputedStyle(el).opacity < 1
  })
  await toggle.evaluate((b) => b.click())
  await menu.locator('.island-lyric-reveal[inert]').waitFor({ state: 'attached' })
  await toggle.evaluate((b) => b.click())
  await range.waitFor()
  await settle(menu)
  await dismiss(menu, strip)
  console.log(
    'PASS right-click, disclosure frames, alignment, toggle, keyboard slider and undocked preview'
  )
  const card = await open(() => expand.click(), '[data-mode=wide]')
  const dock = card.locator('[data-action=dock]')
  const canDock = await dock.isVisible()
  if (canDock) {
    await dock.click()
    await strip
      .locator('[data-lyric-align=center][data-lyric-background=off][data-lyric-size="12"]')
      .waitFor()
    await checkLine('center', 12, false)
  }
  const more = card.locator('[data-action=position]')
  const m = await popup(() => more.click())
  await m.locator('.island-lyric-controls').waitFor()
  await settle(m)
  await m.getByRole('button', { name: '右对齐', exact: true }).click()
  await m.locator('[data-value=right][aria-pressed=true]').waitFor()
  const size = m.getByRole('slider', { name: '歌词文字字号' })
  await size.scrollIntoViewIfNeeded()
  const box = await size.boundingBox()
  await m.mouse.move(box.x + box.width - 1, box.y + box.height / 2)
  await m.mouse.down()
  await m.locator('input[data-dragging]').waitFor()
  await m.keyboard.press('Escape')
  await m.mouse.up()
  await m.locator('.island-lyric-size output', { hasText: '12 px' }).waitFor()
  assert.equal((await prefs())[3], 12)
  await m.mouse.move(box.x + 3, box.y + box.height / 2)
  await m.mouse.down()
  await m.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 6 })
  await m.mouse.up()
  await m.locator('.island-lyric-size output', { hasText: '22 px' }).waitFor()
  await m.getByRole('menuitemcheckbox', { name: '显示歌词背景' }).click()
  await m.locator('.island-lyric-controls [aria-checked=true]').waitFor()
  assert.deepEqual(await prefs(), [true, 'right', true, 22])
  if (canDock) {
    await strip
      .locator('[data-lyric-align=right][data-lyric-background=on][data-lyric-size="22"]')
      .waitFor()
    await checkLine('right', 22, true)
  }
  assert.equal(await card.locator('.island-lyric-only').count(), 0)
  await check(m, 'card')
  await dismiss(m, card)
  await card.locator('[data-action=position]:focus').waitFor()
  await main.getByRole('button', { name: '设置', exact: true }).first().click()
  const search = main.locator('.pref-search input')
  await search.fill('音乐岛')
  await search.press('Enter')
  await main.locator('.island-setting-strip.only[data-align=right][data-lyric-size="22"]').waitFor()
  const pm = await popup(() => strip.keyboard.press('Shift+F10'))
  await main.locator('[data-pref=islandLyricAlign] [data-value=center]').click()
  await main.locator('[data-pref=islandLyricBackground] input').uncheck()
  await main.locator('[data-pref=islandLyricSize] input[type=range]').press('Home')
  await pm.locator('[data-value=center][aria-pressed=true]').waitFor()
  await pm.locator('.island-lyric-controls [aria-checked=false]').waitFor()
  await pm.locator('.island-lyric-size output', { hasText: '11 px' }).waitFor()
  const inject = (page, patch) =>
    page.evaluate((patch) => window.light.act('position', { kind: 'lyrics', patch }), patch)
  await inject(pm, { islandLyricSize: 23 })
  await inject(pm, { islandLyricBackground: true, mute: true })
  await inject(strip, { islandLyricOnly: false })
  await inject(card, { islandLyricSize: 18 })
  await send({
    type: 'settings',
    patch: { language: 'en', reduce: true, appearanceMode: 'light', theme: 'day' }
  })
  await pm.locator('main.light.reduce').waitFor()
  assert.deepEqual(await prefs(), [true, 'center', false, 11])
  await check(pm, 'light')
  await pm.getByRole('menuitemcheckbox', { name: 'Lyrics only in taskbar' }).click()
  await pm.locator('.island-lyric-reveal').waitFor({ state: 'detached' })
  await pm.getByRole('menuitemcheckbox', { name: 'Lyrics only in taskbar' }).click()
  await pm.getByRole('slider', { name: 'Lyric text size' }).waitFor()
  await dismiss(pm, strip)
  console.log(
    'PASS card, pointer drag, settings sync, IPC scope, English light, reduced motion. Native taskbar docking:',
    canDock
  )
  await app.close()
  app = undefined
  await launch()
  assert.deepEqual(await prefs(), [true, 'center', false, 11])
  assert.deepEqual(errors, [])
  console.log('PASS restart persistence at scale', scale)
} finally {
  await app?.close()
  profile.remove()
}
