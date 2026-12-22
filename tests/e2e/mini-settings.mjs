import assert from 'node:assert/strict'

export async function testEmptyMiniSettings({ w, click }) {
  await click('设置')
  await w.locator('.pref-grid nav [data-page="mini"]').click()
  const sample = w.locator('.mini-sample')
  await sample.getByText('选择一首歌曲').waitFor()
  await sample.locator('.mini-transport .play [data-icon="playSolid"]').waitFor()
  assert.equal(await sample.locator('.heart-button [data-icon]').getAttribute('data-icon'), 'favorite')
  assert.equal(await sample.locator('.song strong').textContent(), 'LightMusic')
  await w.waitForFunction(() => document.querySelector('.mini-sample img')?.naturalWidth > 0)
  const search = w.locator('.pref-search input')
  await search.fill('在更多操作中显示曲谱')
  assert.equal(await w.locator('.pref-results small').innerText(), '外观 / 控制按钮')
  await search.press('Enter')
  await w.locator('.pref-page[data-page="appearance"] [data-pref="showSheetButton"]').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.pref-page').waitFor({ state: 'hidden' })
}

export async function testMiniSettings({ app, w, send, read, snap, click }) {
  await click('暂停')
  await send({ type: 'settings', patch: { reduce: true, showSeekButtons: true, showSheetButton: true } })
  await send({ type: 'seek', session: (await read()).session, time: 18.6 })
  await click('设置')
  const tab = (key) => w.locator('.pref-grid nav [data-page="' + key + '"]').click()
  const page = w.locator('.pref-page')
  const field = (key) => page.locator('[data-pref="' + key + '"]')
  const wait = (key, value) =>
    w.waitForFunction(
      async ([key, value]) => (await window.light.initial()).prefs[key] === value,
      [key, value]
    )
  const press = async (key, code, value) => {
    await field(key).locator('input[type=range]').press(code)
    await wait(key, value)
    // The main process applies the preference before React paints the matching frame.
    await w.waitForFunction(
      ([key, value]) =>
        document.querySelector('[data-pref="' + key + '"] input[type=range]')?.valueAsNumber === value,
      [key, key === 'miniPosition' ? value / 10 : value]
    )
  }
  const jump = async (i) => {
    await w.locator('.pref-anchors button').nth(i).click()
    await w.mouse.move(20, 24)
    await w.waitForTimeout(300)
  }
  await tab('appearance')
  for (const key of ['showSeekButtons', 'showSheetButton'])
    assert.ok(await field(key).locator('input').isChecked())
  await tab('mini')
  for (const key of ['showSeekButtons', 'showSheetButton']) assert.equal(await field(key).count(), 0)
  await page.locator('.mini-lyric').waitFor()
  await jump(0)
  await w.locator('.toast').waitFor({ state: 'hidden' })
  await page.locator('.mini-sample canvas[data-art]').waitFor()
  await snap('mini-settings')
  if (process.platform === 'win32') {
    await field('miniCompatibility').locator('input').click()
    await wait('miniCompatibility', true)
  }
  const player = page.locator('.mini-sample')
  assert.equal(await player.evaluate(el => getComputedStyle(el).borderRadius), '20px')
  const state = await read()
  const id = state.queue.find((entry) => entry.key === state.current).id
  const liked = state.lists.find((list) => list.id === 'liked').ids.includes(id)
  for (const selected of [!liked, liked]) {
    await send({ type: 'like', ids: [id] })
    const icon = selected ? 'favorited' : 'favorite'
    await player.locator('.heart-button [data-icon="' + icon + '"]').waitFor({ state: 'attached' })
  }
  assert.deepEqual(
    await player.locator('.mini-transport [data-icon]').evaluateAll((nodes) => nodes.map((n) => n.dataset.icon)),
    ['previousSolid', 'playSolid', 'nextSolid']
  )
  for (const width of [340, 400, 460, 540, 640]) {
    await page
      .locator('.mini-presets button')
      .filter({ hasText: String(width) })
      .click()
    await wait('miniWidth', width)
    await w.waitForFunction((width) => document.querySelector('.mini-sample').offsetWidth === width, width)
    assert.equal(await player.locator('.mini-expand').isVisible(), width >= 426)
    assert.equal(await player.locator('.heart-button').isVisible(), width >= 500)
    assert.ok(await player.locator('.mini-strip').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await field('miniLyric').locator('input').click()
  await page.locator('.mini-lyric').waitFor({ state: 'detached' })
  assert.equal(await field('miniLyricSize').count(), 0)
  await field('miniLyric').locator('input').click()
  await press('miniLyricSize', 'End', 18)
  assert.equal(await page.locator('.mini-lyric').evaluate((el) => getComputedStyle(el).fontSize), '18px')
  assert.equal(await field('miniPosition').count(), 0)
  await field('miniEdge').locator('[aria-pressed=true]').press('ArrowRight')
  await wait('miniEdge', 'top')
  await press('miniPosition', 'End', 1000)
  assert.equal(await page.locator('.mini-screen div').evaluate((el) => el.style.left), '100%')
  await field('miniEdge').getByRole('button', { name: '右侧' }).click()
  await press('miniPosition', 'Home', 0)
  await press('miniPosition', 'ArrowRight', 1)
  await field('miniPosition')
    .locator('input[type=range]')
    .dblclick({ position: { x: 25, y: 9 } })
  await wait('miniPosition', 500)
  await press('miniHideDelay', 'ArrowRight', 550)
  await press('miniPeekSize', 'ArrowRight', 11)
  await jump(1)
  await snap('mini-dock-settings')
  await field('miniHide').locator('input').click()
  await field('miniPeekSize').waitFor({ state: 'detached' })
  await press('miniVolumeStep', 'Home', 0)
  await press('miniQueueRows', 'End', 8)
  await w.getByRole('button', { name: '恢复本页默认值', exact: true }).click()
  await w.getByRole('button', { name: '确认恢复', exact: true }).click()
  await wait('miniWidth', 460)
  const p = (await read()).prefs
  assert.equal(p.miniCompatibility, false)
  assert.equal(p.showSeekButtons && p.showSheetButton, true)
  assert.deepEqual(
    [p.miniEdge, p.miniLyricSize, p.miniHide, p.miniVolumeStep, p.miniQueueRows],
    ['free', 12, true, 5, 5]
  )
  await send({
    type: 'settings',
    patch: { theme: 'day', language: 'en', miniWidth: 640, miniEdge: 'left' }
  })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await jump(0)
  await snap('mini-settings-small')
  assert.ok(await page.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await jump(1)
  await snap('mini-settings-dock-small')
  assert.ok(
    await field('miniEdge')
      .locator('.segments button')
      .evaluateAll((buttons) => buttons.every((el) => el.scrollWidth <= el.clientWidth + 1))
  )
  await w.keyboard.press('Escape')
  await send({
    type: 'settings',
    patch: { miniHide: false, miniVolumeStep: 0, miniLyricSize: 16, mute: true }
  })
  const windowReady = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await windowReady
  mini.setDefaultTimeout(4500)
  await mini.locator('.mini-strip').waitFor()
  assert.equal(await mini.locator('.mini-lyric').evaluate((el) => getComputedStyle(el).fontSize), '16px')
  assert.ok(await mini.locator('.heart-button').isVisible())
  const wheel = () => mini.locator('.mini-strip').dispatchEvent('wheel', { deltaY: 120 })
  const start = (await read()).prefs.volume
  await wheel()
  await mini.evaluate(() => window.light.initial())
  assert.equal((await read()).prefs.mute, true)
  assert.equal((await read()).prefs.volume, start)
  await send({ type: 'settings', patch: { miniVolumeStep: 8, miniWidth: 340 } })
  await mini.locator('.mini-expand').waitFor({ state: 'hidden' })
  await wheel()
  await wait('volume', Math.round(start * 100 - 8) / 100)
  assert.equal((await read()).prefs.mute, false)
  console.log('PASS mini preferences, preview, docking, width presets, reset and live player wheel')
}
