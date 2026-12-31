import assert from 'node:assert/strict'
import { cardMaterials } from '../../src/shared/appearance.ts'

// 两个文档分别计算材质。比较实际绘制属性，避免偏好标记更新了、卡片却仍沿用旧颜色。
function cardStyle(el) {
  const css = getComputedStyle(el)
  return [css.backgroundColor, css.backgroundImage !== 'none', css.backdropFilter, css.boxShadow]
}

export async function checkStudioMaterials({ w, frame, studio, settle, shot }) {
  const { appearanceMode, followOS, cardMaterial, cardTint } = (await w.evaluate(() => window.light.initial())).prefs
  const row = frame.locator('.st-row:has([data-regular="fontSize"])')
  await row.locator('.exact-readout').click()
  const input = row.locator('.exact-editor input')
  await input.fill('31')
  const draft = await input.elementHandle()
  const apply = async patch => {
    await w.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
    const selector = `[data-card-material="${patch.cardMaterial}"][data-card-tint="${patch.cardTint}"]`
    await w.locator('main' + selector).waitFor()
    await frame.locator('.lm-inspector' + selector).waitFor()
    await settle()
  }
  try {
    for (const mode of ['dark', 'light']) {
      const fills = new Set()
      for (const [index, material] of cardMaterials.entries()) {
        await apply({ appearanceMode: mode, followOS: false, cardMaterial: material, cardTint: index % 3 })
        const card = await studio.locator('.fx-audition').evaluate(cardStyle)
        assert.deepEqual(await frame.locator('.st-card').first().evaluate(cardStyle), card, mode + ' ' + material)
        fills.add(JSON.stringify(card))
        assert.deepEqual(await studio.evaluate(root => {
          const css = getComputedStyle(root)
          const screen = getComputedStyle(root.querySelector('.fx-screen'))
          return [css.backgroundColor, css.backgroundImage, screen.backgroundImage,
            screen.backgroundColor === getComputedStyle(root.querySelector('.fx-audition')).backgroundColor,
            getComputedStyle(root.querySelector('iframe')).colorScheme]
        }), ['rgba(0, 0, 0, 0)', 'none', 'none', false, mode])
        assert.deepEqual(await frame.locator('html').evaluate(root => [
          getComputedStyle(root).colorScheme,
          ...[root, document.body, ...document.querySelectorAll('#stage, .lm-inspector')].map(el =>
            getComputedStyle(el).backgroundColor)
        ]), [mode, ...Array(4).fill('rgba(0, 0, 0, 0)')])
        // 整个切换过程必须使用原输入框，不受外观更新导致的重载、失焦或隐式提交影响。
        assert.ok(await draft.evaluate(el => el.isConnected && document.activeElement === el && el.value === '31'))
        if (material === 'solid' || material === 'liquid') await shot('normal-' + mode + '-' + material)
      }
      assert.equal(fills.size, cardMaterials.length)
    }
    await input.press('Escape')
    await input.waitFor({ state: 'detached' })
    console.log('PASS 歌词工作区透明、明暗主题、五类材质与未提交的字号草稿')
  } finally {
    await draft.dispose()
    await apply({ appearanceMode, followOS, cardMaterial, cardTint })
  }
}
