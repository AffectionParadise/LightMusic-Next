import assert from 'node:assert/strict'
import { regularFields, regularDefaults } from '../../src/shared/regularAppearance.ts'

export async function adjustRegular(w, panel) {
  const row = key => panel.locator('.st-row:has([data-regular="' + key + '"])')
  const folds = panel.locator('[data-settings-fold]')
  assert.equal(await folds.count(), 6)
  const expected = { ...regularDefaults }
  const visited = new Set()
  for (let i = 0; i < 6; i++) {
    const group = folds.nth(i)
    const button = group.locator(':scope > button')
    await button.click()
    await group.locator('[data-regular]').first().waitFor()
    await w.waitForTimeout(350)
    const keys = await group.locator('[data-regular]').evaluateAll(labels => labels.map(el => el.dataset.regular))
    for (const key of keys) {
      assert.ok(!visited.has(key), key)
      visited.add(key)
      if (regularFields[key]) {
        const control = row(key).locator('input[type=range]')
        if (key === 'contrast') {
          const light = await w.locator('main').first().evaluate(el => el.classList.contains('light'))
          expected.contrast = light ? 70 : 60
        }
        assert.equal(await control.inputValue(), String(expected[key]), key)
        const direction = expected[key] === regularFields[key][3] ? -1 : 1
        expected[key] += direction * (key === 'weight' ? 50 : 1)
        await control.press(direction === 1 ? 'ArrowRight' : 'ArrowLeft')
        assert.equal(await control.inputValue(), String(expected[key]), key)
      } else {
        const control = row(key).getByRole('switch')
        await control.click()
        assert.ok(await control.isChecked(), key)
        expected[key] = true
      }
    }
    console.log('PASS', keys.join(', '))
    await button.click()
  }
  assert.deepEqual([...visited].sort(), Object.keys(expected).sort())
  return { ...expected, manualContrast: true }
}
