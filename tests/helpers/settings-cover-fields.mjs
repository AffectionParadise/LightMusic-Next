import assert from 'node:assert/strict'

// 队列中含有同曲的多个位置。隐藏待播只应改变可见范围，不应移除或重排队列项。
async function inspectCovers(t) {
  const { w } = t
  const browser = w.locator('.cover-browser')
  const scope = browser.locator('.wall-collection select')
  const wall = browser.locator('.cover-wall')
  const before = await t.read()
  const queued = before.queue.map(item => item.key)
  const pending = new Set(before.queueView?.upcoming ?? queued.slice(queued.indexOf(before.current) + 1))
  const kept = queued.filter(key => key === before.current || !pending.has(key))
  assert(kept.length > 0 && kept.length < queued.length)
  await t.button('选歌').click()
  await browser.locator('.wall-upcoming[aria-pressed=true]').waitFor()
  const count = value => browser.locator('.wall-collection').getByText(value, { exact: true }).waitFor()
  await count(kept.length + '/' + queued.length)
  await wall.locator('[aria-selected=true]').waitFor()
  assert.equal(await wall.locator('[aria-selected=true]').getAttribute('data-entry'), before.current)
  assert((await wall.locator('.wall-tile').evaluateAll(nodes => nodes.map(el => el.dataset.entry)))
    .every(key => kept.includes(key)))
  await browser.locator('.wall-upcoming').click()
  await count(String(queued.length))
  assert.equal((await t.prefs()).wallRadioHide, false)
  await scope.selectOption('local')
  await browser.locator('.wall-upcoming').waitFor({ state: 'detached' })
  await scope.selectOption('')
  await browser.locator('.wall-upcoming').press('Enter')
  await count(kept.length + '/' + queued.length)
  assert.equal((await t.prefs()).wallRadioHide, true)

  const choice = browser.locator('.wall-choice')
  await t.button('海报', choice).click()
  await browser.locator('.wall-tile[aria-selected=false] .wall-poster').first().waitFor()
  assert.equal(await browser.locator('.wall-poster b').count(), 0)
  assert.equal(await browser.locator('.wall-current').count(), 1)
  assert.match(await browser.locator('.wall-body').evaluate(el => getComputedStyle(el, '::after').backgroundImage),
    /radial-gradient/)
  assert.match(await browser.locator('.wall-poster').first().evaluate(el =>
    getComputedStyle(el).getPropertyValue('--wall-tint')), /#b72563 34%/i)
  await t.button('布拉维', choice).click()
  await browser.locator('.cover-wall[data-loop=true]').waitFor()
  await browser.locator('.wall-backdrop [data-blur=true]').waitFor()
  assert.match(await browser.locator('.wall-backdrop span').evaluate(el => getComputedStyle(el).filter), /blur/)
  assert.equal(await browser.getAttribute('data-look'), 'partial')
  assert.equal(await browser.locator('.browse-hero').getAttribute('data-material'), 'clear')
  await w.waitForFunction(() => {
    const stage = document.querySelector('.wall-stage')
    const strip = stage.querySelector('.browse-hero')
    const tiles = [...stage.querySelectorAll('.wall-tile')]
    return getComputedStyle(stage).flexDirection === 'row' &&
      Math.abs(strip.clientWidth / stage.clientWidth - 0.57) < 0.01 &&
      tiles.some(tile => parseFloat(tile.style.left) > 0) &&
      tiles.some(tile => tile.style.translate) && tiles.every(tile => !tile.style.rotate)
  })
  await scope.selectOption('local')
  await browser.locator('.cover-wall[data-loop=false]').waitFor()
  await w.waitForFunction(() => {
    const tiles = document.querySelectorAll('.wall-tile')
    return tiles[0]?.style.rotate === '3deg' && tiles[1]?.style.rotate === '-3deg'
  })
  await scope.selectOption('')
  await browser.locator('.cover-wall[data-loop=true]').waitFor()
  const after = await t.read()
  assert.deepEqual(after.queue.map(item => item.key), queued)
  assert.equal(after.current, before.current)
  assert.equal(after.prefs.wallSuite, 'bravais')
}

export async function coverFields(t) {
  const hints = {
    wallLook: /实墙.*留窗.*通透/, wallWindows: /12 格.*1 至 6/, wallFinite: /搜索.*歌单/,
    wallStack: /键盘/, wallWide: /收起/, wallTilt: /播放队列/, wallDirection: /自动反向/,
    wallStyle: /透明/, wallClear: /恢复/, wallLyrics: /当前行/, wallBlur: /信息缝/,
    wallBadge: /序号/, wallVignette: /海报和电台/, wallTint: /原图.*渐变/,
    wallColor: /保留/, wallTintAmount: /100%/, wallRadioHide: /不受影响/
  }
  const hint = key => t.hint(key, hints[key])
  const select = key => t.row(key).locator('select')
  const toggle = key => t.row(key).locator('input[type=checkbox]')
  const range = key => t.row(key).locator('input[type=range]')
  const tint = () => t.row('wallColor').locator('button[data-color]')
  const absent = key => t.w.locator('.pref-page [data-pref="' + key + '"]').waitFor({ state: 'detached' })
  const choose = async (key, value) => {
    await hint(key)
    await select(key).selectOption(value)
    await t.mark(key, value)
  }
  const flip = async (key, value = true) => {
    await hint(key)
    assert.equal(await toggle(key).isChecked(), !value, key)
    await toggle(key).click()
    await t.mark(key, value)
  }
  await t.open('appearance')
  await select('wallSuite').selectOption('bravais')
  await select('wallLook').waitFor()
  await absent('wallWindows')
  await choose('wallLook', 'partial')
  await hint('wallWindows')
  await range('wallWindows').press('ArrowRight')
  await t.mark('wallWindows', 4)
  await flip('wallFinite', false)
  for (const key of ['wallStack', 'wallWide', 'wallTilt']) await flip(key)
  await choose('wallDirection', 'vertical')
  await choose('wallStyle', 'hatch')
  await flip('wallClear')
  await absent('wallStyle')
  await absent('wallBlur')
  await flip('wallLyrics')
  await flip('wallBlur')
  await select('wallSuite').selectOption('poster')
  await flip('wallBadge')
  await flip('wallVignette')
  await choose('wallTint', 'custom')
  await hint('wallColor')
  await tint().click()
  const hex = t.w.getByLabel('HEX', { exact: true })
  await hex.fill('#b72563')
  await hex.press('Enter')
  await t.mark('wallColor', '#b72563')
  await hint('wallTintAmount')
  await range('wallTintAmount').press('PageUp')
  await t.mark('wallTintAmount', 34)
  await select('wallTint').selectOption('none')
  await absent('wallColor')
  await absent('wallTintAmount')
  await select('wallTint').selectOption('custom')
  assert.equal(await range('wallTintAmount').inputValue(), '34')
  await select('wallSuite').selectOption('radio')
  await flip('wallRadioHide')
  await t.close()
  await inspectCovers(t)

  // 从封面选歌切回布拉维，确认重启后设置页也回到同一布局及其联动选项。
  await t.restart()
  await t.open('appearance')
  assert.equal(await select('wallSuite').inputValue(), 'bravais')
  for (const key of ['wallLook', 'wallDirection']) await t.shown(key, await select(key).inputValue())
  await t.shown('wallWindows', Number(await range('wallWindows').inputValue()))
  for (const key of ['wallFinite', 'wallStack', 'wallWide', 'wallTilt', 'wallClear', 'wallLyrics', 'wallBlur'])
    await t.shown(key, await toggle(key).isChecked())
  await absent('wallStyle')
  await toggle('wallClear').click()
  await t.shown('wallStyle', await select('wallStyle').inputValue())
  await toggle('wallClear').click()
  await absent('wallStyle')
  await select('wallSuite').selectOption('radio')
  for (const key of ['wallRadioHide', 'wallBadge', 'wallVignette']) await t.shown(key, await toggle(key).isChecked())
  await t.shown('wallTint', await select('wallTint').inputValue())
  await t.shown('wallColor', (await tint().innerText()).trim().toLowerCase())
  await t.shown('wallTintAmount', Number(await range('wallTintAmount').inputValue()))
  await select('wallSuite').selectOption('bravais')
  await t.close()
}
