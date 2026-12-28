import assert from 'node:assert/strict'

// 把播放点定在换行前 50 ms，直接读取两层高亮，避免只验偏好快照。
export async function verifyCalibration({ ids, w, app, play, open, close, send, seek, click, state, waitForLyrics }) {
  const ruler = w.locator('.fx-track-adjust .offset-ruler')
  const row = (scope, i) => w.locator(scope + ' .lyric-scroll [aria-current=true][data-index="' + i + '"]').first().waitFor()
  const value = n => w.locator('.fx-track-adjust [aria-valuenow="' + n + '"]').waitFor()
  async function prepare(id, index) {
    await play(id)
    await open()
    await send({ type: 'toggle' })
    await waitForLyrics(s => !s.playing)
    await seek(41.95)
    await row('.playpage', index)
    await row('.fx-screen', index)
    await click('本曲校时')
    await value(index === 14 ? 100 : 0)
  }
  async function save() {
    await click('保存')
    await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  }
  await prepare(ids[0], 13)
  await ruler.press('PageUp')
  await value(100)
  await row('.fx-screen', 14)
  await row('.playpage', 13)
  assert.deepEqual((await state()).prefs.normalLyricOffsets, {})
  for (const bounds of [[1120, 780, 1.25], [1366, 768, 1], [1920, 1080, 1.5]]) {
    await app.evaluate(({ BrowserWindow }, [width, height, zoom]) => {
      const win = BrowserWindow.getAllWindows().find(item => item.webContents.getURL().endsWith('#main'))
      win.setContentSize(width, height)
      win.webContents.setZoomFactor(zoom)
    }, bounds)
    await w.waitForTimeout(350)
    const widths = await ruler.evaluate(el => [el.closest('.fx-finder'), el.parentElement, el].map(
      node => [node.clientWidth, node.scrollWidth]))
    console.log('timing layout', bounds, widths)
    assert.ok(widths[2][0] >= 60 && widths.slice(0, 2).every(([outer, inner]) => inner <= outer + 1))
  }
  await ruler.press('Control+f')
  await w.locator('.fx-finder input:focus').waitFor()
  await click('本曲校时')
  await value(100)
  await save()
  await row('.playpage', 14)
  const saved = (await state()).prefs
  assert.equal(saved.offset, 0)
  assert.deepEqual(Object.values(saved.normalLyricOffsets), [100])
  await prepare(ids[1], 13)
  await ruler.press('Shift+ArrowLeft')
  await value(-10)
  await ruler.press('Escape')
  await w.locator('.fx-finder input').waitFor()
  await close()
  assert.deepEqual((await state()).prefs.normalLyricOffsets, saved.normalLyricOffsets)
  await prepare(ids[0], 14)
  await click('重置本曲校时')
  await row('.fx-screen', 13)
  await row('.playpage', 14)
  await save()
  await row('.playpage', 13)
  assert.deepEqual((await state()).prefs.normalLyricOffsets, {})
  console.log('calibration preview, save, switch, discard and reset passed')
}
