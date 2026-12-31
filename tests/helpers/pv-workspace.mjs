import assert from 'node:assert/strict'
import { checkEditorModes, checkEffectControls, checkOutputControls, checkTechniqueSelection } from './pv-controls.mjs'
import { checkControls } from './browser-ui.mjs'

export async function settleSurface(locator) {
  await locator.evaluate(async el => {
    await new Promise(resolve => requestAnimationFrame(resolve))
    const moving = el.getAnimations({ subtree: true }).filter(a => Number.isFinite(a.effect?.getTiming().iterations))
    await Promise.allSettled(moving.map(a => a.finished))
    await new Promise(resolve => requestAnimationFrame(resolve))
  })
}

async function measurements(frame) {
  return frame.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const widths = []
    const areas = 'body, .bar, .work, .col, .sec, .tabs, .pv-tabs, .pv-jump, .transport, .pv-arrange, .tl-bar, .cutinfo, .tabpane, .fields, .acts, .modes'
    for (const el of document.querySelectorAll(areas)) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) widths.push([el.className || el.tagName, el.scrollWidth, el.clientWidth])
    }
    const stage = document.getElementById('view')
    const box = stage.parentElement.getBoundingClientRect()
    const view = stage.getBoundingClientRect()
    const play = document.getElementById('btnPlay').getBoundingClientRect()
    const columns = getComputedStyle(document.querySelector('.work')).gridTemplateColumns.split(' ').length
    const fixedWidth = matchMedia('(min-width: 1051px)').matches
    const inside = view.width <= box.width + 1 && view.height <= box.height + 1
    const ratio = (view.width / view.height) / (stage.width / stage.height)
    const visible = [...document.querySelectorAll('.themeSel')].filter(el => el.offsetWidth > 0)
    const icons = [...document.querySelectorAll('.acts .pv-icon')].filter(el => el.offsetWidth && !el.closest('[inert]'))
    const offsets = icons.map(button => {
      const b = button.getBoundingClientRect()
      const s = button.querySelector('svg').getBoundingClientRect()
      return Math.max(Math.abs(s.left + s.right - b.left - b.right), Math.abs(s.top + s.bottom - b.top - b.bottom)) / 2
    })
    return {
      viewport: [innerWidth, innerHeight], columns, fixedWidth, widths, inside, ratio, themes: visible.length,
      icons: offsets.length, iconError: Math.max(0, ...offsets),
      play: [play.width, play.height], preview: [view.width, view.height]
    }
  })
}

export async function checkWorkspace({ frame, w, app, day, en, shot }) {
  const el = id => frame.locator('#' + id)
  const win = await app.browserWindow(w)
  const original = await win.evaluate(b => b.webContents.getZoomFactor())
  const density = await w.evaluate(() => devicePixelRatio) / original
  async function resize(zoom) {
    await win.evaluate((b, z) => b.webContents.setZoomFactor(z), zoom)
    for (const target of [w, frame])
      await target.waitForFunction(dpi => Math.abs(devicePixelRatio - dpi) < .02, density * zoom)
    await frame.waitForFunction(() => Math.abs(visualViewport.width - document.documentElement.clientWidth) < 1)
  }
  const checks = []
  const run = async mode => {
    for (const zoom of [1, 1.25, 1.5, 1.75, 2]) {
      await resize(zoom)
      const info = await measurements(frame)
      await checkControls(frame, '文字 PV ' + mode + ' ' + zoom)
      checks.push({ mode, zoom, ...info })
      if (zoom === 2) await shot('zoom-' + mode)
    }
    await resize(original)
  }
  if (en) {
    await run('compact')
    await el('btnMenu').click()
    await el('btnSave').waitFor()
    await shot('menu')
    await w.keyboard.press('Escape')
    await el('btnSave').waitFor({ state: 'hidden' })
    assert.equal(await frame.evaluate(() => document.activeElement.id), 'btnMenu')
    await el('btnMenu').click()
    await frame.locator('[data-jump=lyrics]').click()
    await frame.waitForFunction(() => document.activeElement.id === 'lyrics')
    const panel = frame.locator('.pv-project-panel')
    assert.ok(await panel.evaluate(el => el.inert && el.ariaHidden === 'true'))
    await settleSurface(panel)
    assert.ok(await el('btnSave').isHidden())
  }
  await el('modeEasy').click()
  await run('easy')
  await el('modePro').click()
  await run('pro')
  if (!en) {
    const size = await win.evaluate(b => b.getContentSize())
    for (const requested of [[1074, 760], [1078, 760], [1366, 768], [1920, 1080], [2560, 1440], size]) {
      await win.evaluate((b, value) => b.setContentSize(...value), requested)
      const actual = await win.evaluate(b => b.getContentSize())
      await w.waitForFunction(width => Math.abs(innerWidth - width) < 2, actual[0])
      await frame.waitForFunction(width => Math.abs(innerWidth - (width - 26)) < 2, actual[0])
      checks.push({ requested, actual, ...await measurements(frame) })
    }
    await w.emulateMedia({ forcedColors: 'active' })
    await frame.waitForFunction(() => matchMedia('(forced-colors: active)').matches)
    await el('modeEasy').focus()
    await w.keyboard.press('Tab')
    assert.ok(await frame.evaluate(() => document.activeElement.matches(':focus-visible') &&
      getComputedStyle(document.activeElement).outlineStyle === 'solid'))
    await w.emulateMedia({ forcedColors: 'none' })
    await frame.waitForFunction(() => !matchMedia('(forced-colors: active)').matches)
  }
  if (en) {
    for (const [area, id] of [['lyrics', 'lyrics'], ['style', 'pv-tab-style'], ['export', 'pv-tab-out'], ['preview', 'btnPlay']]) {
      await frame.locator('[data-jump=' + area + ']').click()
      await frame.waitForFunction(expected => {
        const target = document.activeElement
        const bounds = target.getBoundingClientRect()
        const hit = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
        return target.id === expected && !!hit && target.contains(hit)
      }, id)
    }
  }
  console.log('缩放、溢出和画面边界', JSON.stringify(checks))
  for (const result of checks) {
    assert.deepEqual(result.widths, [], JSON.stringify(result))
    if (result.requested) assert.equal(result.columns, result.fixedWidth ? 3 : 2)
    assert.equal(result.themes, 1)
    assert.equal(result.icons, result.mode === 'compact' ? 0 : 3)
    assert.ok(result.iconError < .1, JSON.stringify(result))
    assert.ok(result.inside && Math.abs(result.ratio - 1) < .01)
    assert.ok(Math.abs(result.play[0] - result.play[1]) < .1)
  }
  const theme = await frame.evaluate(() => [
    getComputedStyle(document.documentElement).getPropertyValue('--card-radius').trim(),
    document.documentElement.classList.contains('pv-day'),
    getComputedStyle(document.querySelector('.tabs'), '::before').transitionDuration
  ])
  if (day) assert.deepEqual(theme, ['4px', true, '0s'])
  await checkEditorModes({ frame, w, shot, settle: settleSurface })
  await el('btnReset').hover()
  const tip = frame.locator('.control-hint:popover-open')
  await tip.waitFor()
  const hint = await el('btnReset').getAttribute('data-tip')
  assert.match(hint, en ? /Reset this project/ : /清除歌词/)
  assert.equal(await tip.textContent(), hint)
  assert.equal(await el('btnReset').getAttribute('title'), null)
  assert.ok(await tip.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
  }))
  await el('btnTerms').click()
  const dialog = w.locator('dialog.decision[open]')
  await dialog.waitFor()
  await settleSurface(dialog)
  await shot('about')
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await frame.waitForFunction(() => document.activeElement.id === 'btnTerms' && document.hasFocus())
  await el('btnTour').click()
  await el('tour').waitFor()
  assert.ok(await el('app').evaluate(node => node.inert))
  await settleSurface(el('tour'))
  assert.equal(await frame.locator('#tourTitle').textContent(), en ? 'Enter lyrics' : '输入歌词')
  await shot('guide')
  await w.keyboard.press('ArrowRight')
  assert.match(await frame.locator('.tour-step').textContent(), /2\s*\//)
  await w.keyboard.press('Shift+Tab')
  assert.ok(await frame.evaluate(() => document.activeElement.matches('.tour-prev')))
  await w.keyboard.press('Enter')
  assert.match(await frame.locator('.tour-step').textContent(), /1\s*\//)
  await w.keyboard.press('Tab')
  assert.ok(await frame.evaluate(() => document.activeElement.matches('.tour-skip')))
  await w.keyboard.press('Escape')
  assert.ok(await el('tour').isHidden())
  assert.equal(await frame.evaluate(() => document.activeElement.id), 'btnTour')
  await el('modePro').click()

  const style = frame.locator('[data-tab=style]')
  const tech = frame.locator('[data-tab=tech]')
  await style.click()
  const time = await frame.evaluate(() => window.J.ui.t)
  await w.keyboard.press('ArrowRight')
  await frame.locator('[data-pane=fx]').waitFor()
  assert.equal(await frame.evaluate(() => window.J.ui.t), time)
  const intensity = el('fx_motion')
  const start = Number(await intensity.inputValue())
  await intensity.press(start === 1 ? 'ArrowLeft' : 'ArrowRight')
  assert.notEqual(Number(await intensity.inputValue()), start)
  assert.equal(await frame.evaluate(() => window.J.ui.t), time)
  await intensity.press(start === 1 ? 'ArrowRight' : 'ArrowLeft')
  await checkEffectControls({ frame, w, shot })
  await shot('effects')
  await tech.click()
  const filter = el('techFilter')
  await filter.fill('pv-no-such-setting')
  assert.equal(await frame.locator('#techLists details').count(), 0)
  assert.equal(await el('techTotal').textContent(), '0/0')
  assert.ok(await frame.locator('.pv-no-results').isVisible())
  await filter.press('Escape')
  assert.equal(await filter.inputValue(), '')
  await filter.fill('center')
  await frame.locator('#techLists details').first().waitFor()
  assert.equal(Number((await el('techTotal').textContent()).split('/')[1]), await frame.locator('#techLists .tcard').count())
  assert.match(await frame.locator('.filter .control-icon').evaluate(el => getComputedStyle(el).maskImage), /data:image\/svg\+xml/)
  await shot('techniques')
  await checkTechniqueSelection(frame)
  await frame.locator('.filter .field-clear').click()
  assert.equal(await filter.inputValue(), '')
  assert.equal(await frame.evaluate(() => document.activeElement.id), 'techFilter')
  await tech.press('End')
  await frame.locator('[data-pane=out]').waitFor()
  await checkOutputControls({ frame, w, shot, settle: settleSurface })
  await el('outAspect').selectOption('9:16')
  await frame.waitForFunction(() => document.querySelector('#view').width < document.querySelector('#view').height)
  const portrait = await measurements(frame)
  assert.ok(portrait.inside && Math.abs(portrait.ratio - 1) < .01)
  await el('outKey').selectOption('green')
  assert.ok(await frame.locator('[data-pane=out] .key-note').isVisible())
  await el('outKey').selectOption('off')
  await el('outAspect').selectOption('16:9')
  await frame.waitForFunction(() => document.querySelector('#view').width > document.querySelector('#view').height)
  // 两个档位都用实际编码能力检查。暂留先发查询结果，确认迟到的旧画幅不能改写面板。
  await frame.evaluate(() => {
    const probe = window.J.pickVideoCodec
    let held = false
    window.J.pickVideoCodec = async (...args) => {
      if (held) return probe(...args)
      held = true
      const codec = await probe(...args)
      await new Promise(resolve => { window.releaseCheck = resolve })
      return codec
    }
    window.restoreCheck = () => { window.J.pickVideoCodec = probe }
  })
  await el('outRes').selectOption('720')
  await frame.waitForFunction(() => window.releaseCheck)
  await el('outRes').selectOption('1440')
  await frame.waitForFunction(() => document.querySelector('#codecNote').textContent.includes('2560'))
  await frame.evaluate(async () => {
    window.releaseCheck()
    window.restoreCheck()
    await new Promise(resolve => requestAnimationFrame(resolve))
  })
  assert.match(await el('codecNote').textContent(), /2560/)
  await el('outRes').selectOption('1080')
  await frame.locator('[data-tab=out]').press('Home')
  await el('btnMute').press('Space')
  assert.equal(await el('btnMute').getAttribute('aria-pressed'), 'true')
  assert.ok(!await frame.evaluate(() => window.J.ui.playing))
  await el('btnMute').press('Space')
  const chip = frame.locator('#cutInfo .chip:enabled').first()
  await chip.click()
  await el('cutPick').waitFor()
  await w.keyboard.press('Escape')
  assert.ok(await el('cutPick').isHidden())
  assert.ok(await frame.evaluate(() => document.activeElement.matches('#cutInfo button.chip')))
  console.log('使用说明、导览、镜头、标签、手法、横竖屏及静音焦点通过', theme)
}
