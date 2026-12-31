import assert from 'node:assert/strict'

// 参数页和设置页都有自己的表单规则。对实际弹层量取尺寸，防止色板或步进按钮被调用方拉高。
export async function checkColorPicker(picker) {
  await picker.waitFor()
  const metrics = await picker.evaluate(async el => {
    await Promise.allSettled(el.getAnimations().map(a => a.finished))
    const size = node => node.getBoundingClientRect()
    const boxes = selector => [...el.querySelectorAll(selector)].map(size)
    const steps = [...el.querySelectorAll('.lm-spinner')].map(field => {
      const [up, down] = [...field.querySelectorAll('button')].map(size)
      const r = size(field)
      return up.top >= r.top - 1 && up.bottom <= down.top + 1 && down.bottom <= r.bottom + 1 &&
        Math.abs(up.height - down.height) < 1 && up.height >= 15
    })
    const chips = boxes('.color-presets button')
    const ramps = [...el.querySelectorAll('.color-channel input[type=range]')]
    const hex = getComputedStyle(el.querySelector('.color-hex label'))
    return {
      root: el.parentElement.localName, overflow: el.scrollWidth - el.clientWidth,
      chips: chips.length > 0 && chips.every(r => Math.abs(r.width - r.height) < .5 && r.height >= 23),
      steps, border: hex.borderBottomWidth,
      gradients: ramps.map(node => size(node).width >= 64 &&
        getComputedStyle(node, '::before').backgroundImage.includes('linear-gradient'))
    }
  })
  assert.deepEqual(metrics, {
    root: 'main', overflow: 0, chips: true, steps: [true, true, true], border: '0px',
    gradients: [true, true, true]
  })
  const hex = picker.getByLabel('HEX', { exact: true })
  const start = await hex.inputValue()
  const sliders = picker.locator('.color-channel input[type=range]')
  await hex.fill('#123abc')
  const nudges = picker.locator('.color-channel').first().locator('.lm-spinner button')
  await nudges.first().click()
  assert.equal(await hex.inputValue(), '#133ABC')
  await nudges.last().click()
  assert.equal(await hex.inputValue(), '#123ABC')
  await sliders.first().click()
  assert.ok(/^#(?:7F|80|81)3ABC$/.test(await hex.inputValue()), await hex.inputValue())
  await sliders.first().press('End')
  assert.equal(await hex.inputValue(), '#FF3ABC')
  await sliders.nth(1).press('Home')
  assert.equal(await hex.inputValue(), '#FF00BC')
  await sliders.nth(2).press('Home')
  assert.equal(await hex.inputValue(), '#FF0000')
  await picker.getByRole('button', { name: 'HSV', exact: true }).click()
  await sliders.first().press('Home')
  await sliders.first().press('ArrowRight')
  assert.equal(await hex.inputValue(), '#FF0400')
  await sliders.nth(1).press('Home')
  assert.equal(await hex.inputValue(), '#FFFFFF')
  await sliders.nth(2).press('Home')
  assert.equal(await hex.inputValue(), '#000000')
  const marker = await picker.locator('.color-plane').evaluate(el => {
    const field = el.getBoundingClientRect()
    const dot = el.firstElementChild.getBoundingClientRect()
    return dot.left >= field.left && dot.bottom <= field.bottom
  })
  assert.ok(marker)
  await picker.locator('.color-reset').click()
  assert.equal(await hex.inputValue(), start)
  await picker.getByRole('button', { name: 'RGB', exact: true }).click()
  await picker.locator('.color-model').evaluate(el =>
    Promise.allSettled(el.getAnimations({ subtree: true }).map(a => a.finished)))
}
