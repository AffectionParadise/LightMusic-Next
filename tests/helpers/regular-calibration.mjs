import assert from 'node:assert/strict'

async function reverseTiming(w) {
  const bar = w.locator('.fx-finder')
  const clock = bar.locator('.fx-track-clock')
  const field = bar.locator('input')
  // 双栏变单栏后，模拟用户将工具栏停在预览和参数之间，检查按下到松开期间的命中。
  await bar.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const snap = () => bar.evaluate(el => {
    const buttons = ['.fx-track-clock', '.fx-return'].map(s => el.querySelector(s).getBoundingClientRect())
    return [el.clientHeight, ...buttons.flatMap(r => [r.x, r.y, r.width])]
  })
  const before = await snap()
  assert.ok(before.at(-1) > 0)
  const aligned = async () => {
    const after = await snap()
    assert.ok(after.every((n, i) => Math.abs(n - before[i]) < 1), JSON.stringify({ before, after }))
  }
  // 首次退出后按同一坐标反向，既验证按钮命中，也能发现绝对定位的退场层遮住新控件。
  await w.keyboard.press('Escape')
  await bar.locator('.fx-track-clock:focus').waitFor()
  await aligned()
  const box = await clock.boundingBox()
  for (let i = 0; i < 3; i++) {
    await w.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await w.waitForTimeout(45)
    await aligned()
    assert.equal(await clock.getAttribute('aria-expanded'), String(i % 2 === 0))
  }
  await bar.locator('.offset-ruler:focus').waitFor()
  await w.keyboard.press('Control+f')
  await bar.locator('input:focus').waitFor()
  await bar.locator('[inert]').waitFor({ state: 'detached' })
  await aligned()
  assert.ok(await field.evaluate(el => el === document.activeElement))
  await clock.click()
  await bar.locator('.offset-ruler:focus').waitFor()
  await bar.locator('[inert]').waitFor({ state: 'detached' })
  await aligned()
}

// 把播放点定在换行前 50 ms，直接读取两层高亮，避免只验偏好快照。
export async function verifyCalibration({ ids, w, app, play, open, close, send, seek, click, state, waitForLyrics }) {
  const ruler = w.locator('.fx-track-adjust .offset-ruler')
  async function row(scope, i) {
    const target = w.locator(scope + ' .lyric-scroll [aria-current=true][data-index="' + i + '"]').first()
    if (scope !== '.playpage' || !await w.locator('.fx-workspace').count()) return target.waitFor()
    // 不透明面板完全遮住阅读器时只保留时钟和排版。预览及面板关闭后的原文仍须实际可见。
    await target.waitFor({ state: 'attached' })
    if (await target.isVisible()) return
    assert.ok(await target.evaluate(el => {
      const view = el.closest('.lyric-scroll[data-covered]')
      const dialog = document.querySelector('.fx-workspace')?.closest('.dialog')
      if (!view || !dialog || !el.offsetHeight || getComputedStyle(dialog).opacity !== '1') return false
      const rect = view.getBoundingClientRect()
      const panel = dialog.getBoundingClientRect()
      return panel.top <= rect.top + 1 && panel.bottom >= rect.bottom - 1 &&
        panel.left < rect.left + rect.width / 2 && panel.right > rect.left + rect.width / 2
    }), '背景歌词只有被编辑器覆盖时才能暂停绘制')
  }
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
  for (const bounds of [[1120, 780, 1.25], [1366, 768, 1], [1100, 760, 2], [1920, 1080, 1.5]]) {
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
    await reverseTiming(w)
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
