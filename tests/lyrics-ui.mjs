import assert from 'node:assert/strict'

// Run with node tests/appearance.mjs --lyrics and an isolated temporary library.
export async function testLyrics({ w, send, read, snap, click }) {
  const $ = (selector) => w.locator(selector)
  const press = (key) => w.keyboard.press(key)
  const row = $('.line.now'),
    menu = $('.lyric-menu')
  const rightClick = async () => {
    await row.click({ button: 'right' })
    await menu.waitFor()
  }
  const settings = (patch) => send({ type: 'settings', patch })
  const { session } = await read()
  const at = (time) =>
    w.waitForFunction(
      (t) => Math.abs(Number(document.querySelector('#audio-system').dataset.clock) - t) < 0.02,
      time
    )
  const seek = async (time) => {
    await send({ type: 'seek', time, session })
    await at(time)
  }
  await click('Now playing')
  await click('暂停')
  await settings({ follow: 1 })
  await seek(10.7)
  await w.waitForTimeout(1100)
  assert.equal(await row.locator('.word').count(), 5)
  const progress = () =>
    row
      .locator('.word')
      .evaluateAll((words) => words.map((el) => parseFloat(el.style.getPropertyValue('--progress'))))
  assert.deepEqual((await progress()).map(Math.round), [100, 100, 100, 50, 0])
  // Exercise actual text selection and pointer capture, even across a follow timeout.
  const rect = await row.locator('.line-body').boundingBox()
  const x = rect.x + 12,
    y = rect.y + rect.height / 2
  await w.mouse.move(x, y)
  await w.mouse.down()
  await w.waitForTimeout(600)
  await w.mouse.move(x + 150, y, { steps: 8 })
  assert.equal(await w.evaluate(() => getSelection().toString()), '')
  const top = () => $('.lyric-scroll').evaluate((el) => el.scrollTop)
  const before = await top()
  await w.mouse.move(x + 150, y - 75, { steps: 8 })
  await w.waitForTimeout(1200)
  assert.ok((await top()) > before + 60)
  assert.ok(await $('.follow').isVisible())
  await w.mouse.up()
  assert.equal(await w.evaluate(() => getSelection().toString()), '')
  await at(10.7)
  await $('.follow').waitFor({ state: 'hidden' })
  await w.waitForTimeout(1050)
  assert.ok(Math.abs((await top()) - before) < 2)
  const touch = await w.context().newCDPSession(w)
  try {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await w.waitForTimeout(800)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.equal(await w.evaluate(() => getSelection().toString()), '')
    if (await menu.isVisible()) await press('Escape')
  } finally {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false })
    await touch.detach()
  }
  // Intercept clipboard writes only inside the temporary test renderer.
  await w.evaluate(() =>
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async (text) => {
        window.copied = text
      }
    })
  )
  await row.click()
  await press('Control+c')
  assert.equal(await w.evaluate(() => window.copied), '等到晚风寄来一封信')
  await rightClick()
  await menu.getByText('+0.5', { exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.offset === 0.5)
  assert.equal(await row.locator('.stamp').innerText(), '00:07')
  await w.waitForTimeout(250)
  await snap('lyric-menu')
  await menu.getByText('查看歌词文件').click()
  assert.match(await $('.lyricFile pre').innerText(), /<1150,900>晚风/)
  await press('Escape')
  await rightClick()
  await menu.getByText('定位到此句', { exact: false }).click()
  await at(7.5)
  assert.equal((await read()).playing, false)
  await settings({ offset: 0, simulateLyrics: false })
  await seek(9.6)
  assert.equal(await row.locator('.word').count(), 5)
  await seek(4.6)
  await w.waitForFunction(() => document.querySelector('.line.now').textContent.includes('云的影子'))
  assert.equal(await row.locator('.word').count(), 0)
  await settings({ simulateLyrics: true })
  await row.locator('.word').first().waitFor()
  await click('歌词选项')
  await $('.popup-menu').getByText('繁体歌词').click()
  await row.locator('p').waitFor()
  assert.match(await row.locator('p').innerText(), /雲/)
  assert.match(await row.locator('.line-body > div').innerText(), /云/)
  await press('Escape')
  await w.mouse.move(12, 10)
  await w.waitForTimeout(600)
  await snap('lyric-traditional')
  await settings({ wordByWord: false })
  await row.locator('.word').first().waitFor({ state: 'hidden' })
  await settings({ wordByWord: true, traditionalLyric: false })
  await seek(9.7)
  await w.waitForTimeout(1050)
  await $('.line').nth(3).dblclick()
  await at(14)
  assert.equal(await w.evaluate(() => getSelection().toString()), '')
  // Halfway through "Wi", the wider W should still be in progress.
  await seek(42)
  await row.locator('.lyric-token').waitFor()
  const [wide, narrow] = await progress()
  assert.ok(wide > 50 && wide < 100 && narrow === 0)
  await seek(45)
  await click('歌词选项')
  await $('.popup-menu').getByText('罗马音').click()
  await row.locator('p').waitFor({ timeout: 15000 })
  assert.match(await row.locator('p').innerText(), /haru\s*no\s*sora/i)
  await press('Escape')
  await click('下一首')
  await $('.lyric-unsynced').waitFor()
  assert.equal(await $('.line.now').count(), 0)
  assert.equal(await $('.stamp').count(), 0)
  await $('.line').first().click({ button: 'right' })
  await menu.waitFor()
  assert.equal(await menu.getByText('定位到此句').count(), 0)
  console.log(
    'PASS word timing, no text selection, drag, follow, Ctrl+C, context menu, offset, seek, subtitles and unsynced lyrics'
  )
}
