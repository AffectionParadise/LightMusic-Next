import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cardMaterials } from '../../src/shared/appearance.ts'

function surface(el) {
  const css = getComputedStyle(el)
  return [css.backgroundColor, css.backgroundImage, css.backdropFilter, css.boxShadow, css.borderRadius]
}

export async function checkBackgroundMaterials({ w, win, set }) {
  const settle = () => w.evaluate(async () => {
    await document.fonts.ready
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
  })
  const shot = async name => {
    const dir = process.env.LIGHTMUSIC_SHOTS
    if (!dir) return
    mkdirSync(dir, { recursive: true })
    await settle()
    const data = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(join(dir, name + '.png'), Buffer.from(data, 'base64'))
  }
  const apply = async (mode, material) => {
    await set({ appearanceMode: mode, followOS: false, cardMaterial: material })
    await w.locator('main.' + mode + '[data-card-material="' + material + '"]').waitFor()
  }
  const page = name => w.locator('.pref-grid nav [data-page="' + name + '"]').click()
  await page('themes')
  await w.locator('.pref-anchors').getByText('背景', { exact: true }).click()
  await w.locator('[data-pref=scene] [data-value=player]').click()
  await w.locator('[data-pref=texture] select').selectOption('aurora')
  await w.locator('[data-pref=motion] select').selectOption('audio')
  await w.locator('.picture-preview canvas[data-scene=player][data-texture=aurora][data-art]').waitFor()
  await w.locator('.picture-bands').waitFor()
  const wells = new Map()
  for (const mode of ['dark', 'light']) {
    await apply(mode, 'liquid')
    const [well] = await w.locator('.backdrop-settings').evaluate(surface)
    wells.set(mode, well)
    const insets = await w.locator('.picture-preview, .picture-link, .picture-settings').evaluateAll(
      nodes => nodes.map(node => [getComputedStyle(node).backgroundColor, getComputedStyle(node).backdropFilter])
    )
    assert.deepEqual(insets, Array(5).fill([well, 'none']))
    const [fill, , filter] = await w.locator('.picture-bands').evaluate(surface)
    assert.notEqual(fill, 'rgba(0, 0, 0, 0)')
    assert.equal(filter, 'none')
    await w.locator('.picture-link').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await shot('background-link-' + mode)
  }
  for (const group of await w.locator('.picture-settings').all()) {
    const summary = group.locator('summary')
    await summary.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await summary.click()
    await group.locator('input[type=range], button').first().waitFor()
    assert.ok(await group.evaluate(el => el.open && el.scrollWidth <= el.clientWidth + 1))
    await summary.press('Enter')
  }

  await page('appearance')
  const reference = w.locator('.settings .pref-card:has([data-pref=cursorMode])')
  const opener = reference.locator(':scope > button.link')
  await opener.click()
  const dialog = w.locator('.spectrum .dialog')
  await dialog.locator(':scope > canvas.ambient[data-art]').waitFor()
  const cards = await dialog.locator('.spectrum-layout > div').all()
  assert.equal(cards.length, 2)
  const monitor = dialog.locator('.spectrum-monitor')
  const draft = dialog.locator('[data-pref=spectrumAlpha] .exact-editor input')
  await dialog.locator('[data-pref=spectrumAlpha] .exact-readout').click()
  await draft.fill('47')
  // 对照仍挂载的父设置页，不能只检查材质标记。切换外观不能提交未确认的数值。
  for (const mode of ['dark', 'light']) {
    const seen = new Set()
    for (const material of cardMaterials) {
      await apply(mode, material)
      const expected = await reference.evaluate(surface)
      for (const card of cards) assert.deepEqual(await card.evaluate(surface), expected, mode + material)
      seen.add(JSON.stringify(expected))
      assert.equal((await monitor.evaluate(surface))[0], wells.get(mode))
      assert.ok(await draft.evaluate(el => document.activeElement === el && el.value === '47'))
      if (material === 'liquid') await shot('spectrum-cards-' + mode)
    }
    assert.equal(seen.size, cardMaterials.length)
  }
  await draft.press('Escape')
  await draft.waitFor({ state: 'detached' })
  await apply('dark', 'frosted')
  for (const [width, height, zoom] of [[740, 560, 100], [1040, 750, 150]]) {
    await win.evaluate((b, [x, y]) => b.setContentSize(x, y), [width, height])
    await set({ language: 'en', ...(zoom === 100 ? { uiZoomEnabled: false } : { uiZoomEnabled: true, uiZoomStep: zoom }) })
    await w.waitForFunction(target => Math.abs(innerWidth - target) <= 1, width * 100 / zoom)
    await dialog.getByText('Show spectrum', { exact: true }).waitFor()
    await settle()
    const clipped = await dialog.locator('.body, .spectrum-layout, .pref-card, .setting-line, .spectrum-modes label')
      .evaluateAll(nodes => nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className))
    assert.deepEqual(clipped, [])
    if (width === 740) {
      // 窄双栏的滑杆已独占下一行，不应再沿用同排显示时的宽度上限。
      const tracks = await dialog.locator('.spectrum-tuning .lm-slider').evaluateAll(nodes =>
        nodes.map(el => el.getBoundingClientRect().width / el.closest('.setting-line').getBoundingClientRect().width))
      assert.ok(tracks.length === 3 && tracks.every(ratio => ratio > 0.6), JSON.stringify(tracks))
    }
    await shot('spectrum-cards-' + zoom)
    await dialog.locator('[data-pref=spectrumPeak] input').click()
  }
  await dialog.locator('.end .primary').click()
  await dialog.waitFor({ state: 'detached' })
  assert.ok(await opener.evaluate(el => document.activeElement === el))
  console.log('PASS 背景联动、分组内衬、频谱卡片明暗与五种材质、数值草稿和窄窗操作')
}
