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

export async function measurements(frame) {
  return frame.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const widths = []
    const areas = 'body, .bar, .work, .col, .sec, .tabs, .pv-tabs, .pv-jump, .transport, .pv-arrange, .tl-bar, .cutinfo, .tabpane, .fields, .acts, .modes, .ln, .ln .meta, .line-choices, .ln .cut-pair, .ln .tools'
    for (const el of document.querySelectorAll(areas)) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) widths.push([el.className || el.tagName, el.scrollWidth, el.clientWidth])
    }
    for (const tool of document.querySelectorAll('.ln .tools')) {
      if (!tool.clientWidth) continue
      const buttons = [...tool.querySelectorAll('button')].map(el => el.getBoundingClientRect())
      const count = tool.closest('.is-inter') ? 3 : 5
      if (buttons.length !== count || buttons.some(b => b.width < 28 || b.height < 28 ||
        Math.abs(b.y - buttons[0].y) > .1 || Math.abs(b.width - buttons[0].width) > 1))
        widths.push(['行操作错位', buttons.map(b => [b.y, b.width, b.height])])
    }
    for (const pair of document.querySelectorAll('.ln .cut-pair')) {
      if (!pair.clientWidth) continue
      const layout = pair.querySelector('.cut-lay')
      const time = pair.querySelector('.cut-time')
      if (+pair.dataset.shot !== Number(layout.dataset.k) + 1 || layout.clientWidth < 68 ||
        (time && (time.clientWidth < 48 || time.getBoundingClientRect().right >= layout.getBoundingClientRect().left)))
        widths.push(['镜头错位', pair.dataset.shot, time?.clientWidth, layout.clientWidth])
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

async function checkSurface(w, frame) {
  // 内嵌页若铺实色或与宿主配色方案不同，标题栏下面会遮住整张弹窗背景。
  const host = await w.locator('.pv-editor iframe').evaluate(node => {
    const { cardMaterial, cardTint } = node.closest('main').dataset
    const css = getComputedStyle(node)
    return [cardMaterial, cardTint, css.colorScheme, css.getPropertyValue('--card-filter').trim() !== 'none',
      css.getPropertyValue('--fg').trim(), css.getPropertyValue('--base').trim()]
  })
  const surface = await frame.evaluate(() => {
    const root = document.documentElement
    const css = getComputedStyle(root)
    const card = getComputedStyle(document.querySelector('.sec'))
    return {
      theme: [root.dataset.cardMaterial, root.dataset.cardTint, css.colorScheme, card.backdropFilter !== 'none',
        window.J.timeline.text, css.getPropertyValue('--base').trim()],
      layers: [root, document.body, document.querySelector('#app')].map(node => getComputedStyle(node).backgroundColor),
      shadow: card.boxShadow
    }
  })
  assert.deepEqual(surface.theme, host)
  assert.deepEqual(surface.layers, Array(3).fill('rgba(0, 0, 0, 0)'))
  assert.notEqual(surface.shadow, 'none')
}

export async function checkAppearance({ frame, w, day, shot }) {
  await checkSurface(w, frame)
  await frame.locator('#modePro').click()
  const before = await frame.evaluateHandle(() => window.J.ui.plan)
  try {
    await frame.locator('#songTitle').fill('PV draft')
    await frame.locator('#songTitle').press('Tab')
    await frame.waitForFunction(plan => window.J.ui.plan !== plan && !window.J.ui.need &&
      document.getElementById('viewMsg').hidden, before)
  } finally { await before.dispose() }
  // 通过正式设置通道切换主题。始终使用原文档和同一个工程，避免重开后恰巧恢复同名草稿。
  const original = await frame.evaluateHandle(() => {
    const { project, audio, plan } = window.J.ui
    return { project, audio, plan, content: JSON.stringify(project), preview: document.getElementById('view').toDataURL() }
  })
  try {
    for (const [light, cardMaterial, cardTint, corners] of [
      [!day, 'liquid', 2, 'large'], [!day, 'frosted', 0, 'normal'],
      [day, 'aurora', 1, 'small'], [day, 'classic', 1, day ? 'small' : 'normal']
    ]) {
      const appearanceMode = light ? 'light' : 'dark'
      const patch = { appearanceMode, cardMaterial, cardTint, corners }
      await w.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
      await w.waitForFunction(({ appearanceMode, cardMaterial, cardTint }) => {
        const main = document.querySelector('main')
        return main.classList.contains(appearanceMode) && main.dataset.cardMaterial === cardMaterial &&
          main.dataset.cardTint === String(cardTint)
      }, patch)
      await frame.waitForFunction(({ appearanceMode, cardMaterial, cardTint, corners }) => {
        const root = document.documentElement
        return getComputedStyle(root).colorScheme === appearanceMode && root.dataset.cardMaterial === cardMaterial &&
          root.dataset.cardTint === String(cardTint) && root.hasAttribute('data-card-light') === (appearanceMode === 'light') &&
          ['small', 'large'].every(key => root.classList.contains('corners-' + key) === (key === corners))
      }, patch)
      await checkSurface(w, frame)
      const result = await frame.evaluate(initial => {
        const { project, audio, plan } = window.J.ui
        // 暂停时也须重绘时间轴。避开行首拖柄和播放指针，核对顶行的大部分像素已换为当前面板色。
        const timeline = document.getElementById('timeline')
        const row = timeline.getContext('2d').getImageData(0, 0, timeline.width, 1)
        const sample = document.createElement('canvas').getContext('2d')
        sample.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--panel')
        sample.fillRect(0, 0, 1, 1)
        const pixel = new Uint32Array(sample.getImageData(0, 0, 1, 1).data.buffer)[0]
        return {
          draft: project.title === 'PV draft' && initial.content === JSON.stringify(project),
          session: initial.project === project && initial.audio === audio && initial.plan === plan,
          timeline: new Uint32Array(row.data.buffer).filter(value => value === pixel).length > timeline.width / 2,
          preview: initial.preview === document.getElementById('view').toDataURL()
        }
      }, original)
      assert.deepEqual(result, { draft: true, session: true, timeline: true, preview: true })
      await shot('appearance-' + cardMaterial)
      console.log('文字 PV 外观同步，保留工程、音轨和排版', patch)
    }
  } finally { await original.dispose() }
}

export async function checkWorkspace({ frame, w, app, day, en, shot, reduce }) {
  const el = id => frame.locator('#' + id)
  await checkSurface(w, frame)
  // 用编辑器实际的字体度量模拟密集全曲视图。首尾、间奏、悬停、拖动都要能读到目标行。
  await frame.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.font = '12.5px monospace'
    const lines = Array.from({ length: 48 }, (_, index) => ({ index, start: index, interlude: index === 23 }))
    const position = start => start * 14.5 + 2
    for (const focus of [0, 1, 23, 46, 47]) {
      const view = { hover: focus, drag: -1 }
      if (focus === 23) { view.hover = 22; view.drag = 23 }
      const place = window.J.timeline.labels(ctx, 696, 1.25, lines, view, position)
      let right = 0
      for (const line of lines) {
        const mark = place(line, position(line.start))
        if (line.index === focus && !mark) throw Error('时间轴漏掉当前行 ' + focus)
        if (!mark) continue
        if (mark.left < right) throw Error('时间轴行号重叠 ' + mark.text)
        right = mark.left + ctx.measureText(mark.text).width
        if (right > 696) throw Error('时间轴行号越界 ' + mark.text)
      }
    }
  })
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
    const lines = frame.locator('.sec:has(#lineList)')
    if (await lines.evaluate(node => node.classList.contains('fold'))) await lines.locator('.sec-h h2').click()
    const first = lines.locator('.ln').first()
    await first.locator('.txt').click()
    await first.locator('.tools').waitFor()
    const summary = await el('linesInfo').textContent()
    assert.match(summary, /^\d+ lines? \/ \d+ shots?$/)
    assert.match(await first.locator('.tapfrom').getAttribute('data-tip'), /^Tap to sync/)
    assert.equal(await first.locator('.tapfrom').getAttribute('title'), null)
    const labels = await lines.evaluate(root => {
      const results = []
      for (const node of root.querySelectorAll('.ln button, .ln input, .ln select')) {
        results.push(node.getAttribute('aria-label') || '')
        if (node.matches('select')) results.push(node.selectedOptions[0]?.textContent || '')
      }
      return results
    })
    assert.ok(labels.length && labels.every(label => label && !/\p{Script=Han}/u.test(label)), JSON.stringify(labels))
    await first.locator('.line-choices label').first().click({ position: { x: 10, y: 5 } })
    if (await first.locator('select:open').count()) await w.keyboard.press('Escape')
    assert.ok(await first.locator('.tools').isVisible())
    assert.deepEqual((await measurements(frame)).widths, [])
    await first.locator('.txt').click()
    await first.locator('.tools').waitFor({ state: 'hidden' })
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
  if (day) assert.deepEqual(theme.slice(0, 2), ['4px', true])
  if (reduce) assert.equal(theme[2], '0s')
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
