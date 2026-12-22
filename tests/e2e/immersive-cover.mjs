import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkPlayerTitlebar } from '../helpers/player-titlebar.mjs'

export async function testImmersiveCover({ app, w, click, send, read, snap, shots }) {
  const page = w.locator('main[data-immersive]')
  const bars = page.locator('footer.sidecontrols')
  const option = w.getByRole('menuitemcheckbox', { name: '沉浸式封面' })
  const configure = (patch) => send({ type: 'settings', patch })
  async function checkArrowMask(reduced = false) {
    const arrow = w.locator('header .collapse')
    const sample = () => arrow.evaluate(async (el) => {
      await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))
      const mask = getComputedStyle(el, '::before')
      const icon = getComputedStyle(el.querySelector('[data-icon="hideDetails"]'))
      return {
        bounds: el.getBoundingClientRect().toJSON(),
        immersive: !!el.closest('[data-immersive]'),
        background: getComputedStyle(el).backgroundColor,
        fill: mask.backgroundColor,
        edge: mask.borderColor,
        feedback: matchMedia('(prefers-reduced-transparency: reduce)').matches
          ? mask.borderColor
          : mask.backgroundColor,
        ring: mask.outlineWidth,
        scale: mask.scale,
        offset: icon.translate
      }
    })
    await w.mouse.move(1, 1)
    await arrow.evaluate((el) => el.blur())
    const idle = await sample()
    await checkPlayerTitlebar(app, w)
    const clear = 'rgba(0, 0, 0, 0)'
    assert.equal(idle.fill !== clear, idle.immersive)
    assert.equal(idle.edge !== clear, idle.immersive)
    await arrow.hover()
    const hover = await sample()
    assert.notEqual(hover.fill, clear)
    assert.notEqual(hover.edge, clear)
    assert.deepEqual(hover.bounds, idle.bounds)
    assert.notEqual(hover.feedback, idle.feedback)
    await w.mouse.down()
    try {
      const down = await sample()
      assert.notEqual(down.feedback, hover.feedback)
      assert.equal(down.background, 'rgba(0, 0, 0, 0)')
      assert.deepEqual(down.bounds, idle.bounds)
      assert.equal(down.scale === idle.scale, reduced)
      assert.equal(down.offset === idle.offset, reduced)
    } finally {
      await w.mouse.move(1, 1)
      await w.mouse.up()
    }
    await arrow.focus()
    await w.keyboard.press('Tab')
    await w.keyboard.press('Shift+Tab')
    assert.ok(await arrow.evaluate((el) => el.matches(':focus-visible')))
    const focus = await sample()
    assert.equal(focus.ring, '2px')
    assert.notEqual(focus.fill, clear)
    await arrow.evaluate((el) => el.blur())
    assert.deepEqual(await sample(), idle)
  }
  async function checkInterruptedReturn() {
    const arrow = w.locator('header .collapse')
    const origin = await arrow.boundingBox()
    // Hold the real transition partway through a return to the center so even
    // a slow runner can put its pointer on the moving button before reversing.
    await arrow.evaluate((el) => {
      el.addEventListener('transitionrun', function hold(event) {
        if (event.propertyName !== 'left') return
        el.removeEventListener('transitionrun', hold)
        for (const t of el.getAnimations({ subtree: true })) {
          t.pause()
          t.currentTime = t.effect.getTiming().duration / 3
        }
      })
    })
    await configure({ immersiveCover: false })
    await w.locator('header .collapse[data-moving]').waitFor()
    const fill = () => arrow.evaluate((el) => getComputedStyle(el, '::before').backgroundColor)
    const moving = await fill()
    await arrow.hover()
    assert.ok(await arrow.evaluate((el) => el.matches(':hover')))
    assert.equal(await fill(), moving)
    assert.ok(await arrow.evaluate((el) => el.getAnimations().every((t) => t.playState === 'paused')))
    await configure({ immersiveCover: true })
    await page.locator('header .collapse:not([data-moving])').waitFor()
    assert.deepEqual(await arrow.boundingBox(), origin)
    await w.mouse.move(1, 1)
  }
  // Read all properties at the same elapsed time. Sampling a fraction of each
  // duration independently would miss a mask that finishes ahead of the arrow.
  async function checkArrow(enabled, animated = true) {
    const frames = await w.evaluate(async (enabled) => {
      const root = document.querySelector('main')
      const button = root.querySelector('header .collapse')
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      const sample = () => {
        const rect = button.getBoundingClientRect()
        const disc = getComputedStyle(button, '::before')
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = disc.backgroundColor
        ctx.fillRect(0, 0, 1, 1)
        return {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          alpha: ctx.getImageData(0, 0, 1, 1).data[3],
          background: getComputedStyle(button).backgroundColor,
          disc: [disc.width, disc.height, disc.borderRadius, disc.backgroundColor]
        }
      }
      const start = sample()
      await window.light.send({ type: 'settings', patch: { immersiveCover: enabled } })
      const deadline = performance.now() + 3000
      while (root.hasAttribute('data-immersive') !== enabled) {
        if (performance.now() > deadline) throw Error('Cover mode did not change')
        await new Promise(requestAnimationFrame)
      }
      const transitions = button.getAnimations({ subtree: true })
      const duration = transitions.find((t) => t.transitionProperty === 'left')?.effect.getTiming().duration
      const samples = [0.25, 0.5, 0.75].map((fraction) => {
        for (const t of transitions) t.currentTime = (duration || 0) * fraction
        return sample()
      })
      for (const t of transitions) t.finish()
      return { start, samples, end: sample() }
    }, enabled)
    const { start, samples, end } = frames
    assert.ok(Math.abs(start.x - end.x) > 100, JSON.stringify(frames))
    assert.equal(enabled ? start.alpha : end.alpha, 0)
    assert.ok((enabled ? end.alpha : start.alpha) > 0)
    let last = 0
    for (const middle of samples) {
      assert.equal(middle.background, 'rgba(0, 0, 0, 0)')
      assert.deepEqual(middle.disc.slice(0, 3), ['35px', '35px', '50%'])
      if (!animated) {
        assert.deepEqual(middle, end)
        continue
      }
      const progress = (axis) => (middle[axis] - start[axis]) / (end[axis] - start[axis])
      assert.ok(progress('x') > last && progress('x') < 1, JSON.stringify(frames))
      assert.ok(Math.abs(progress('x') - progress('y')) < 0.01, JSON.stringify(frames))
      assert.ok(Math.abs(progress('x') - progress('alpha')) < 0.01, JSON.stringify(frames))
      last = progress('x')
      assert.notEqual(middle.disc[3], start.disc[3])
      assert.notEqual(middle.disc[3], end.disc[3])
    }
  }
  const layout = async (width, height, shot, zoom = 1) => {
    await app.evaluate(
      ({ BrowserWindow }, [x, y, scale]) => {
        const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
        win.setContentSize(x, y)
        win.webContents.setZoomFactor(scale)
      },
      [width, height, zoom]
    )
    await w.waitForFunction(
      ([x, y]) => Math.abs(innerWidth - x) < 1 && Math.abs(innerHeight - y) < 1,
      [width / zoom, height / zoom]
    )
    await w.mouse.move(width / zoom - 2, height / zoom - 2)
    await bars.waitFor()
    await w.waitForFunction(() => !document.querySelector('footer[data-moving], .menu-exit'))
    await w.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    )
    if (shot && zoom === 1) await snap(shot)
    if (shot && zoom !== 1) {
      // Capture the whole native surface. Playwright clips a zoomed page to CSS pixels.
      const image = await app.evaluate(async ({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
        const bitmap = await win.webContents.capturePage()
        return { size: bitmap.getSize(), png: bitmap.toPNG().toString('base64') }
      })
      assert.deepEqual(image.size, { width, height })
      writeFileSync(join(shots, shot + '.png'), Buffer.from(image.png, 'base64'))
    }
    const result = await page.evaluate((root) => {
      const rect = (s) => root.querySelector(s).getBoundingClientRect()
      const album = rect('.album'),
        cover = rect('.album .cover'),
        slot = rect('.bar-slot')
      const bar = rect('footer'),
        meta = rect('.album-meta'),
        rail = rect('footer .seek-rail')
      const issues = []
      if (Math.abs(album.left) > 1 || Math.abs(album.top) > 1 || Math.abs(album.bottom - innerHeight) > 1)
        issues.push('inset art')
      if (root.querySelector('.album .cover[data-placeholder]')) {
        if (!cover.width || cover.width >= album.width / 2 || cover.bottom > meta.top)
          issues.push('placeholder size')
      } else {
        if (Math.abs(cover.width - album.width) > 1 || Math.abs(cover.left) > 1 || Math.abs(cover.top) > 1)
          issues.push('cover edges')
        if (album.width < innerWidth - 1) {
          const square = Math.min(album.width, album.height)
          if (cover.height < square - 1 || cover.height > album.height + 1 || cover.bottom < meta.bottom)
            issues.push('cover height')
          if (square >= slot.top + 16 && Math.abs(cover.height - square) > 1)
            issues.push('cover aspect ratio')
          const style = getComputedStyle(root.querySelector('.album .cover'))
          if (!style.maskComposite.includes('intersect') || style.maskImage === 'none')
            issues.push('cover edge fades')
        } else if (cover.bottom < meta.bottom) issues.push('narrow cover size')
      }
      if (Math.abs(slot.left - bar.left) > 1 || Math.abs(slot.top - bar.top) > 1) issues.push('bar moved')
      if (rail.top < meta.bottom || rail.bottom > rect('footer .time').top + 1) issues.push('rail')
      const center = rect('footer .center'),
        tools = rect('footer .right')
      if (rect('footer .time').bottom > center.top + 1 || center.bottom > tools.top + 1)
        issues.push('incorrect row order')
      const visible = [...root.querySelectorAll('footer button, footer input')]
        .map((b) => b.getBoundingClientRect())
        .filter((r) => r.width && r.height)
      for (const [i, a] of visible.entries()) {
        if (
          visible
            .slice(i + 1)
            .some(
              (b) =>
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
            )
        )
          issues.push('overlapping controls')
      }
      for (const button of root.querySelectorAll('.album-meta button,footer button,footer input')) {
        const r = button.getBoundingClientRect()
        if (r.width && (r.left < -1 || r.right > album.right + 1 || r.bottom > innerHeight + 1))
          issues.push(button.outerHTML.slice(0, 90))
      }
      return { issues, edge: Math.round(album.right), twoColumns: album.width < innerWidth - 1 }
    })
    assert.deepEqual(result.issues, [], width + '×' + height + ': ' + JSON.stringify(result.issues))
    assert.equal(result.twoColumns, width / zoom >= 868)
    if (shot === 'immersive-reference') {
      // In this gradient fixture a hard vertical seam is visible as a one-pixel jump.
      const jump = await app.evaluate(async ({ BrowserWindow }, edge) => {
        const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
        const height = win.getContentSize()[1]
        const strip = await win.webContents.capturePage({ x: edge - 1, y: 0, width: 2, height })
        if (strip.isEmpty()) throw Error('Cannot capture the album edge')
        const pixels = strip.toBitmap()
        let peak = 0
        for (let i = 0; i < pixels.length; i += 8) {
          for (let c = 0; c < 3; c++) peak = Math.max(peak, Math.abs(pixels[i + c] - pixels[i + c + 4]))
        }
        return peak
      }, result.edge)
      assert.ok(jump < 16, 'Visible seam at the album edge: ' + jump)
    }
  }
  assert.equal((await read()).prefs.immersiveCover, false)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await click('打开播放页')
  await checkArrowMask()
  await w.locator('.album-meta .track-more').click()
  assert.equal(await option.getAttribute('aria-checked'), 'false')
  await option.click()
  await w.keyboard.press('Escape')
  await page.locator('.album .cover').waitFor()
  await w.waitForFunction(() => document.querySelector('main').style.getPropertyValue('--art-color'))
  await w.locator('.menu-exit').waitFor({ state: 'detached' })
  await w.locator('.toast').waitFor({ state: 'detached' })
  await w.locator('footer .time').click()
  await layout(1280, 800, 'immersive-wide')
  await checkArrowMask()
  await checkInterruptedReturn()
  await checkArrow(false)
  await checkArrow(true)
  await configure({ reduceFeedback: true })
  await w.locator('main.still-feedback').waitFor()
  await checkArrowMask(true)
  await checkArrow(false, false)
  await checkArrow(true, false)
  await configure({ reduceFeedback: false })
  const state = await read()
  assert.ok(state.prefs.immersiveCover)
  await layout(1548, 900, 'immersive-reference')
  await layout(1000, 900, 'immersive-tall')
  await layout(1440, 620, 'immersive-short')
  await click('暂停')
  await bars.locator('.seek-rail input').press('ArrowRight')
  await w.waitForFunction(async () => (await window.light.initial()).time >= 5)
  await configure({ spectrum: false, coverTilt: true })
  await bars.locator('.seek-rail input').blur()
  await layout(690, 690, 'immersive-square')
  await checkArrow(false)
  await configure({ titlebarSide: 'left', nativeMacTrafficLights: false })
  await w.locator('header[data-controls=left]').waitFor()
  await checkArrow(true)
  const controls = await page.locator('header .window-controls').boundingBox()
  const arrow = await page.locator('header .collapse').boundingBox()
  const lyrics = await page.locator('header .art-switch').boundingBox()
  await checkPlayerTitlebar(app, w)
  assert.ok(controls.x + controls.width <= arrow.x && arrow.x + arrow.width <= lyrics.x)
  await configure({
    titlebarSide: state.prefs.titlebarSide,
    nativeMacTrafficLights: state.prefs.nativeMacTrafficLights
  })
  const cover = page.locator('.album .cover')
  await cover.hover({ position: { x: 100, y: 100 } })
  assert.equal(await cover.evaluate((el) => getComputedStyle(el).scale), '1')
  assert.equal(await cover.evaluate((el) => getComputedStyle(el).transform), 'none')
  await configure({ reduce: true })
  await cover.press('Enter')
  await w.locator('.photo-view').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.photo-view').waitFor({ state: 'detached' })
  await checkPhotoViewer(w, cover)
  await page.locator('.art-switch').press('Enter')
  await w.locator('.playpage.stack .words').waitFor()
  await checkArrowMask(true)
  await w.locator('.art-switch').click()
  await layout(690, 490, 'immersive-small')
  assert.equal((await read()).session, state.session)
  await configure({ language: 'en', theme: 'day', spectrum: true })
  await layout(690, 490, 'immersive-zoom', 1.25)
  await layout(690, 490, 'immersive-zoom-large', 1.5)
  await layout(880, 490, 'immersive-compact')
  await layout(1200, 740)
  const autumn = Object.values(state.tracks).find((t) => t.title === '秋日回声')
  await send({ type: 'play', ids: [autumn.id] })
  await page.locator('.album .song strong').filter({ hasText: '秋日回声' }).waitFor()
  await configure({ spectrum: false, language: 'zh' })
  await w.waitForFunction(() => {
    const img = document.querySelector('.album .cover')
    return (
      img.complete && img.naturalWidth && document.querySelector('.album strong').textContent === '秋日回声'
    )
  })
  const session = (await read()).session
  await send({ type: 'seek', time: 18, session })
  await w.waitForFunction(async () => (await window.light.initial()).time >= 18)
  await configure({ theme: 'default' })
  await page.locator('.words .line.now').waitFor()
  await layout(1548, 900, 'immersive-warm-wide')
  await configure({ theme: 'day' })
  await layout(700, 720, 'immersive-autumn')
  await cover.evaluate((img) => {
    img.src = 'data:image/png;base64,YmFk'
  })
  await page.locator('.album .cover[data-placeholder]').waitFor()
  const bare = Object.values(state.tracks).find((t) => t.title.startsWith('没有封面'))
  await send({ type: 'play', ids: [bare.id] })
  await page.locator('.album .song strong').filter({ hasText: '没有封面' }).waitFor()
  await page.locator('.album .cover[data-placeholder]').waitFor()
  await layout(690, 490, 'immersive-fallback')
  await layout(1200, 740)
  const changed = await read()
  assert.notEqual(changed.session, state.session)
  await click('设置')
  const pref = w.locator('[data-pref="immersiveCover"] input')
  assert.ok(await pref.isChecked())
  // This controlled checkbox reflects the settings IPC response, which can
  // arrive after Playwright's synchronous post-click check.
  await pref.click()
  await page.waitFor({ state: 'detached' })
  assert.equal(await pref.isChecked(), false)
  await w.keyboard.press('Escape')
  await w.locator('.album-meta').waitFor()
  assert.equal((await read()).prefs.immersiveCover, false)
  assert.equal((await read()).session, changed.session)
  console.log('PASS immersive artwork, arrow motion and reduced feedback, edge fades, settings, compact lyrics, viewer and transport geometry')
}

async function checkPhotoViewer(w, cover) {
  const viewer = w.locator('.photo-view')
  const image = viewer.locator('img')
  const stage = viewer.locator('.photo-stage')
  const open = async () => {
    await cover.press('Enter')
    await image.waitFor()
  }
  const closed = async () => {
    await viewer.waitFor({ state: 'detached' })
    assert.ok(await cover.evaluate((el) => document.activeElement === el))
  }
  await open()
  assert.equal(await viewer.getByLabel('下一张').count(), 0)
  await w.keyboard.press('-')
  await w.keyboard.press('-')
  await viewer.getByText('50%').waitFor()
  const box = await stage.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const blank = box.x + box.width / 8
  assert.ok(blank < (await image.boundingBox()).x)
  await w.mouse.click(x, y)
  await w.mouse.click(blank, y, { button: 'right' })
  // Press and release can share the stage as their nearest common ancestor.
  for (const [from, to] of [[x, blank], [blank, x], [blank, blank + 30]]) {
    await w.mouse.move(from, y)
    await w.mouse.down()
    await w.mouse.move(to, y, { steps: 4 })
    await w.mouse.up()
    assert.ok(await viewer.isVisible())
  }
  await w.mouse.click(blank, y)
  await closed()

  await open()
  await image.dblclick()
  await viewer.getByText('200%').waitFor()
  await viewer.locator('img[data-pan]').waitFor()
  const scroll = () => stage.evaluate((el) => el.scrollTop + el.scrollLeft)
  const centered = await scroll()
  assert.ok(centered > 0)
  await w.mouse.move(x, y)
  await w.mouse.down()
  await w.mouse.move(6, 6, { steps: 6 })
  await w.mouse.up()
  assert.ok((await scroll()) > centered)
  await w.keyboard.press('0')
  await viewer.getByText('100%').waitFor()
  const tools = await viewer.getByRole('group', { name: '图片工具' }).boundingBox()
  await w.mouse.click(tools.x + 3, tools.y + tools.height / 2)
  assert.ok(await viewer.isVisible())
  await w.mouse.click(tools.x / 2, tools.y + tools.height / 2)
  await closed()
  console.log('PASS viewer blank clicks, outside drags, protected controls, pan, fit and focus return')
}
