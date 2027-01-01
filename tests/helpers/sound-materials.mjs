import assert from 'node:assert/strict'
import { cardMaterials } from '../../src/shared/appearance.ts'

function surface(el) {
  const css = getComputedStyle(el)
  return [css.backgroundColor, css.backgroundImage, css.backdropFilter, css.boxShadow, css.borderRadius]
}

export async function checkSoundMaterials({ w, settings, prefs, capture }) {
  const page = name => w.locator('.pref-grid nav [data-page="' + name + '"]').click()
  const studio = w.locator('.effects .studio')
  const tab = name => studio.locator('.studio-tabs [data-page="' + name + '"]').click()
  const reference = w.locator('.settings .pref-card').first()
  const { appearanceMode, cardMaterial, corners, transition, mixNeuralAuto, mixNeural, mixStems } = prefs
  for (const mode of ['dark', 'light']) {
    const radius = mode === 'dark' ? 'small' : 'large'
    await settings({
      appearanceMode: mode, cardMaterial: 'liquid', corners: radius, transition: 'automix',
      mixNeuralAuto: false, mixNeural: true, mixStems: true
    })
    await w.locator('main.' + mode + '.corners-' + radius + '[data-card-material="liquid"]').waitFor()
    await page('themes')
    const well = await w.locator('.picture-settings').first().evaluate(surface)
    const checkWell = async selector => {
      const item = w.locator(selector).first()
      await item.waitFor()
      assert.deepEqual(await item.evaluate(surface), well, mode + ' ' + selector)
    }
    await page('playback')
    await checkWell('.playback-route')
    await checkWell('.automix-preview')
    await checkWell('.mix-custom')
    await w.locator('.automix-preview').scrollIntoViewIfNeeded()
    await capture('automix-' + mode)
    await w.locator('[data-pref=transition] [data-value=crossfade]').click()
    await checkWell('.blend-preview:not(.automix-preview)')
    await page('engine')
    await checkWell('.engine-route')
    await page('output')
    const open = w.locator('.settings .link').filter({ hasText: '音效与均衡器' }).first()
    await open.click()
    await checkWell('.eq-display')
    // 与仍挂载的设置页逐项对照，避免只校验材质标记而漏掉实际的滤镜和阴影。
    const checkCards = async selector => {
      const expected = await reference.evaluate(surface)
      const cards = studio.locator(selector)
      await cards.first().waitFor()
      for (const card of await cards.all()) assert.deepEqual(await card.evaluate(surface), expected, mode + ' ' + selector)
      return JSON.stringify(expected)
    }
    await checkCards('.equalizer, .tone-card, .fx-module')
    for (const id of ['scenes', 'acoustics', 'space', 'dynamics', 'saved']) {
      await tab(id)
      await checkCards('.fx-module')
    }
    await checkWell('.fx-preview')
    await tab('viper')
    await studio.locator('.viper-bar').waitFor()
    const seen = new Set()
    for (const material of cardMaterials) {
      await settings({ cardMaterial: material })
      await w.locator('main[data-card-material="' + material + '"]').waitFor()
      seen.add(await checkCards('.viper-bar, .fx-module'))
      if (material === 'liquid') await capture('viper-' + mode)
    }
    assert.equal(seen.size, cardMaterials.length)
    await w.keyboard.press('Escape')
    await studio.waitFor({ state: 'detached' })
    assert.ok(await open.evaluate(el => el === document.activeElement))
  }
  await settings({ appearanceMode, cardMaterial, corners, transition, mixNeuralAuto, mixNeural, mixStems })
  console.log('PASS effects cards, nested previews and mix settings in dark and light modes')
}
