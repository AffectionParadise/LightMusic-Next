import { _electron as electron } from 'playwright'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { checkColorPicker } from '../helpers/color-picker.mjs'

const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-theme-')) }
delete env.ELECTRON_RUN_AS_NODE
const directory = resolve('.scratch/runs/theme')
mkdirSync(directory, { recursive: true })
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'],
  env
})
const w = await app.firstWindow()
const shot = (name) => w.screenshot({ path: join(directory, name + '.png') })
try {
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', (err) => errors.push(err.message))
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const send = (command) => w.evaluate((c) => window.light.send(c), command)
  const set = (patch) => send({ type: 'settings', patch })
  const button = (name) => w.getByRole('button', { name, exact: true }).first()
  const trigger = (field) => w.locator('[data-color="' + field + '"]')
  const picker = w.locator('dialog.color-picker[open]')
  const hex = picker.getByLabel('HEX', { exact: true })
  const applyColor = async (field, value) => {
    await trigger(field).click()
    await hex.fill(value)
    await hex.press('Enter')
    await picker.waitFor({ state: 'detached' })
    await w.waitForFunction(
      ({ field, value }) =>
        document.querySelector('[data-color="' + field + '"]')?.textContent.includes(value.toUpperCase()),
      { field, value }
    )
  }
  const escape = () => w.keyboard.press('Escape')
  const checkBackground = async (image) => {
    const canvas = w.locator('main > canvas.ambient[data-scene="home"][data-art]')
    await w.waitForFunction(
      (image) => document.querySelector('main > canvas.ambient')?.dataset.art?.includes(image),
      image
    )
    const { texture, rendered, colors } = await canvas.evaluate((el) => {
      const pixels = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
      return {
        texture: el.dataset.texture,
        rendered: JSON.parse(el.dataset.art)[1],
        colors: new Set(new Uint32Array(pixels.buffer)).size
      }
    })
    assert.equal(rendered, texture)
    assert(colors > 1, image + ' rendered as a flat background')
  }
  await set({ followOS: false, appearanceMode: 'theme', reduce: false })
  await checkBackground('light://theme/default.png')
  await button('主题与配色').click()
  await w.locator('.theme-kind-filter').waitFor()
  assert.equal(await w.locator('.theme-kind-filter button').count(), 6)
  assert.equal(await w.locator('.themes').getAttribute('data-theme-count'), '19')
  const checkGallery = async () => {
    await w.locator('.themes').waitFor()
    const labels = w.locator('.theme-overview-meta, .theme-card-meta')
    assert.equal(await labels.count(), (await w.locator('.themes button').count()) + 1)
    for (const label of await labels.allTextContents()) assert.doesNotMatch(label, /AAA?/)
  }
  await checkGallery()
  const selected = w.locator('.themes button[aria-pressed=true]')
  assert.equal(await selected.evaluate((el) => getComputedStyle(el, '::after').content), 'none')
  const search = w.getByRole('searchbox', { name: '搜索主题' })
  const results = w.locator('.theme-search [role=status]')
  const cardWidth = () => w.locator('.themes button').first().evaluate((el) => el.offsetWidth)
  const width = await cardWidth()
  assert((await search.evaluate((el) => el.clientWidth)) >= 160)
  await button('季节').click()
  assert.equal(await w.locator('.themes button').count(), 4)
  await search.fill('冬')
  assert.equal(await w.locator('.themes button').count(), 1)
  assert.equal(await results.innerText(), '1 个主题')
  assert.equal(await cardWidth(), width)
  assert.match(await w.locator('.theme-overview-meta').innerText(), /适合动态背景/)
  assert.equal(await w.locator('.theme-card-meta').innerText(), '季节')
  await search.fill('zz-no-match')
  await w.getByText('未找到匹配的主题', { exact: true }).waitFor()
  await search.press('Escape')
  assert.equal(await search.inputValue(), '')
  assert.equal(await results.innerText(), '4 个主题')
  await search.fill('WINTER')
  assert.equal(await results.innerText(), '1 个主题')
  await button('清除主题搜索').click()
  assert(await search.evaluate((el) => document.activeElement === el))
  await button('全部类型').click()
  await w.locator('.theme-scope-row').getByRole('button', { name: '收藏', exact: true }).click()
  await w.locator('.theme-empty').waitFor()
  assert(await w.getByRole('button', { name: '查看全部主题', exact: true }).isVisible())
  await w.getByRole('button', { name: '查看全部主题', exact: true }).click()
  await w.locator('.themes button').nth(1).click()
  await w.waitForSelector('.themes button:nth-child(2)[aria-pressed=true]')
  assert.equal((await read()).prefs.theme, 'day')
  assert.equal(await button('应用主题').count(), 0)
  await w.waitForTimeout(600)
  await checkBackground('light://theme/day.jpg')
  await shot('themes')
  await escape()
  await w.locator('.theme .dialog').waitFor({ state: 'detached' })
  assert.equal((await read()).prefs.theme, 'day')
  await button('主题与配色').click()
  await button('复制并编辑').click()
  const editor = w.locator('.editing-theme')
  await editor.waitFor()
  await w.waitForTimeout(400)
  const contrast = editor.locator('[data-pref=themeContrast]')
  const grade = contrast.getByRole('status')
  const info = contrast.getByRole('button')
  assert.equal(await grade.innerText(), 'AAA')
  await shot('editor')
  const frames = await editor.evaluate(async (el) => {
    const sizes = new Set()
    const controls = [...el.querySelectorAll('.setting-info')]
    for (const button of controls) {
      for (const expanded of ['true', 'false']) {
        button.focus({ preventScroll: true })
        button.click()
        await new Promise((resolve) => requestAnimationFrame(resolve))
        if (button.getAttribute('aria-expanded') !== expanded) throw Error('Help did not toggle')
        const desc = el.querySelector('#' + CSS.escape(button.getAttribute('aria-controls')))
        do {
          const { x, y, width, height } = el.getBoundingClientRect()
          sizes.add([x, y, width, height].join('/'))
          await new Promise((resolve) => requestAnimationFrame(resolve))
        } while (desc.getAnimations().length)
      }
    }
    return { count: controls.length, sizes: [...sizes] }
  })
  console.log('Help animation', frames)
  assert.equal(frames.count, 8)
  assert.equal(frames.sizes.length, 1)
  assert.equal(await info.getAttribute('aria-label'), '展开「文字对比度」说明')
  await info.press('Enter')
  const explanation = contrast.locator('.setting-description[aria-hidden=false]')
  await explanation.waitFor()
  assert.match(await explanation.innerText(), /正文.*7:1.*强调色.*4\.5:1.*AA.*3:1.*背景图片/)
  await explanation.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  await shot('contrast-help')
  await info.press('Space')
  assert.equal(await info.getAttribute('aria-expanded'), 'false')
  assert(await info.evaluate((el) => el === document.activeElement))
  const before = await trigger('accent').textContent()
  await trigger('accent').click()
  await checkColorPicker(picker)
  await picker.locator('.color-plane').click({ position: { x: 163, y: 50 } })
  await shot('picker')
  const currentHex = await hex.inputValue()
  await picker.locator('.color-plane').press('Shift+ArrowUp')
  assert.notEqual(await hex.inputValue(), currentHex)
  await picker.locator('.color-hue').press('End')
  assert.equal(await picker.locator('.color-hue').inputValue(), '360')
  if (await w.evaluate(() => typeof window.EyeDropper === 'function')) {
    // 验证集成，采样限于隔离测试窗口内。
    await w.evaluate(() => {
      window.EyeDropper.prototype.open = async () => ({ sRGBHex: '#348fff' })
    })
    await button('屏幕取色').click()
    assert.equal(await hex.inputValue(), '#348FFF')
    await w.evaluate(() => {
      window.EyeDropper.prototype.open = async () => {
        throw new DOMException('Cancelled', 'AbortError')
      }
    })
    await button('屏幕取色').click()
    assert.equal(await hex.inputValue(), '#348FFF')
    assert.equal(await picker.locator('[role=status]').textContent(), '')
  }
  await hex.fill('12xx')
  assert(await picker.locator('.color-confirm').isDisabled())
  await hex.press('Enter')
  assert(await picker.isVisible())
  await hex.fill('#8cf')
  assert.equal(await picker.getByLabel('红', { exact: true }).inputValue(), '136')
  await picker.getByLabel('红', { exact: true }).press('ArrowUp')
  assert.equal(await hex.inputValue(), '#89CCFF')
  await button('HSV').click()
  const hue = picker.getByLabel('色相', { exact: true })
  await hue.fill('361')
  assert.ok(await hue.evaluate((field) => field.form.noValidate && field.validity.rangeOverflow))
  assert.equal(await picker.getByRole('status').innerText(), '超出范围或格式有误')
  assert(await picker.locator('.color-confirm').isDisabled())
  await button('还原').click()
  assert.equal(await hex.inputValue(), before)
  const presets = picker.locator('.color-presets button')
  assert.equal(await presets.count(), 11)
  for (const preset of await presets.all()) {
    await preset.hover()
    assert(
      await preset.evaluate((el) => el.matches(':hover') && getComputedStyle(el).outlineStyle !== 'none')
    )
    await preset.click()
    await preset.locator('svg').waitFor()
    assert.equal(await preset.getAttribute('aria-pressed'), 'true')
    assert.equal(await picker.locator('.color-presets svg').count(), 1)
    assert(
      await preset.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const g = el.querySelector('svg').getBoundingClientRect()
        return (
          el.contains(document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2)) &&
          Math.min(g.left - r.left, r.right - g.right, g.top - r.top, r.bottom - g.bottom) >= 4.99
        )
      }),
      await preset.getAttribute('aria-label')
    )
  }
  await escape()
  await picker.waitFor({ state: 'detached' })
  assert.equal(await trigger('accent').textContent(), before)
  assert(await trigger('accent').evaluate((el) => el === document.activeElement))
  await button('深色').click()
  for (const [name, value] of Object.entries({
    background: '#162136',
    textPrimary: '#dce6f0',
    accent: '#9ec9ff',
    lyricHighlight: '#72dec5',
    themeSpectrum: '#f8be66'
  })) {
    await applyColor(name, value)
  }
  assert.equal(await grade.innerText(), 'AAA')
  await applyColor('accent', '#777777')
  assert.equal(await grade.innerText(), 'AA')
  assert.equal(await contrast.locator('.low').count(), 0)
  await applyColor('accent', '#162136')
  assert.equal(await grade.innerText(), '需调整')
  assert.equal(await contrast.locator('b.low').innerText(), '1.00:1')
  await applyColor('accent', '#9ec9ff')
  assert.equal(await grade.innerText(), 'AAA')
  await w.getByLabel('主题名称', { exact: true }).fill('暮色海岸')
  await shot('editor-dark')
  assert.equal((await read()).prefs.theme, 'day')
  await button('保存并应用').click()
  await w.waitForFunction(async () => (await window.light.initial()).themes.length === 1)
  const theme = (await read()).themes[0]
  assert.equal(theme.background, '#162136')
  assert.equal(theme.colors.spectrum, '#f8be66')
  assert.equal((await read()).prefs.theme, theme.id)
  await button('主题与配色').click()
  await checkGallery()
  await button('归档').click()
  await button('主题与配色').click()
  await button('已归档').click()
  await button('暮色海岸').click()
  await button('恢复主题').waitFor()
  assert.equal((await read()).prefs.theme, 'default')
  await button('恢复主题').click()
  await button('设置').click()
  const tabs = w.locator('.pref-grid nav button')
  await tabs.nth(1).click()
  await set({ desktopIndependent: true })
  await applyColor('desktopText', '#fac038')
  await applyColor('desktopAccent', '#952fc5')
  assert.equal((await read()).prefs.desktopText, '#fac038')
  assert.equal((await read()).prefs.desktopAccent, '#952fc5')
  await tabs.nth(2).click()
  await w.locator('[data-pref=source] [data-value=solid]').click()
  const key = await w.locator('[data-pref=scene] [aria-pressed=true]').getAttribute('data-value')
  await applyColor('color', '#1c354d')
  assert.equal((await read()).scenes[key].color, '#1c354d')
  await escape()
  await set({ language: 'en', reduce: true })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await button('Themes').click()
  const englishSearch = w.getByRole('searchbox', { name: 'Search themes' })
  assert((await englishSearch.evaluate((el) => el.clientWidth)) >= 160)
  assert(await w.locator('.theme-filter-row').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await checkGallery()
  await button('Edit a copy').click()
  assert.equal(await info.getAttribute('aria-label'), 'Show help for Text contrast')
  await info.click()
  assert.match(await explanation.innerText(), /AAA.*7:1.*4\.5:1.*AA.*3:1/)
  assert(await editor.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await shot('contrast-help-en')
  await info.click()
  await w.getByLabel('Theme name', { exact: true }).fill('X'.repeat(80))
  await shot('compact')
  assert(await editor.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await trigger('themeSpectrum').click()
  await button('HSV').click()
  // 顶层原生弹窗和背后的主题编辑器必须同步更新，不能靠重开窗口刷新圆角。
  for (const [corners, outer, inner] of [['small', '4px', '4px'], ['large', '22px', '16px']]) {
    await set({ corners })
    await w.waitForSelector('main.corners-' + corners)
    assert.equal(await editor.evaluate((el) => getComputedStyle(el).borderRadius), outer)
    const radii = await picker.evaluate((el) =>
      [el, el.querySelector('.color-plane'), el.querySelector('.color-compare')].map(
        (node) => getComputedStyle(node).borderRadius
      )
    )
    assert.deepEqual(radii, [outer, inner, inner])
    assert.equal(await button('HSV').getAttribute('aria-pressed'), 'true')
  }
  await shot('compact-picker')
  assert(
    await picker.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)
  )
  const win = await app.browserWindow(w)
  for (const zoom of [1.25, 1.5, 1.75, 2, 1]) {
    await win.evaluate((b, z) => b.webContents.setZoomFactor(z), zoom)
    await w.waitForFunction(z => Math.abs(innerWidth - 690 / z) < 1.5, zoom)
    const layout = await picker.evaluate(el => {
      const box = selector => el.querySelector(selector).getBoundingClientRect()
      const heading = box('.color-heading')
      const close = box('.color-heading .btn')
      const title = box('.color-heading h2')
      const rows = new Map()
      for (const chip of el.querySelectorAll('.color-presets button')) {
        rows.set(chip.offsetTop, (rows.get(chip.offsetTop) || 0) + 1)
      }
      return {
        overflow: el.scrollWidth - el.clientWidth,
        right: Math.abs(close.right - heading.right),
        offset: Math.abs(close.top + close.height / 2 - title.top - title.height / 2),
        swatches: [...rows.values()]
      }
    })
    assert.ok(!layout.overflow && layout.right < 1 && layout.offset < 1, JSON.stringify(layout))
    assert.ok(layout.swatches.every(n => n > 1), JSON.stringify(layout.swatches))
    await picker.locator('.color-reset').click()
  }
  await escape()
  await button('Cancel').click()
  assert.equal((await read()).themes.length, 1)
  assert.deepEqual(errors, [])
  console.log('PASS immediate themes, archive, draft, all eight color settings and compact layout')
} catch (error) {
  await shot('failure')
  throw error
} finally {
  await app.close()
}
