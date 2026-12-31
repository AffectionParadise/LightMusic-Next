import { checkSurface } from './dialog-surfaces.mjs'
import assert from 'node:assert/strict'
import { alignedPicker, pickerPreviews } from '../helpers/picker.mjs'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempSync(join(tmpdir(), 'lm-menus-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/menu-motion')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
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
const sample = { id: 's1', title: '晨光', artist: '轻音', album: '练习', duration: 173, format: 'FLAC' }
const lists = [
  { id: 'local', title: '本地音乐', kind: 'local', ids: [sample.id] },
  { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] },
  ...Array.from({ length: 24 }, (_, i) => ({
    id: 'list-' + i,
    title: '歌单 Playlist ' + i,
    kind: 'local',
    ids: [sample.id]
  }))
]
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({ version: 1, prefs, lists, history: [sample.id], data: { [sample.id]: sample } })
)
const scale = ([125, 150, 175, 200].find(dpi => process.argv.includes('--' + dpi)) ?? 100) / 100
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
  assert.ok(Math.abs(await w.evaluate(() => devicePixelRatio) - scale) < 0.02, 'device scale ' + scale)
  const win = await app.browserWindow(w)
  await win.evaluate((win) => win.setContentSize(1080, 770))
  const root = w.locator('.popup-menu:not(.child-menu)')
  const child = w.locator('.popup-menu.child-menu')
  const key = (name) => w.keyboard.press(name)
  const button = (name) => w.getByRole('button', { name, exact: true }).first()
  const settle = (menu) =>
    menu.evaluate(async (el) => {
      await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))
    })
  const buttons = root.locator('button:enabled')
  async function aligned(menu, expected, instant = false) {
    if (!instant) await settle(menu)
    const pos = await menu.evaluate((el) => {
      const mark = el.querySelector('.menu-highlight')
      const button = el.querySelector('button:focus')
      if (!button) return { focus: -1 }
      const a = mark.getBoundingClientRect()
      const b = button.getBoundingClientRect()
      return {
        focus: [...el.querySelectorAll('button:enabled')].indexOf(button),
        radius: getComputedStyle(button).borderRadius,
        highlight: getComputedStyle(mark).borderRadius,
        delta: Math.max(...['top', 'left', 'width', 'height'].map((k) => Math.abs(a[k] - b[k]))),
        opacity: getComputedStyle(mark).opacity,
        moving: mark.getAnimations().length
      }
    })
    if (expected !== undefined) assert.equal(pos.focus, expected, JSON.stringify(pos))
    assert.equal(pos.radius, pos.highlight)
    assert.ok(parseFloat(pos.radius) > 0 && pos.delta < 0.1 && pos.opacity === '1' && !pos.moving, JSON.stringify(pos))
  }
  const hidden = async (menu) => {
    assert.equal(await menu.locator('.menu-highlight').evaluate((m) => getComputedStyle(m).opacity), '0')
  }
  const close = async () => {
    await key('Escape')
    await root.waitFor({ state: 'detached' })
    assert.equal(await w.locator('.menu-exit .menu-highlight').count(), 0)
  }

  const main = button('主菜单')
  await main.click()
  await settle(root)
  await hidden(root)
  await buttons.nth(3).hover()
  await aligned(root, 3)
  await key('ArrowDown')
  await aligned(root, 4)
  await key('ArrowUp')
  await aligned(root, 3)
  await root.locator('.menu-heading').first().hover()
  await hidden(root)
  await buttons.nth(1).hover()
  await aligned(root, 1)
  // 在一次过渡完成前双向中断 CSS 移动。每次重新定位均从上一绘制位置开始。
  const trace = await root.evaluate(async (el) => {
    const m = el.querySelector('.menu-highlight')
    const buttons = el.querySelectorAll('button:enabled')
    const y = () => m.getBoundingClientRect().top
    const samples = []
    for (const i of [2, 3, 4, 2, 1, 4, 1]) {
      const from = y()
      const b = buttons[i]
      const rect = b.getBoundingClientRect()
      b.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerType: 'mouse',
          clientX: rect.left + 20,
          clientY: rect.top + 10
        })
      )
      const move = m.getAnimations().find((a) => a.transitionProperty === 'transform')
      if (!move) throw Error('No transform to row ' + i)
      move.pause()
      move.currentTime = 0
      const start = y()
      move.currentTime = move.effect.getTiming().duration * 0.25
      const mid = y()
      if (i === 3) {
        // 模拟目标不动而异步计数出现。
        const count = document.createElement('small')
        count.textContent = '999+'
        b.append(count)
        await new Promise(queueMicrotask)
        count.remove()
        await new Promise(queueMicrotask)
      }
      samples.push({ from, start, mid, refreshed: y(), to: rect.top })
    }
    for (const move of m.getAnimations()) move.finish()
    return samples
  })
  for (const step of trace) {
    assert.ok(Math.abs(step.from - step.start) < 1, JSON.stringify(step))
    assert.ok(Math.abs(step.mid - step.refreshed) < 1, JSON.stringify(step))
    assert.ok((step.mid - step.start) * (step.to - step.mid) > 0, JSON.stringify(step))
  }
  await aligned(root, 1)
  // 相邻长译文改变行高，移动和高度须连续过渡，重排后仍与目标重合。
  const taller = await root.evaluate((el) => {
    const mark = el.querySelector('.menu-highlight')
    const button = el.querySelectorAll('button:enabled')[2]
    const from = mark.getBoundingClientRect().height
    button.style.minHeight = '60px'
    const rect = button.getBoundingClientRect()
    button.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerType: 'mouse', clientX: rect.left + 20, clientY: rect.top + 10
    }))
    const height = mark.getAnimations().find((a) => a.transitionProperty === 'height')
    if (!height) throw Error('No height transition')
    height.pause()
    height.currentTime = height.effect.getTiming().duration / 2
    const mid = mark.getBoundingClientRect().height
    for (const move of mark.getAnimations()) move.finish()
    return { from, mid, to: rect.height }
  })
  assert.ok(taller.from < taller.mid && taller.mid < taller.to, JSON.stringify(taller))
  await aligned(root, 2)
  // 指针停在变高行的末端。菜单整体缩放时下一行会经过此处，但不应抢走焦点。
  const spill = await buttons.nth(2).evaluate(async button => {
    const menu = button.closest('.popup-menu')
    const wrong = []
    const changed = event => { if (event.target !== button) wrong.push(event.target.textContent) }
    menu.addEventListener('focusin', changed)
    button.style.minHeight = '88px'
    const box = button.getBoundingClientRect()
    const clientX = box.left + 20, clientY = box.bottom - 2
    const target = document.elementFromPoint(clientX, clientY)
    if (!button.contains(target)) throw Error('expanded row is not reachable')
    target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX, clientY }))
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    await Promise.allSettled(menu.getAnimations().map(a => a.finished))
    menu.removeEventListener('focusin', changed)
    if (!button.contains(document.elementFromPoint(clientX, clientY))) throw Error('row shifted after resize')
    return wrong
  })
  assert.deepEqual(spill, [])
  await aligned(root, 2)
  await buttons.nth(2).evaluate((b) => b.style.removeProperty('min-height'))
  await key('ArrowUp')
  await aligned(root, 1)
  await buttons.nth(5).hover()
  await aligned(root, 5, true)
  await w.mouse.move(8, 8)
  await hidden(root)
  await key('Home')
  await aligned(root, 0)
  await close()
  assert.ok(await main.evaluate((b) => b === document.activeElement))
  console.log('PASS main menu geometry, rapid retarget, reversal, separator and input handoff', scale)

  // 在绘制前固定指定帧。分开测量退场重开和内容伸缩中途关闭，避免调度速度掩盖闪烁。
  const copy = w.locator('.main-menu.menu-exit')
  const freezeNext = (selector, time) => w.evaluate(({ selector, time }) => {
    new MutationObserver((_, observer) => {
      const node = document.querySelector(selector)
      if (!node) return
      observer.disconnect()
      for (const motion of node.getAnimations()) {
        motion.pause()
        motion.currentTime = time
      }
    }).observe(document.body, { childList: true, subtree: true })
  }, { selector, time })
  const pose = (menu) => menu.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return { x, y, width, height, opacity: Number(getComputedStyle(el).opacity) }
  })
  function continuous(from, to) {
    for (const k of Object.keys(from))
      assert.ok(Math.abs(from[k] - to[k]) < (k === 'opacity' ? 0.01 : 0.1), JSON.stringify({ from, to }))
  }
  await copy.waitFor({ state: 'detached' })
  await main.press('ArrowDown')
  await settle(root)
  await freezeNext('.main-menu.menu-exit', 51)
  await close()
  const fading = await pose(copy)
  assert.ok(fading.opacity > 0.1 && fading.opacity < 0.9)
  await freezeNext('.main-menu.popup-menu', 0)
  await main.press('ArrowDown')
  continuous(fading, await pose(root))
  assert.equal(await copy.count(), 0)
  await root.evaluate((el) => {
    for (const a of el.getAnimations()) a.finish()
    el.style.width = '282.5px'
  })
  await w.waitForFunction(() => {
    const el = document.querySelector('.main-menu.popup-menu')
    const move = el.getAnimations().find((a) => !(a instanceof CSSAnimation || a instanceof CSSTransition) &&
      a.effect.getKeyframes()[0].scale)
    if (!move) return false
    move.pause()
    move.currentTime = 37
    return true
  })
  const resizing = await pose(root)
  assert.ok(resizing.width < 281)
  await freezeNext('.main-menu.menu-exit', 0)
  await close()
  continuous(resizing, await pose(copy))
  await copy.evaluate((el) => el.getAnimations().forEach((a) => a.finish()))
  await copy.waitFor({ state: 'detached' })
  assert.ok(await main.evaluate((b) => b === document.activeElement))
  console.log('PASS interrupted menu exit and fractional resize handoff', scale)

  await w.locator('.playlist-nav').first().click()
  await button('歌单操作').click()
  await settle(root)
  await buttons.first().hover()
  await aligned(root, 0)
  await root.locator('button:disabled').first().hover()
  await hidden(root)
  await key('ArrowDown')
  await aligned(root, 1)
  await close()
  console.log('PASS disabled playlist commands')

  await button('播放历史').click()
  const row = w.locator('.hist-row').first()
  await row.click({ button: 'right' })
  await settle(root)
  const commands = () => root.locator('button').evaluateAll((nodes) =>
    nodes.map((b) => [b.textContent, b.disabled, b.querySelector('[data-icon]')?.dataset.icon]))
  const expected = await commands()
  await close()
  const more = row.locator('button[aria-label^="更多操作"]')
  await more.press('Shift+F10')
  await settle(root)
  assert.deepEqual(await commands(), expected)
  await close()
  assert.ok(await more.evaluate((b) => b === document.activeElement))
  await row.click({ button: 'right' })
  await settle(root)
  await key('Home')
  for (const [corners, outer, inner] of [['small', 4, 2], ['large', 22, 16], ['normal', 14, 8]]) {
    await w.evaluate((corners) => window.light.send({ type: 'settings', patch: { corners } }), corners)
    await w.locator('main.corners-' + corners).waitFor()
    await aligned(root, 0)
    const radii = await root.evaluate((menu) =>
      [menu, menu.querySelector('.menu-highlight')].map((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))
    )
    assert.deepEqual(radii, [outer, inner], 'context menu ' + corners)
  }
  // 独立工具窗口会为两侧滚动槽同时留白。即使没有溢出，左槽也会移动绝对定位原点。
  await root.evaluate((menu) => { menu.style.scrollbarGutter = 'stable both-edges' })
  await key('ArrowDown')
  await aligned(root, 1)
  await root.evaluate((menu) => menu.style.removeProperty('scrollbar-gutter'))
  await key('Home')
  await aligned(root, 0)
  const subs = root.locator('button[aria-haspopup=menu]')
  const first = subs.nth(0)
  const second = subs.nth(1)
  await first.hover()
  await key('ArrowDown')
  await aligned(root)
  await w.waitForTimeout(170)
  assert.equal(await child.count(), 0, 'keyboard must cancel pending hover')
  await first.hover()
  await child.waitFor()
  const nextName = (await second.innerText()).trim()
  await second.hover()
  await w.getByRole('menu', { name: nextName, exact: true }).waitFor()
  assert.equal(await child.count(), 1)
  assert.equal(await root.locator('button[aria-expanded=true]').count(), 1)
  await key('ArrowLeft')
  await child.waitFor({ state: 'detached' })
  await aligned(root)
  assert.ok(await second.evaluate((b) => b === document.activeElement))
  await first.focus()
  await key('ArrowRight')
  await settle(child)
  await aligned(child, 0)
  const last = (await child.locator('button:enabled').count()) - 1
  await key('End')
  await aligned(child, last, true)
  await key('PageUp')
  await aligned(child)
  await key('Home')
  await aligned(child, 0)
  await child.locator('button').nth(3).hover()
  await aligned(child, 3)
  for (const delta of [120, 120, -120, -120]) {
    const top = await child.evaluate((el) => el.scrollTop)
    await w.mouse.wheel(0, delta)
    await w.waitForFunction((before) => document.querySelector('.child-menu')?.scrollTop !== before, top)
    await aligned(child, undefined, true)
    assert.ok(await child.evaluate((el) => el.querySelector('button:focus').matches(':hover')))
  }
  await child.screenshot({ path: join(shots, 'child-' + scale + '.png') })
  await key('ArrowLeft')
  await child.waitFor({ state: 'detached' })
  assert.ok(await first.evaluate((b) => b === document.activeElement))
  await close()
  assert.ok(await row.evaluate((b) => b === document.activeElement))
  console.log('PASS context menu, sibling exclusion, timer cancellation, scrolling and focus return', scale)

  await button('搜索').click()
  const picker = w.locator('.source-picker select')
  const original = await picker.inputValue()
  await picker.click()
  await w.locator('select:open').waitFor()
  const options = picker.locator('option')
  const preview = async (index) => assert.deepEqual(await pickerPreviews(picker), [index])
  for (const index of [1, 2, 3, 2, 1, 2]) {
    await options.nth(index).hover()
    await preview(index)
  }
  await key('ArrowDown')
  await preview(1)
  await key('ArrowUp')
  await preview(0)
  await options.nth(3).hover()
  await preview(3)
  await settle(picker)
  await alignedPicker(picker, 3)
  await key('Escape')
  assert.equal(await picker.inputValue(), original)
  assert.ok(await picker.evaluate((el) => el === document.activeElement))
  console.log('PASS native picker, pointer reversal, keys and cancellation', scale)

  // 用离线响应验证真实建议下拉框。
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async (_, kind, query) => {
      if (query === '旧词') await new Promise(resolve => setTimeout(resolve, 700))
      return {
        items: [],
        songs: [],
        notes: kind === 'suggest' ? Array.from({ length: 7 }, (_, i) => query + ' ' + i) : []
      }
    })
  })
  await picker.selectOption('NC')
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { suggest: true } }))
  const input = w.locator('.search-field input')
  await input.fill('晨光')
  const tips = w.locator('.lookup-tips')
  await checkSurface(w, '.lookup-tips')
  const tip = tips.locator('[role=option]')
  assert.deepEqual(await tip.locator('mark').allTextContents(), Array(7).fill('晨光'))
  await tip.nth(0).hover()
  await tip.nth(2).hover()
  await alignedPicker(tips, 2)
  await key('ArrowDown')
  await settle(tips)
  const painted = () => pickerPreviews(tips)
  assert.deepEqual(await painted(), [3])
  assert.equal(await input.getAttribute('aria-activedescendant'), 'lookup-tip-3')
  await tip.nth(1).hover()
  await w.waitForFunction(() => document.querySelector('#lookup-tip-1')?.ariaSelected === 'true')
  assert.deepEqual(await painted(), [1])
  await key('ArrowUp')
  assert.deepEqual(await painted(), [0])
  assert.ok(await input.evaluate((el) => el === document.activeElement))
  await key('Escape')
  await tips.waitFor({ state: 'detached' })
  await input.fill('旧词')
  await w.waitForTimeout(380)
  await input.fill('新词')
  await tip.first().filter({ hasText: '新词' }).waitFor()
  await key('ArrowUp')
  await w.waitForTimeout(460)
  assert.deepEqual(await painted(), [6])
  assert.match(await tip.last().innerText(), /新词/)
  assert.deepEqual(await tip.locator('mark').allTextContents(), Array(7).fill('新词'))
  await input.fill('')
  await tips.waitFor({ state: 'detached' })
  assert.equal(await w.locator('.search-page .lookup-match').count(), 0)
  assert.equal(await input.getAttribute('aria-activedescendant'), null)
  assert.ok(await input.evaluate(el => document.activeElement === el))
  console.log('PASS suggestion dropdown highlights and input focus', scale)

  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { language: 'en', appearanceMode: 'light', theme: 'day' }
    })
  )
  await w.waitForSelector('main.light')
  await win.evaluate((win) => win.setContentSize(690, 490))
  await button('Main menu').press('Enter')
  await root.waitFor()
  await key('End')
  await aligned(root, (await buttons.count()) - 1, true)
  await key('ArrowUp')
  await aligned(root, (await buttons.count()) - 2, true)
  await close()
  assert.equal(await w.locator('.menu-exit').count(), 0)
  console.log('PASS narrow English menu, light theme and reduced motion', scale)
  assert.deepEqual(errors, [])
} finally {
  try {
    await app?.close()
  } finally {
    // Windows 上 GPU 缓存句柄可能晚于窗口释放，只重试本轮新建的临时目录。
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}
