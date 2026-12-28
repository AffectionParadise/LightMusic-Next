import assert from 'node:assert/strict'

export async function testSongSections({ app, w, click, snap, send, read }) {
  if ((await read()).playing) await send({ type: 'toggle' })
  const set = (patch) => send({ type: 'settings', patch })
  const seek = w.locator('footer .seek-rail input')
  const parts = w.locator('footer .song-sections')
  await parts.waitFor()
  await w.locator('.toast').waitFor({ state: 'hidden' })
  assert.deepEqual((await read()).songSections, [
    { kind: 'vocal', start: 4 },
    { kind: 'chorus', start: 14, end: 26 },
    { kind: 'climax', start: 40, end: 52 }
  ])
  const inspect = async (page, name) => {
    const rail = page.locator('.seek-rail').first()
    const band = rail.locator('[data-kind="chorus"]')
    await band.waitFor()
    await band.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
    const box = await rail.locator('input').boundingBox()
    const inset = await rail.evaluate(
      (el) => parseFloat(getComputedStyle(el).getPropertyValue('--knob')) / 2
    )
    const mark = await band.boundingBox()
    const travel = box.width - 2 * inset
    assert.ok(Math.abs(mark.x - box.x - inset - (14 * travel) / 60) < 1)
    assert.ok(Math.abs(mark.width - (12 * travel) / 60) < 1)
    const height = await rail
      .locator('input')
      .evaluate((el) => parseFloat(getComputedStyle(el, '::before').height))
    for (const part of [band, rail.locator('[data-kind="climax"]')]) {
      const bounds = await part.boundingBox()
      assert.ok(Math.abs(bounds.y + bounds.height / 2 - box.y - box.height / 2) < 1)
      assert.ok(Math.abs(bounds.height - height) < 0.5)
      assert.match(await part.evaluate((el) => getComputedStyle(el).backgroundImage), /linear-gradient/)
    }
    // 同时测量实际轨道。渐变即使被已播放填充遮住，也可能通过几何与样式断言。
    const pixels = await app.evaluate(
      ({ nativeImage }, { png, inset }) => {
        const image = nativeImage.createFromBuffer(Buffer.from(png, 'base64'))
        const { width, height } = image.getSize()
        const row = image.toBitmap()
        return [10, 20, 46, 56].map((time) => {
          const x = Math.round(inset + ((width - 2 * inset) * time) / 60)
          const index = (Math.floor(height / 2) * width + x) * 4
          return [...row.subarray(index, index + 3)]
        })
      },
      { png: (await rail.screenshot({ scale: 'css' })).toString('base64'), inset }
    )
    const contrast = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
    assert.ok(contrast(pixels[0], pixels[1]) > 24, name + ' chorus ' + JSON.stringify(pixels))
    assert.ok(contrast(pixels[2], pixels[3]) > 24, name + ' climax ' + JSON.stringify(pixels))
    const at = (s) => [box.x + inset + (travel * s) / 60, box.y + box.height / 2]
    await page.mouse.move(...at(19))
    const tip = rail.locator('.tip[data-section="chorus"]')
    await tip.waitFor()
    await tip.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
    assert.match(await tip.innerText(), /00:14–00:26/)
    if (name.startsWith('sections-immersive')) {
      assert.ok(await tip.evaluate((el) => {
        const ctx = document.createElement('canvas').getContext('2d')
        const luma = (color) => {
          ctx.fillStyle = color
          ctx.fillRect(0, 0, 1, 1)
          const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const style = getComputedStyle(el)
        return luma(style.color) - luma(style.backgroundColor) > 100
      }), 'white immersive labels need a dark surface even in the light theme')
    }
    assert.ok(
      await tip.evaluate((el) => {
        const b = el.getBoundingClientRect()
        return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth
      })
    )
    const highlighted = async (marker, layer) => {
      await marker.evaluate(el => Promise.allSettled(
        el.getAnimations({ subtree: true }).map(animation => animation.finished)
      ))
      const paint = await marker.evaluate((el, layer) => ({
        active: el.hasAttribute('data-active'),
        filter: getComputedStyle(el).filter,
        color: getComputedStyle(el, layer).backgroundColor
      }), layer)
      assert.ok(paint.active)
      assert.equal(paint.filter, 'none')
      assert.notEqual(paint.color, 'rgba(0, 0, 0, 0)')
    }
    await highlighted(band, '::after')
    await snap(name, page)
    await page.mouse.move(...at(4))
    await rail.locator('.tip[data-section="vocal"]').waitFor()
    await highlighted(rail.locator('[data-kind="vocal"]'), '::before')
    assert.equal(await band.getAttribute('data-active'), null)
    await page.mouse.move(...at(46))
    await rail.locator('.tip[data-section="climax"]').waitFor()
    return at
  }
  const jump = w.locator('footer .section-seek')
  const choose = async (name) => {
    await jump.press('ArrowDown')
    const menu = w.getByRole('menu', { name })
    await menu.waitFor()
    assert.equal(await menu.getByRole('menuitem').count(), 3)
    await w.keyboard.press('Escape')
    await menu.waitFor({ state: 'detached' })
    assert.ok(await jump.evaluate(el => el === document.activeElement))
    await jump.click()
    await menu.getByRole('menuitem', { name: /00:14/ }).click()
    await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 14) < 0.1)
  }
  await choose('跳转到歌曲段落')
  const at = await inspect(w, 'sections')
  await w.mouse.move(...at(15))
  await w.mouse.down()
  await w.mouse.move(...at(22), { steps: 4 })
  await w.mouse.up()
  await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 22) < 0.3)
  await w.mouse.move(8, 24)
  await snap('sections-active', w)
  await w.mouse.click(...at(32))
  await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 32) < 0.3)
  await w.mouse.move(8, 24)
  await snap('sections-track', w.locator('footer .progress'))
  await set({ showSectionSeek: false })
  await jump.waitFor({ state: 'detached' })
  assert.ok(await parts.locator('[data-kind="chorus"]').isVisible())
  await seek.press('Shift+ArrowLeft')
  await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 14) < 0.1)
  await seek.press('Shift+ArrowRight')
  await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 40) < 0.1)
  const before = await read()
  await click('设置')
  const search = w.getByRole('textbox', { name: '搜索设置' })
  await search.fill('显示副歌')
  await search.press('Enter')
  const field = (key) => w.locator('[data-pref="' + key + '"] input[type="checkbox"]')
  assert.equal(await field('showSectionSeek').isChecked(), false)
  await field('showSectionSeek').click()
  await jump.waitFor()
  await field('showChorus').scrollIntoViewIfNeeded()
  for (const key of ['showChorus', 'showSongSections']) {
    const row = w.locator('[data-pref="' + key + '"]')
    const toggle = row.locator('.setting-info')
    await toggle.press('Enter')
    const description = row.locator('.setting-description[aria-hidden="false"] p')
    await description.waitFor()
    assert.match(await description.innerText(), /高潮.*开唱/)
    assert.doesNotMatch(await description.innerText(), /试听|preview/i)
    await toggle.press('Enter')
  }
  assert.doesNotMatch(await seek.getAttribute('aria-description') || '', /试听|preview/i)
  await field('showChorus').click()
  await parts.locator('[data-kind="chorus"]').waitFor({ state: 'detached' })
  assert.ok(await parts.locator('[data-kind="climax"]').isVisible())
  assert.ok(await field('autoDetectChorus').isDisabled())
  await field('showChorus').click()
  await parts.locator('[data-kind="chorus"]').waitFor()
  await field('autoDetectChorus').click()
  await w.locator('[data-pref="chorusAudio"] input:disabled').waitFor()
  await field('autoDetectChorus').click()
  await w.locator('[data-pref="chorusAudio"] input:enabled').waitFor()
  await snap('sections-settings')
  await w.keyboard.press('Escape')
  await search.waitFor({ state: 'hidden' })
  await set({ showSongSections: false })
  await parts.waitFor({ state: 'detached' })
  await jump.waitFor({ state: 'detached' })
  assert.equal((await read()).session, before.session)
  await set({ showSongSections: true, language: 'en', appearanceMode: 'light' })
  await w.locator('main.light').waitFor()
  await choose('Jump to section')
  await inspect(w, 'sections-en')
  assert.match(await seek.getAttribute('aria-description'), /Chorus 00:14/)
  assert.doesNotMatch(await seek.getAttribute('aria-description'), /preview/i)
  await set({ language: 'zh', appearanceMode: 'dark' })
  await click('打开播放页')
  await w.locator('footer[data-mode="sidebar"]:not([data-moving])').waitFor()
  await inspect(w, 'sections-sidebar')
  await set({ immersiveCover: true })
  await w.locator('main[data-immersive] footer.sidecontrols:not([data-moving])').waitFor()
  await inspect(w, 'sections-immersive')
  await set({ appearanceMode: 'light' })
  await w.locator('main.light[data-immersive]').waitFor()
  await inspect(w, 'sections-immersive-light')
  await set({ immersiveCover: false, appearanceMode: 'dark' })
  await w.locator('main:not([data-immersive]) footer.sidecontrols').waitFor()
  await click('返回')
  const open = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await open
  mini.setDefaultTimeout(5000)
  await mini.locator('.mini-strip').waitFor()
  // 迷你视图的 DOM 先于窗口交接挂载。待主窗口让出且条带完全淡入后才截图。
  const host = await app.browserWindow(w)
  const deadline = Date.now() + 5000
  while (await host.evaluate((win) => win.isVisible())) {
    assert.ok(Date.now() < deadline, 'main window did not yield to the mini player')
    await mini.waitForTimeout(16)
  }
  await host.dispose()
  await mini.waitForFunction(() => getComputedStyle(document.documentElement).opacity === '1')
  await inspect(mini, 'sections-mini')
  await send({ type: 'main' })
  await w.locator('[data-track="秋日回声"]').dblclick()
  await parts.waitFor({ state: 'detached' })
  assert.equal((await read()).songSections, undefined)
  console.log(
    'PASS inline gradients, both sides of the thumb, calibrated timeline, hover, drag, keyboard, setting, themes, sidebar, mini, cleanup'
  )
}
