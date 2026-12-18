import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function testImmersiveCover({ app, w, click, send, read, snap, shots }) {
  const page = w.locator('main[data-immersive]')
  const bars = page.locator('footer.sidecontrols')
  const option = w.getByRole('menuitemcheckbox', { name: '沉浸式封面' })
  const configure = (patch) => send({ type: 'settings', patch })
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
  await click('Now playing')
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
  const cover = page.locator('.album .cover')
  await cover.hover({ position: { x: 100, y: 100 } })
  assert.equal(await cover.evaluate((el) => getComputedStyle(el).scale), '1')
  assert.equal(await cover.evaluate((el) => getComputedStyle(el).transform), 'none')
  await configure({ reduce: true })
  await cover.press('Enter')
  await w.locator('.photo-view').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.photo-view').waitFor({ state: 'detached' })
  await page.locator('.art-switch').press('Enter')
  await w.locator('.playpage.stack .words').waitFor()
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
  await pref.uncheck()
  await page.waitFor({ state: 'detached' })
  await w.keyboard.press('Escape')
  await w.locator('.album-meta').waitFor()
  assert.equal((await read()).prefs.immersiveCover, false)
  assert.equal((await read()).session, changed.session)
  console.log('PASS immersive artwork, edge fades, settings, compact lyrics, viewer and transport geometry')
}
