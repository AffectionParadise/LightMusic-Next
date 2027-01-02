import assert from 'node:assert/strict'
import { deskPanel, deskReserve } from '../../src/core/desktop.ts'

export async function testComponents({ app, w, send, read, snap, click }) {
  const $ = (s) => w.locator(s)
  const press = (k) => w.keyboard.press(k)
  const set = (patch) => send({ type: 'settings', patch })
  const wait = (fn, arg) => w.waitForFunction(fn, arg)
  const resize = (width, height) =>
    app.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .setContentSize(...size),
      [width, height]
    )
  const close = async () => {
    await press('Escape')
    await $('.dialog').waitFor({ state: 'hidden' })
  }
  const shot = async (name) => {
    await w.waitForTimeout(320)
    await snap(name)
  }
  await click('暂停')
  await w.waitForTimeout(500)
  await $('aside .nav').nth(1).click()
  await w.waitForTimeout(260)
  const align = (el) =>
    Math.abs(
      el.querySelector('.slide-mark').getBoundingClientRect().top -
        el.querySelector('.selected,.chosen').getBoundingClientRect().top
    ) < 1
  assert.ok(await $('aside').evaluate(align))
  await $('aside .nav').first().click()
  await set({
    deskMode: 'next',
    deskBackground: 'soft',
    deskShade: 65,
    deskSize: 32,
    deskSimulate: true,
    deskTitle: true
  })
  await click('设置')
  await $('.pref-grid nav button').nth(1).click()
  const page = $('.pref-page')
  await page.evaluate(
    (el) =>
      (el.scrollTop +=
        el.querySelector('.desktop-options').getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        2)
  )
  const sample = $('.desk-sample .desk-lines > .desktop-line .desk-text')
  const progress = () => sample.evaluate((el) => parseFloat(el.style.getPropertyValue('--progress')))
  const start = await progress()
  await click('浅色')
  await $('.sample-0').waitFor()
  await click('深色')
  await $('.sample-1').waitFor()
  await click('图片')
  await $('.sample-2 img').waitFor()
  await shot('desktop-preview')
  assert.ok(await $('.pref-grid nav').evaluate(align))
  assert.notEqual(start, await progress())
  assert.ok(await $('.sample-2 img').evaluate((el) => el.naturalWidth > 0))
  assert.ok(await sample.evaluate((el) => el.offsetWidth > el.parentElement.clientWidth))
  await set({ reduce: true })
  await wait(
    () => document.querySelector('.desk-sample .desk-text').style.getPropertyValue('--progress') === '50%'
  )
  await w.waitForTimeout(150)
  assert.equal(await progress(), 50)
  const initialSize = await w.evaluate(() => [innerWidth, innerHeight])
  await resize(790, 490)
  await set({ deskSize: 70, deskMode: 'dual', deskBackground: 'contrast' })
  await $('.desk-sample .desk-sub.two-rows').waitFor()
  await shot('desktop-compact')
  assert.ok(
    await $('.desk-sample').evaluate((el) => el.querySelector('.desk-view').offsetHeight <= el.clientHeight)
  )
  assert.ok(await page.evaluate((el) => el.clientWidth >= el.scrollWidth - 1))
  const font = $('.desktop-options input[aria-label="桌面歌词字号"]')
  await font.press('ArrowLeft')
  await wait(async () => (await window.light.initial()).prefs.deskSize === 69)
  await resize(...initialSize)
  await set({ reduce: false, deskSize: 32, deskMode: 'next', deskBackground: 'soft' })
  await close()
  const opened = app.waitForEvent('window', { timeout: 7000 })
  await send({ type: 'desktop' })
  const desk = await opened
  await desk.waitForSelector('.desktop .desk-view.soft .desktop-line', { timeout: 7000 })
  assert.match(await desk.locator('.desk-sub').textContent(), /云的影子|等到晚风/)
  desk.setDefaultTimeout(3500)
  await desk.waitForTimeout(300)
  await snap('desktop-lyrics', desk)
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#desktop'))
      .setContentSize(320, 136)
  )
  // 原生调整窗口时恢复工具条会触发 pointerout。待完整帧出现后进入阅读区。
  const waitForStrip = height => desk.waitForFunction((strip) => {
    const reading = document.querySelector('.desk-reading')
    return innerWidth === 320 && innerHeight === reading.offsetHeight + strip
  }, height)
  const enterToolbar = async () => {
    await waitForStrip(deskReserve(process.platform))
    // 首次命中不应被延后的原生移出事件覆盖，不用固定帧数掩盖竞争。
    await desk.locator('.desk-reading').hover()
    await desk.locator('.desktop.editing').waitFor()
  }
  await enterToolbar()
  await desk.locator('[data-tip*="放大字号"]').click()
  await wait(async () => (await window.light.initial()).prefs.deskSize === 34)
  // 调整字号也会改变阅读区和原生窗口的高度。每轮只移动一次，从新阅读区进入工具栏，
  // 确认当前字号已经显示，移入和点击共用原点击时限。
  const afterFontResize = async (size, action) => {
    const until = performance.now() + 3500
    const remaining = () => ({ timeout: Math.max(1, until - performance.now()) })
    await desk.waitForFunction(({ size, strip }) => {
      const reading = document.querySelector('.desk-reading')
      const reset = document.querySelector('[data-tip*="恢复默认字号"]')
      return reset?.textContent.trim() === String(size) && innerHeight === reading.offsetHeight + strip
    }, { size, strip: deskReserve(process.platform) }, remaining())
    await desk.locator('.desk-reading').hover(remaining())
    await desk.locator('.desktop.editing').waitFor(remaining())
    await desk.locator(action).click(remaining())
  }
  await afterFontResize(34, '[data-tip*="恢复默认字号"]')
  await afterFontResize(32, '[data-tip*="显示选项"]')
  await waitForStrip(deskPanel)
  // 扩窗后原按钮的屏幕坐标可能已经落在工具区外。沿新工具栏移入菜单，整个动作共用原时限。
  const until = performance.now() + 3500
  const remaining = () => ({ timeout: Math.max(1, until - performance.now()) })
  await desk.locator('.desk-bar').hover(remaining())
  await desk.locator('.desk-choices').hover(remaining())
  await desk.locator('.editing .desk-choices:hover').waitFor(remaining())
  await snap('desktop-options', desk)
  await desk.getByText('靠左', { exact: true }).click()
  await desk.getByText('高对比', { exact: true }).click()
  await desk.waitForSelector('.desk-view.contrast')
  assert.equal((await read()).prefs.deskAlign, 'left')
  assert.ok(
    await desk.locator('.desk-tools').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
    })
  )
  await desk.keyboard.press('Escape')
  await desk.locator('.desk-choices').waitFor({ state: 'hidden' })
  await enterToolbar()
  await desk.locator('[data-tip="关闭"]').click()
  await wait(async () => !(await window.light.initial()).desktop)
  console.log('PASS sliding selection, desktop preview, reduced motion and lyrics window')

  await click('音效')
  const graph = $('.eq-graph polyline')
  const band = $('.eq input').first()
  const path = await graph.getAttribute('points')
  assert.equal(path.split(' ').length, 161)
  await band.hover()
  await $('.eq-graph circle.hot').waitFor()
  await band.press('PageUp')
  await wait(() => document.querySelector('.eq input').value === '10')
  assert.notEqual(await graph.getAttribute('points'), path)
  await band.dblclick()
  await wait(() => document.querySelector('.eq input').value === '0')
  const box = await band.boundingBox()
  await w.mouse.move(box.x + box.width / 2, box.y + 10)
  await w.mouse.down()
  await wait(async () => (await window.light.initial()).prefs.eq[0] > 0)
  await press('Escape')
  await w.mouse.up()
  await wait(async () => (await window.light.initial()).prefs.eq[0] === 0)
  assert.ok(await $('.eq-graph').isVisible())
  await set({ eq: [5, 3, 0, -3, -2, 1, 3, 5, 4, 2] })
  await $('.eq input').nth(7).hover()
  await shot('equalizer')
  await click('参数均衡器')
  const first = $('.param-grid input').first()
  await first.fill('125')
  await first.press('Enter')
  await wait(async () => (await window.light.initial()).prefs.centers[0] === 125)
  await first.fill('70')
  await first.press('Escape')
  assert.equal(await first.inputValue(), '125')
  const up = $('.param-grid .lm-spinner button').first()
  await up.hover()
  assert.ok(await up.evaluate(button => {
    const style = getComputedStyle(button)
    return style.backgroundClip === 'content-box' && parseFloat(style.paddingTop) > 0 && parseFloat(style.paddingRight) > 0
  }), 'Stepper highlight must stay inside the field border')
  await w.mouse.down()
  await w.waitForTimeout(610)
  await w.mouse.up()
  assert.ok((await read()).prefs.centers[0] > 126)
  await shot('parametric')
  for (const key of ['centers', 'widths', 'peaks', 'threshold', 'ratio', 'echoDelay', 'effectsOn']) {
    if (key === 'threshold') await $('.studio-tabs [data-page=dynamics]').click()
    if (key === 'echoDelay') await $('.studio-tabs [data-page=space]').click()
    const help = $('.dialog [data-pref="' + key + '"] .setting-info')
    const before = (await read()).prefs[key]
    await help.click()
    assert.equal(await help.getAttribute('aria-expanded'), 'true')
    assert.deepEqual((await read()).prefs[key], before)
    if (key === 'threshold') await shot('effect-description')
    await help.click()
  }
  await close()
  console.log('PASS EQ graph, pointer capture and rollback, keyboard controls, stepper and hold')

  await click('歌词选项')
  const lyricsStyle = $('.popup-menu').getByRole('menuitem', { name: '歌词样式' })
  assert.ok(await lyricsStyle.getAttribute('aria-description'))
  await lyricsStyle.hover()
  await w.waitForTimeout(650)
  assert.ok(await $('.control-hint').evaluate((el) => el.hidden), 'menu commands must not show tooltips')
  await lyricsStyle.click()
  const field = $('.clear-field input').first()
  await field.fill('abc')
  await field.press('Escape')
  assert.equal(await field.inputValue(), '')
  assert.ok(await field.evaluate((el) => el === document.activeElement))
  await close()
  for (let i = 1; i <= 22; i++) await send({ type: 'create', id: '', name: '新建歌单 ' + i })
  const aside = $('aside')
  await aside.hover()
  await w.mouse.wheel(0, 120)
  await wait(() => document.querySelector('aside').scrollTop >= 199)
  await w.mouse.wheel(0, -120)
  await wait(() => document.querySelector('aside').scrollTop === 0)
  await $('[data-track="晚风来信"]').click({ button: 'right' })
  const menu = $('.track-menu')
  const trigger = menu.getByRole('menuitem', { name: '添加到歌单' })
  const sub = $('.popup-menu.child-menu')
  await trigger.focus()
  await press('ArrowRight')
  await sub.waitFor()
  assert.ok(
    await sub.evaluate(
      (el) => el.clientHeight <= innerHeight * 0.7 + 1 && el.scrollHeight > el.clientHeight
    )
  )
  const entry = sub.getByRole('menuitem', { name: '新建歌单 3', exact: true })
  await entry.hover()
  const offsets = await entry.evaluate((item) => {
    const menu = item.closest('.popup-menu')
    const mark = menu.querySelector('.menu-highlight')
    for (const anim of mark.getAnimations()) anim.finish()
    const r = item.getBoundingClientRect()
    const point = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    return [120, -120].map((deltaY) => {
      menu.dispatchEvent(new WheelEvent('wheel', { ...point, deltaY, bubbles: true, cancelable: true }))
      const hit = document.elementFromPoint(point.clientX, point.clientY).closest('button')
      return { scroll: menu.scrollTop, drift: mark.getBoundingClientRect().top - hit.getBoundingClientRect().top }
    })
  })
  assert.deepEqual(offsets, [{ scroll: 64, drift: 0 }, { scroll: 0, drift: 0 }])
  await w.mouse.wheel(0, 120)
  await wait(() => document.querySelector('.popup-menu.child-menu').scrollTop === 64)
  await press('End')
  assert.ok(await sub.evaluate((el) => el.lastElementChild === document.activeElement && el.scrollTop > 64))
  await press('ArrowLeft')
  await sub.waitFor({ state: 'hidden' })
  assert.ok(await trigger.evaluate((el) => document.activeElement === el))
  await trigger.hover()
  await sub.waitFor()
  await sub.getByRole('menuitem', { name: '新建歌单 1', exact: true }).hover()
  await w.waitForTimeout(320)
  assert.ok(await sub.isVisible())
  await press('Escape')
  await sub.waitFor({ state: 'hidden' })
  await trigger.waitFor()
  await press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await $('.menu-exit').waitFor({ state: 'detached' })
  console.log('PASS search clearing, wheel motion, long playlist menu, keyboard submenu navigation')
}
