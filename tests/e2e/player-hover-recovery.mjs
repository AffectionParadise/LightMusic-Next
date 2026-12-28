import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-player-focus-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = {}
for (const [i, id] of ids.entries()) {
  const filename = id + '.wav'
  const path = join(profile.path, filename)
  writeFileSync(path, guideWave(60).fill(0, 44))
  writeFileSync(
    join(profile.path, id + '.lrc'),
    '[00:00.00]First line\n[00:10.00]Second line\n[00:20.00]Third line\n[00:30.00]Fourth line\n[00:40.00]Fifth line\n[00:50.00]Sixth line'
  )
  data[id] = { id, path, filename, title: 'Sample ' + i, format: 'WAV', duration: 60, qualityChecked: true }
}
const layout = 'quality,speed,volume,float,lyrics,covers,queue'
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
    queue: ids.map((id) => ({ id, key: id })),
    current: ids[0],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      hotSearch: false,
      output: 'browser',
      style: 'normal',
      followOS: false,
      followSystemMotion: false,
      mode: 101,
      mute: true,
      language: 'zh',
      languageSystem: false,
      barLayout: layout,
      miniNext: true,
      miniExpandCover: true,
      miniTextShade: true,
      miniHide: false,
      miniLyric: true,
      miniClickThrough: false,
      deskSize: 40,
      foliaAutoHide: false,
      lock: false,
      commandKeys: { visualizerNext: { key: 'Ctrl+F8', global: false } }
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(10000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
const set = (patch) => send({ type: 'settings', patch })

async function expectState(item, read, expected, name) {
  const end = Date.now() + 3800
  let value
  do {
    value = await item.evaluate(read)
    if (value === expected) return
    await item.page().waitForTimeout(50)
  } while (Date.now() < end)
  assert.equal(value, expected, name)
}
const alpha = (e) => getComputedStyle(e).opacity
const bg = (e) => getComputedStyle(e).backgroundColor
const color = (e) => getComputedStyle(e).color
const visible = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
const keys = (e) => document.documentElement.hasAttribute('data-list-keys') && e.matches(':focus-visible')
const disc = (e) => getComputedStyle(e, '::before').backgroundColor
async function hoverAndLeave(item, read, away, what) {
  await away()
  await item.waitFor()
  await item.page().waitForTimeout(300)
  const idle = await item.evaluate(read)
  await item.hover()
  await item.page().waitForTimeout(320)
  assert.notEqual(await item.evaluate(read), idle, what + ' did not respond')
  await away()
  await expectState(item, read, idle, what + ' did not recover')
  return idle
}
try {
  await w.locator('main').waitFor()
  await send({ type: 'play', ids, index: 0 })
  await w.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.playing && s.lines.length >= 2
  })
  await send({ type: 'toggle' })
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  // 只改变圆角时尺寸不变，玻璃轮廓与内侧封面也应立即跟随。
  for (const [corners, radius, cover] of [['small', 4, 4], ['large', 38, 22], ['normal', 31, 14]]) {
    await set({ barStyle: 'liquid', corners })
    const glass = w.locator('main.corners-' + corners + ' .playback-bar[data-mode=full] .bar-glass[data-lens]')
    await glass.waitFor()
    await w.waitForFunction((radius) => {
      const bar = document.querySelector('.playback-bar[data-mode=full]')
      const r = Math.min(radius, bar.getBoundingClientRect().height / 2)
      return bar.querySelector('#bar-outline')?.getAttribute('d')?.includes('A' + r + ' ' + r + ' ')
    }, radius)
    const radii = await glass.evaluate((el) => {
      const bar = el.parentElement
      return [bar, el, bar.querySelector('.open-cover'), bar.querySelector('.open-cover .cover')].map(
        (node) => parseFloat(getComputedStyle(node).borderTopLeftRadius)
      )
    })
    assert.deepEqual(radii, [radius, radius, cover, cover])
  }
  await set({ barStyle: 'frosted' })
  const register = async (type) => {
    const event = app.waitForEvent('window', { timeout: 10000 })
    await send({ type })
    const page = await event
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(10000)
    return page
  }
  const away = () => w.mouse.move(16, 80)
  const volume = w.locator('footer .volume')
  const speaker = volume.locator('.btn')
  const range = volume.locator('input[type=range]')
  const output = volume.locator('output')
  const queue = w.locator('footer .queue-trigger')
  for (const width of [1320, 980]) {
    const size = await app.evaluate(({ BrowserWindow }, width) => {
      const win = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#main'))
      win.setContentSize(width, 720)
      return win.getContentSize()[0]
    }, width)
    await w.waitForFunction((width) => Math.abs(innerWidth - width) < 2, size)
    await away()
    await expectState(queue, alpha, '0', 'idle dock')
    await speaker.click()
    await expectState(output, visible, true, 'readout on click')
    await expectState(queue, alpha, '1', 'custom tools revealed')
    await away()
    await expectState(output, visible, false, 'readout after click')
    await speaker.click()
    await w.keyboard.press('Tab')
    await expectState(range, keys, true, 'keyboard range focus')
    await w.keyboard.press('ArrowLeft')
    await expectState(output, visible, true, 'keyboard readout')
    await away()
    await expectState(output, visible, false, 'keyboard readout after move')
    if (width < 1120) await expectState(range, alpha, '0', 'compact slider after move')
    assert.ok(await range.evaluate((e) => document.activeElement === e))
    const before = Number(await range.inputValue())
    await w.keyboard.press('ArrowRight')
    await expectState(output, visible, true, 'readout returns on key input')
    assert.ok(Number(await range.inputValue()) > before)
    await w.keyboard.press('Escape')
    await expectState(output, visible, false, 'dismiss via escape')
    await speaker.hover()
    await volume.locator('.exact-readout').click()
    await away()
    await volume.locator('.exact-editor input').waitFor()
    await w.keyboard.press('Escape')
    await w.mouse.move(24, 94)
    await expectState(output, visible, false, 'readout after editor')
    console.log('PASS 26 volume click, keyboard, pointer leave, keyboard resume, editor and Escape', size)
  }
  await speaker.hover()
  await queue.click()
  const panel = w.locator('.queue-board')
  await panel.getByRole('button', { name: '整理队列' }).click()
  await w.getByRole('menuitem', { name: /分组与检查/ }).hover()
  await w.getByRole('menuitem', { name: /按音源分组/ }).click()
  const note = panel.locator('.qb-note')
  const blank = await hoverAndLeave(note, bg, away, 'queue preview')
  for (let i = 0; i < 18 && !(await note.evaluate(keys)); i++) await w.keyboard.press('Tab')
  await expectState(note, keys, true, 'keyboard preview')
  await w.mouse.move(23, 103)
  await expectState(note, bg, blank, 'queue preview after keyboard')
  await note.click()
  await note.waitFor({ state: 'detached' })
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await expectState(queue, keys, true, 'restore queue focus')
  await away()
  await expectState(queue, alpha, '0', 'custom tools after Escape')
  console.log('PASS 25,65 custom tools and queue preview via nested menu, keyboard and click')
  const desk = await register('desktop')
  const reset = desk.locator('.desk-reset-size')
  await desk.locator('.desk-bar').waitFor()
  await desk.mouse.move(150, 80)
  await reset.click()
  await desk.waitForFunction(() => document.querySelector('.desk-reset-size')?.innerText === '32')
  await desk.keyboard.press('Tab')
  await desk.keyboard.press('Shift+Tab')
  await expectState(reset, keys, true, 'keyboard reset size')
  await desk.mouse.move(10, 60)
  await expectState(
    reset.locator('span'),
    (e) => getComputedStyle(e).textDecorationLine,
    'none',
    'reset underline after move'
  )
  const options = desk.locator('[data-tip="显示选项"]')
  await options.click()
  await desk.locator('.desk-choices').waitFor()
  await desk.keyboard.press('Escape')
  await desk.locator('.desk-choices').waitFor({ state: 'hidden' })
  await expectState(options, keys, true, 'options focus after Escape')
  await desk.mouse.move(10, 60)
  await desk.mouse.move(-10, 30)
  await expectState(desk.locator('.desk-tools'), alpha, '0', 'hide toolbar after Escape and leave')
  await desk.keyboard.press('Tab')
  await expectState(desk.locator('.desk-tools'), alpha, '1', 'show toolbar for keyboard')
  await send({ type: 'desktop' })
  console.log('PASS 60 desktop lyrics reset, options, Escape, mouse exit and Tab')
  const mini = await register('mini')
  const strip = mini.locator('.mini-strip.mini-pairs')
  await strip.waitFor()
  const transport = strip.locator('.mini-transport')
  const preview = (e) =>
    JSON.stringify([
      getComputedStyle(e.querySelector('.mini-art')).transform,
      getComputedStyle(e.querySelector('.mini-lyric')).backgroundColor
    ])
  await mini.mouse.move(-20, 20)
  await expectState(transport, alpha, '0', 'mini resting')
  await mini.waitForTimeout(300)
  const rest = await strip.evaluate(preview)
  await mini.mouse.move(130, 40)
  await expectState(transport, alpha, '1', 'mini transport')
  assert.notEqual(await strip.evaluate(preview), rest)
  const launcher = mini.getByRole('button', { name: '更多操作' })
  await launcher.click()
  await mini.locator('.mini-drawer').waitFor()
  await mini.keyboard.press('Escape')
  await mini.locator('.mini-drawer').waitFor({ state: 'detached' })
  await expectState(launcher, keys, true, 'mini focus restored')
  await mini.mouse.move(-10, 12)
  await expectState(transport, alpha, '0', 'mini transport after direct exit')
  await expectState(strip, preview, rest, 'mini cover and lyrics after direct exit')
  await mini.mouse.move(130, 40)
  await mini.keyboard.press('Tab')
  await expectState(strip.locator('.mini-expand'), keys, true, 'mini keyboard after drawer exit')
  await mini.mouse.move(-10, 12)
  await expectState(transport, alpha, '0', 'mini transport after Tab and direct exit')
  await expectState(strip, preview, rest, 'two lyrics after Tab and direct exit')
  await strip.locator('.mini-art').click()
  console.log('PASS 24 mini drawer, keyboard, direct pointer exit, artwork, two lyrics and transport')
  const open = w.getByRole('button', { name: '打开播放页', exact: true })
  const collapse = w.locator('header .collapse')
  await open.click()
  const line = w.locator('.lyric-scroll .line').filter({ hasText: 'Second line' }).first()
  const stamp = line.locator('.stamp')
  await line.locator('.line-body').hover()
  await expectState(stamp, alpha, '1', 'time stamp on hover')
  await stamp.click({ button: 'right' })
  await w.locator('.popup-menu').last().waitFor()
  await w.keyboard.press('Escape')
  await expectState(stamp, keys, true, 'keyboard stamp after context menu')
  await away()
  await expectState(stamp, alpha, '0', 'right-click stamp')
  await stamp.click()
  await w.mouse.move(20, 35)
  await expectState(line, (e) => e.classList.contains('now'), true, 'seek to lyric')
  await expectState(stamp, alpha, '0', 'seek stamp')
  await line.locator('.line-body').click({ button: 'right' })
  await w.locator('.popup-menu').last().waitFor()
  await w.mouse.click(18, 220)
  await w.locator('.popup-menu').waitFor({ state: 'detached' })
  await away()
  await expectState(stamp, alpha, '0', 'lyrics context menu outside click')
  console.log('PASS 55 lyric, context menu Escape, timestamp seek, outside click')
  const clear = await hoverAndLeave(collapse, disc, away, 'collapse')
  await collapse.click()
  await collapse.waitFor({ state: 'detached' })
  await set({ style: 'sonnet' })
  await open.click()
  await w.frameLocator('main > .folia').locator('#stage canvas').first().waitFor()
  await away()
  await expectState(collapse, disc, clear, 'collapse after reopening')
  console.log('PASS 56 collapse click and re-open')
  const launch = w.locator('.folia-launch')
  const idle = await hoverAndLeave(launch, bg, away, 'Folia')
  const stage = w.frameLocator('main > .folia').locator('body')
  const stageCross = async (item) => {
    await stage.evaluate((e) => {
      e.dataset.input = ''
      for (const type of ['pointerdown', 'pointerup', 'click'])
        window.addEventListener(
          type,
          (event) => {
            if (event.isTrusted) e.dataset.input += event.type + ' '
          },
          { capture: true, once: true }
        )
    })
    await item.hover()
    await w.mouse.move(34, 210)
    await w.mouse.down()
    await w.mouse.up()
    await expectState(
      stage,
      (e) => e.dataset.input,
      'pointerdown pointerup click ',
      'first click from ' + item
    )
  }
  await stageCross(launch)
  await expectState(launch, bg, idle, 'Folia click after leaving launcher')
  const play = w.locator('footer .play').first()
  const scale = (e) => getComputedStyle(e.querySelector('.control-icon')).scale
  const resting = await play.evaluate(scale)
  await stageCross(play)
  await expectState(play, scale, resting, 'Folia click after leaving footer')
  await stageCross(collapse)
  await expectState(collapse, disc, clear, 'Folia click after leaving header')
  console.log('PASS Folia first click after direct move from launcher, footer and collapse')
  await launch.click()
  const tools = w.locator('.folia-tools')
  const rate = tools.locator('.rate-button')
  const rateIdle = await hoverAndLeave(rate, bg, away, 'Folia rate')
  await rate.click()
  await w.locator('.popup-menu').last().waitFor()
  await w.keyboard.press('Escape')
  await expectState(rate, keys, true, 'rate keyboard focus')
  await w.mouse.move(25, 200)
  await expectState(rate, bg, rateIdle, 'Folia tools after closing menu')
  await w.keyboard.press('Escape')
  await tools.waitFor({ state: 'hidden' })
  await expectState(launch, keys, true, 'Folia keyboard focus')
  await w.waitForTimeout(240)
  assert.notEqual(await launch.evaluate(bg), idle, 'focus should remain until pointer movement')
  await w.mouse.move(30, 210)
  await expectState(launch, bg, idle, 'Folia pointer inside frame')
  assert.ok(await launch.evaluate((e) => document.activeElement === e), 'movement must not steal focus')
  console.log('PASS 57,58 Folia, nested rate menu, keyboard focus, direct movement into iframe')
  const card = w.locator('.folia-notice')
  const dismiss = card.locator('button')
  await w.keyboard.press('Control+F8')
  const tint = await hoverAndLeave(dismiss, color, away, 'Folia notice')
  await stageCross(dismiss)
  await expectState(dismiss, color, tint, 'notice after direct click into stage')
  await dismiss.focus()
  await w.keyboard.press('ArrowDown')
  await expectState(dismiss, keys, true, 'notice keyboard focus')
  await w.mouse.move(30, 210)
  await expectState(dismiss, color, tint, 'notice after pointer movement')
  await w.keyboard.press('Escape')
  await card.waitFor({ state: 'detached' })
  await w.keyboard.press('Control+F8')
  await dismiss.click()
  await card.waitFor({ state: 'detached' })
  console.log('PASS 59 Folia notification hover, keyboard, Escape and dismissal')
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
