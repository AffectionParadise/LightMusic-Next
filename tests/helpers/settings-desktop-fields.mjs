import assert from 'node:assert/strict'

async function openLyrics(t) {
  const toggle = t.row('desktop').locator('input')
  // 窗口创建事件先于导航完成。勾选后再按 URL 查找，可能既错过事件也读到空白文档。
  const enabled = await toggle.isChecked()
  const existing = enabled && t.app.windows().find(win => win !== t.w && !win.isClosed() &&
    (win.url().endsWith('#desktop') || win.url() === 'about:blank'))
  const [desk] = await Promise.all([
    existing || t.app.waitForEvent('window'),
    enabled ? undefined : toggle.click()
  ])
  await desk.waitForURL(/#desktop$/)
  await desk.locator('.desk-view').waitFor()
  return desk
}

async function verifyStyles(t, desk, mode, shade, colors) {
  for (const win of [t.w, desk]) {
    await win.waitForFunction(({ mode, shade, colors }) => {
      const view = document.querySelector('.desk-view.' + mode)
      if (!view) return false
      const get = key => view.style.getPropertyValue('--desk-' + key).trim()
      const backdrop = getComputedStyle(view, '::before')
      if (mode === 'soft' && Math.abs(Number(backdrop.opacity) - shade / 100) > 0.001) return false
      return get('backing') === shade + '%' && ['ink', 'accent'].every((key, i) =>
        colors ? get(key).includes(colors[i]) && (mode === 'contrast') === get(key).includes('oklch') : !get(key))
    }, { mode, shade, colors }, { timeout: 5000 })
  }
}

export async function desktopFields(t) {
  const box = key => t.row(key).locator('input[type=checkbox]')
  const mode = text => t.button(text, t.row('deskBackground')).click()
  const shade = () => t.row('deskShade').locator('input[type=range]')
  const field = key => t.row(key).locator('button[data-color]')
  const absent = key => t.w.locator('.pref-page [data-pref="' + key + '"]').waitFor({ state: 'detached' })
  const colors = { desktopText: '#fac038', desktopAccent: '#952fc5' }
  await t.open('lyrics')
  const desk = await openLyrics(t)
  await absent('deskShade')
  await mode('柔和')
  await t.hint('deskShade', /65%/)
  assert.equal(await shade().inputValue(), '65')
  await verifyStyles(t, desk, 'soft', 65)
  await shade().press('Home')
  assert.equal(await shade().inputValue(), '1')
  await verifyStyles(t, desk, 'soft', 1)
  await t.row('deskShade').locator('.exact-readout').click()
  const editor = t.row('deskShade').locator('.exact-editor input')
  await editor.fill('7')
  await editor.press('Enter')
  await t.mark('deskShade', 7)
  await verifyStyles(t, desk, 'soft', 7)
  await box('desktopIndependent').check()
  for (const [key, value] of Object.entries(colors)) {
    await t.hint(key, /文字颜色|高亮色/)
    await field(key).click()
    const hex = t.w.getByLabel('HEX', { exact: true })
    await hex.fill(value)
    await hex.press('Enter')
    await t.mark(key, value)
    const p = await t.prefs()
    await verifyStyles(t, desk, 'soft', 7, [p.desktopText, p.desktopAccent])
  }
  await mode('高对比')
  await verifyStyles(t, desk, 'contrast', 7, Object.values(colors))
  await mode('透明')
  await absent('deskShade')
  await verifyStyles(t, desk, 'clear', 7, Object.values(colors))
  await box('desktopIndependent').uncheck()
  await absent('desktopText')
  await absent('desktopAccent')
  await verifyStyles(t, desk, 'clear', 7)
  await box('desktopIndependent').check()
  await mode('柔和')
  await verifyStyles(t, desk, 'soft', 7, Object.values(colors))
  await box('desktop').uncheck()
  await t.close()
  await t.restart()
  await t.open('lyrics')
  await t.shown('deskShade', Number(await shade().inputValue()))
  for (const key of Object.keys(colors)) await t.shown(key, (await field(key).innerText()).trim().toLowerCase())
  await verifyStyles(t, await openLyrics(t), 'soft', 7, Object.values(colors))
  await box('desktop').uncheck()
  await t.close()
}
