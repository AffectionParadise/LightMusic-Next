import { recommendationTab } from './recommendation-tab.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-settings-hover-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const en = process.env.LIGHTMUSIC_TEST_LANGUAGE === 'en'
const t = (zh, enText) => (en ? enText : zh)
const track = {
  id: 'h1',
  title: 'Hover',
  artist: 'Local',
  album: '',
  duration: 240,
  format: 'WAV',
  path: join(profile.path, 'h1.wav')
}
const started = Date.now() - 600000
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { h1: track },
    history: ['h1'],
    historyLegacy: [],
    historyLog: [
      {
        ...track,
        started,
        updated: started + 90000,
        ms: 90000,
        position: 90,
        covered: 90,
        key: 'e1',
        source: '',
        quality: 'WAV',
        origin: 'Local',
        end: 'changed',
        slots: {}
      }
    ],
    prefs: {
      hotSearch: false,
      suggest: false,
      autoCheckUpdates: false,
      followOS: false,
      theme: t('default', 'day'),
      language: t('zh', 'en'),
      reduce: false
    }
  })
)
const script = join(profile.path, 'hover-source.js')
writeFileSync(
  script,
  `/** @name Hover Test
 * @version 1.0
 */
lx.on(lx.EVENT_NAMES.request, async () => { throw Error('offline') })
lx.send(lx.EVENT_NAMES.inited, {sources: {wy:{type:'music', actions:['musicUrl'], qualitys:['128k']}}})`
)
const app = await electron.launch({
  env,
  args: [
    resolve('.'),
    '--mute-audio',
    '--disable-audio-output',
    '--force-device-scale-factor=' + (process.env.LIGHTMUSIC_TEST_SCALE || 1)
  ]
})
const page = await app.firstWindow()
const errors = []
if (process.env.LIGHTMUSIC_SHOTS) mkdirSync(process.env.LIGHTMUSIC_SHOTS, { recursive: true })
const shot = async (name) => {
  if (!process.env.LIGHTMUSIC_SHOTS) return
  await page.screenshot({
    animations: 'disabled',
    path: join(
      process.env.LIGHTMUSIC_SHOTS,
      'settings-hover-' + (process.env.LIGHTMUSIC_TEST_SCALE || 1) + '-' + name + '.png'
    )
  })
}
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(5500)
const $ = (s) => page.locator(s).first()
const btn = (name) => page.getByRole('button', { name, exact: true }).first()
const press = (key) => page.keyboard.press(key)
const outside = async () => {
  await page.mouse.move(10, 10)
  await page.mouse.move(13, 13)
}
const settle = async (el) =>
  el.evaluate(async (el) => {
    await new Promise(requestAnimationFrame)
    await Promise.allSettled(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished)
    )
  })
const inspect = async (
  target,
  props = ['backgroundColor', 'borderTopColor', 'color', 'boxShadow'],
  pseudo = ''
) => {
  await settle(target)
  return target.evaluate(
    (el, { props, pseudo }) => {
      const s = getComputedStyle(el, pseudo || null)
      return props.map((prop) => s[prop])
    },
    { props, pseudo }
  )
}
const prep = async (el) => {
  await outside()
  await el.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await settle(el)
}
const reset = async (el, initial, props, pseudo) => {
  await outside()
  assert.ok(await el.evaluate((el) => !el.matches(':hover')))
  assert.deepEqual(await inspect(el, props, pseudo), initial)
}
const resize = async (width, zoom = 1) => {
  const win = await app.browserWindow(page)
  await win.evaluate(
    (b, [width, zoom]) => {
      b.setContentSize(width, 760)
      b.webContents.setZoomFactor(zoom)
    },
    [width, zoom]
  )
  await page.waitForFunction(([width, zoom]) => Math.abs(innerWidth - width / zoom) < 3, [width, zoom])
}
const check = async (label, fn) => {
  try {
    await fn()
    console.log('PASS', label)
  } catch (error) {
    console.log('FAIL', label, error.message)
    errors.push(label)
  }
}
try {
  await $('main').waitFor()
  await resize(1150)
  const appearance = {
    language: t('zh', 'en'),
    theme: t('default', 'day'),
    followOS: false,
    appearanceMode: 'theme'
  }
  await page.evaluate((patch) => window.light.send({ type: 'settings', patch }), appearance)
  await page.waitForFunction(async ({ language, theme }) => {
    const { prefs } = await window.light.initial()
    return prefs.theme === theme && prefs.language === language
  }, appearance)
  console.log(
    'Interface',
    appearance,
    await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
  )
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ filePaths: [path], canceled: false })
  }, script)
  assert.equal(await page.evaluate(() => window.light.send({ type: 'lxImport' })), '')
  await btn(t('设置', 'Settings')).click()
  const prefs = $('.pref-page')
  const query = $('.pref-search input')
  await check('64 search clear', async () => {
    await query.fill(t('快捷', 'short'))
    const clear = $('.pref-search button')
    const idle = await inspect(clear)
    await clear.hover()
    assert.equal(await clear.isEnabled(), true)
    await clear.click()
    assert.equal(await query.inputValue(), '')
    await outside()
    assert.ok(await query.evaluate((el) => el === document.activeElement))
    assert.ok(await clear.isDisabled())
    assert.deepEqual(await inspect(clear, ['opacity']), ['0'])
    await query.fill(t('快捷', 'short'))
    await reset(clear, idle)
    await clear.press('Enter')
    await outside()
    assert.equal(await query.inputValue(), '')
  })
  await check('30 settings info', async () => {
    const info = prefs.locator('.setting-info').first()
    await prep(info)
    const idle = await inspect(info)
    await info.click()
    assert.equal(await info.getAttribute('aria-expanded'), 'true')
    await info.press('Space')
    assert.equal(await info.getAttribute('aria-expanded'), 'false')
    await reset(info, idle)
  })
  await check('27 slider, 68 exact', async () => {
    const slider = prefs.locator('.slider-row').first()
    const range = slider.locator('input[type=range]')
    const out = slider.locator('output')
    await prep(range)
    const initial = await inspect(out)
    await range.click()
    await reset(out, initial)
    await range.press('ArrowRight')
    await reset(out, initial)
    const amount = slider.locator('.exact-readout')
    const box = slider.locator('.exact-value')
    const props = ['opacity', 'transform']
    const idle = await inspect(box, props, '::before')
    await amount.hover()
    assert.notDeepEqual(await inspect(box, props, '::before'), idle)
    await amount.click()
    await slider.locator('.exact-editor input').press('Escape')
    await reset(box, idle, props, '::before')
    assert.ok(await amount.evaluate((el) => el === document.activeElement))
  })
  await $('.pref-side [data-page=shortcuts]').click()
  await check('6 shortcut', async () => {
    const row = $('.shortcut-field')
    await prep(row)
    const icon = row.locator('.control-icon').first()
    const idle = await inspect(row)
    const ink = await inspect(icon)
    await icon.click()
    assert.ok(await row.locator('input').evaluate((el) => el === document.activeElement))
    await reset(row, idle)
    await reset(icon, ink)
    await press('Tab')
    await press('Shift+Tab')
    await reset(row, idle)
  })
  await btn(t('开发者', 'Developer')).click()
  await check('61 diagnostics', async () => {
    const search = prefs.getByLabel(t('搜索运行日志', 'Search logs'))
    await search.fill('sample')
    const clear = prefs.getByRole('button', { name: t('清除筛选', 'Clear filter'), exact: true })
    await prep(clear)
    const idle = await inspect(clear)
    await clear.click()
    await outside()
    assert.equal(await search.inputValue(), '')
    assert.ok(await search.evaluate((el) => el === document.activeElement))
    assert.equal(await clear.count(), 0)
    await search.fill('sample')
    await reset(clear, idle)
    await clear.press('Space')
    await outside()
    assert.equal(await search.inputValue(), '')
  })
  await $('.pref-grid nav').getByText(t('音源', 'Sources'), { exact: true }).click()
  const config = $('.source-config-entry')
  const panel = $('.source-config-dialog')
  await config.hover()
  const [radius] = await inspect(config, ['borderRadius'])
  assert.ok(parseFloat(radius) > 0)
  await config.click()
  await panel.waitFor()
  assert.equal(await config.getAttribute('aria-expanded'), 'true')
  assert.deepEqual(await inspect(config, ['borderRadius']), [radius])
  await check('23 LX details/menu', async () => {
    const record = panel.locator('.lx-record').first()
    const details = record.locator('.lx-entry [aria-expanded]').first()
    await prep(details)
    const initial = await inspect(record)
    await details.click()
    assert.equal(await details.getAttribute('aria-expanded'), 'true')
    await details.press('Enter')
    assert.equal(await details.getAttribute('aria-expanded'), 'false')
    await reset(record, initial)
    await record.locator('.lx-entry').click({ button: 'right' })
    const entry = page.getByRole('menuitem', { name: t('查看详情', 'View details'), exact: true })
    await entry.waitFor()
    await press('ArrowDown')
    await press('Escape')
    await entry.waitFor({ state: 'detached' })
    await reset(record, initial)
    await record.locator('.lx-entry').click({ button: 'right' })
    await entry.click()
    await entry.waitFor({ state: 'detached' })
    assert.equal(await details.getAttribute('aria-expanded'), 'true')
    await details.click()
    await reset(record, initial)
    await shot('lx')
  })
  await press('Escape')
  await panel.waitFor({ state: 'detached' })
  await page.waitForSelector('.source-config-entry:focus')
  assert.deepEqual(await inspect(config, ['borderRadius']), [radius])
  await press('Escape')
  await prefs.waitFor({ state: 'detached' })
  await btn(t('音效', 'Effects')).click()
  await check('28 band, EQ marker', async () => {
    const band = $('.eq input')
    await prep(band)
    await band.click()
    await outside()
    assert.equal(await page.locator('.eq .hot').count(), 0)
    await band.press('ArrowUp')
    assert.equal(await page.locator('.eq .hot').count(), 1)
    await outside()
    assert.equal(await page.locator('.eq .hot').count(), 0, 'pointer reset from off-band keys')
    const amount = $('.eq .exact-readout')
    await amount.click()
    await $('.eq .exact-editor input').press('Escape')
    await outside()
    assert.equal(await page.locator('.eq .hot').count(), 0, 'pointer reset after exact editor')
    await band.press('ArrowUp')
    await band.hover()
    await outside()
    assert.equal(await page.locator('.eq .hot').count(), 0, 'pointer out after keyboard')
    await band.hover()
    await band.press('ArrowUp')
    assert.equal(await page.locator('.eq .hot').count(), 1)
    // 直接跳出窗口边缘，应用不会收到 pointermove 或 blur。
    const departure = await page.evaluateHandle(() => {
      const trace = []
      const controller = new AbortController()
      const { signal } = controller
      const log = (event) => trace.push(event.type)
      window.addEventListener('blur', log, { signal })
      window.addEventListener('pointermove', log, { signal })
      document.documentElement.addEventListener('pointerleave', log, { signal })
      return () => {
        controller.abort()
        return trace
      }
    })
    await page.mouse.move(-8, -8)
    await settle(band)
    assert.deepEqual(await departure.evaluate((finish) => finish()), ['pointerleave'])
    await departure.dispose()
    assert.equal(
      await page.locator('.eq .hot').count(),
      0,
      'keyboard band left window without move or blur'
    )
    assert.ok(await band.evaluate((el) => el === document.activeElement))
    const second = page.locator('.eq input[type=range]').nth(1)
    await second.hover()
    await band.press('ArrowUp')
    assert.equal(await $('.eq > .hot').getAttribute('data-band'), '0')
    const position = await second.boundingBox()
    await page.mouse.move(position.x + 3, position.y + 9)
    assert.equal(await $('.eq > .hot').getAttribute('data-band'), '1')
    await band.hover()
    await page.mouse.down()
    await outside()
    assert.equal(await page.locator('.eq .hot').count(), 1, 'preserve pointer capture')
    await page.mouse.up()
    await outside()
    assert.equal(await page.locator('.eq .hot').count(), 0, 'release pointer capture')
    const point = $('.eq-point[data-band="0"] rect')
    await point.hover()
    await page.mouse.down()
    await outside()
    assert.equal(await page.locator('.eq-graph .hot').count(), 1)
    await page.mouse.up()
    await outside()
    assert.equal(await page.locator('.eq-graph .hot').count(), 0)
    await shot('bands')
  })
  await btn(t('参数均衡器', 'Parametric')).click()
  await check('29 parametric, 63 spinner', async () => {
    const row = $('.param-grid:not(.param-head)')
    const field = row.locator('input').first()
    const up = row.locator('.lm-spinner button').first()
    await prep(up)
    const before = await field.inputValue()
    const idle = await inspect(row)
    const ink = await inspect(up)
    await up.click()
    await outside()
    assert.notEqual(await field.inputValue(), before)
    assert.ok(await field.evaluate((el) => el === document.activeElement))
    await reset(up, ink)
    await field.press('Enter')
    await reset(row, idle)
    await outside()
    assert.equal(await page.locator('.eq-graph .hot').count(), 0)
  })
  await check('28 ViPER', async () => {
    await btn(t('ViPER 风格', 'ViPER style')).click()
    await $('.viper-nav')
      .getByRole('button', { name: t('均衡', 'EQ'), exact: true })
      .click()
    const band = $('.viper-bands > div')
    const range = band.locator('input[type=range]')
    await prep(range)
    const idle = await inspect(band)
    await range.click()
    await reset(band, idle)
    await range.press('ArrowDown')
    await reset(band, idle)
    await band.locator('.exact-readout').click()
    await band.locator('.exact-editor input').press('Escape')
    await reset(band, idle)
  })
  await press('Escape')
  await $('.studio').waitFor({ state: 'detached' })
  await check('67 palette', async () => {
    await btn(t('主题与配色', 'Themes')).click()
    await btn(t('复制并编辑', 'Edit a copy')).click()
    const trigger = $('[data-color="accent"]')
    await prep(trigger)
    const idle = await inspect(trigger)
    await trigger.click()
    const picker = $('dialog.color-picker[open]')
    const swatch = picker.locator('.color-presets button').nth(3)
    const neighbor = picker.locator('.color-presets button').nth(1)
    await prep(neighbor)
    const base = await inspect(neighbor)
    await neighbor.click()
    assert.equal(await neighbor.getAttribute('aria-pressed'), 'true')
    await swatch.click()
    await reset(neighbor, base)
    await swatch.press('Tab')
    await swatch.press('Shift+Tab')
    await outside()
    assert.equal(await swatch.getAttribute('aria-pressed'), 'true')
    await swatch.hover()
    await outside()
    assert.equal(await picker.locator('.color-presets [aria-pressed=true]').count(), 1)
    await press('Escape')
    await picker.waitFor({ state: 'detached' })
    try {
      await reset(trigger, idle)
      assert.ok(await trigger.evaluate((el) => el === document.activeElement))
      await trigger.press('Enter')
      await picker.waitFor()
      await picker.getByRole('button', { name: t('关闭取色器', 'Close color picker'), exact: true }).click()
      await picker.waitFor({ state: 'detached' })
      await reset(trigger, idle)
      await shot('palette')
    } finally {
      await press('Escape')
      await trigger.waitFor({ state: 'detached' })
    }
  })
  await check('32 segment, 33 arrow', async () => {
    await btn(t('播放历史', 'History')).click()
    const bar = $('.hist-dates .segment-nav')
    await bar.waitFor()
    const group = bar.locator('.segments')
    await prep(group)
    const idle = await inspect(group)
    const choice = bar.locator('.segments button').nth(1)
    await choice.click()
    assert.equal(await choice.getAttribute('aria-pressed'), 'true')
    await choice.press('ArrowLeft')
    assert.equal(await choice.getAttribute('aria-pressed'), 'false')
    await reset(group, idle)
    await resize(700, 1.75)
    const next = bar.locator('.segment-page-next')
    await prep(next)
    const ink = await inspect(next)
    await next.hover()
    assert.notDeepEqual(await inspect(next), ink)
    await next.click()
    await outside()
    const prev = bar.locator('.segment-page-prev')
    await bar.locator('.segment-page-prev:enabled').waitFor()
    await prev.press('Enter')
    await bar.locator('.segment-page-prev:disabled').waitFor()
    await reset(next, ink)
  })
  await check('32 primary catalog', async () => {
    await resize(1040)
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('recommendation-tags')
      ipcMain.handle('recommendation-tags', () => ({ tags: [], failed: [] }))
      ipcMain.removeHandler('discover')
      ipcMain.handle('discover', () => ({ items: [], songs: [], more: false }))
    })
    await page
      .locator('aside .nav')
      .filter({ hasText: t('推荐', 'Discover') })
      .click()
    await $('.discover-page:visible select.station').selectOption('KG')
    await recommendationTab(page, t('曲谱目录', 'Sheet music'))
    const bar = $('.kg-extras .segment-nav[data-level=primary] .segments')
    const tab = bar.getByRole('button', { name: t('精选谱单', 'Selections') })
    await prep(tab)
    const idle = await inspect(tab)
    await tab.hover()
    assert.notDeepEqual(await inspect(tab), idle)
    await tab.click()
    assert.equal(await tab.getAttribute('aria-pressed'), 'true')
    await tab.press('ArrowLeft')
    assert.equal(await tab.getAttribute('aria-pressed'), 'false')
    await reset(tab, idle)
    await shot('catalog')
  })
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
