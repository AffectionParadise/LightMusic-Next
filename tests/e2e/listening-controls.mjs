import assert from 'node:assert/strict'
import { checkFieldInsets } from '../helpers/browser-ui.mjs'
export async function testListeningControls({ w, click, read, send, snap }) {
  const check = async (assertion) => {
    const start = Date.now()
    while (true) {
      const s = await read()
      try {
        assertion(s)
        return
      } catch (e) {
        if (Date.now() - start > 4500) throw e
      }
      await w.waitForTimeout(70)
    }
  }
  const enter = async (field, value) => {
    await field.fill(value)
    await field.press('Enter')
  }
  const menu = async (name) => {
    await w.locator('.dock-card .track-more').click()
    await w.getByRole('menuitem', { name }).click()
  }
  try {
    await menu('歌曲信息')
    const readout = w.locator('.track-info .exact-readout')
    const exact = w.locator('.track-info .exact-value input')
    const rail = w.locator('.track-info .lm-slider')
    assert.equal(await exact.count(), 0)
    await readout.hover()
    await w.waitForTimeout(300)
    const bounds = await rail.boundingBox()
    await readout.click()
    assert.ok(await exact.evaluate((el) => el === document.activeElement))
    await w.waitForTimeout(220)
    assert.deepEqual(await rail.boundingBox(), bounds)
    await snap('exact-edit')
    assert.equal(await w.locator('.exact-value[data-editing][data-tip]').count(), 0)
    await exact.click()
    assert.equal(await exact.count(), 0)
    await readout.press('Enter')
    await enter(exact, '1.24')
    await check((s) => assert.equal(s.prefs.offset, 1.2))
    await w.waitForFunction(
      () => document.querySelector('.track-info .exact-readout').textContent === '1.2 s'
    )
    await readout.press('Space')
    await exact.fill('4')
    await exact.press('Escape')
    assert.equal(await exact.count(), 0)
    assert.ok(await readout.evaluate((el) => el === document.activeElement))
    assert.equal(await readout.textContent(), '1.2 s')
    await readout.click()
    await exact.fill('')
    await exact.press('Tab')
    assert.equal(await readout.textContent(), '1.2 s')
    assert.ok(!(await readout.evaluate((el) => el === document.activeElement)))
    await w.waitForTimeout(360)
    await snap('exact')
    const art = w.locator('.track-info [aria-label^="查看封面"]')
    await art.click()
    await w.locator('.photo-view').waitFor()
    await w.locator('.photo-view .lucide-zoom-in').waitFor()
    await w.locator('.photo-view .lucide-zoom-out').waitFor()
    await click('放大图片')
    await click('向右旋转')
    await click('适应窗口')
    await w.waitForTimeout(360)
    await snap('art')
    await w.keyboard.press('Escape')
    await w.locator('.photo-view').waitFor({ state: 'hidden' })
    await art.waitFor()
    await w.keyboard.press('Escape')
    await w.locator('.track-info').waitFor({ state: 'hidden' })
    await w.locator('.volume:visible').first().hover()
    const volumeRail = w.locator('.volume input[type=range]:visible').first()
    await volumeRail.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((animation) => animation.finished))
    })
    assert.ok(
      await volumeRail.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return [0.2, 0.5, 0.8].every(
          (x) => document.elementFromPoint(box.left + box.width * x, box.top + box.height / 2) === el
        )
      }),
      'The percentage must leave the volume rail clickable'
    )
    const vol = w.locator('.volume .exact-value input:visible').first()
    await w.locator('.volume .exact-readout:visible').first().click()
    await enter(vol, '37')
    await check((s) => assert.equal(s.prefs.volume, 0.37))
    await w.locator('.progress .exact-readout:visible').first().click()
    const position = w.locator('.progress .exact-value input:visible').first()
    await position.fill('28.25')
    await w.waitForTimeout(320)
    assert.equal(await position.inputValue(), '28.25')
    await position.press('Enter')
    await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 28)
    await menu('定时停止')
    await w.locator('.sleep-card').waitFor()
    await w.waitForTimeout(360)
    await snap('timer')
    await click('指定时刻')
    const clock = w.getByRole('group', { name: '停止时刻' })
    await clock.getByLabel('小时').selectOption('23')
    await clock.getByLabel('分钟').selectOption('17')
    await click('开始计时')
    await check((s) => {
      assert.equal(new Date(s.tools.timer).getHours(), 23)
      assert.equal(new Date(s.tools.timer).getMinutes(), 17)
    })
    await click('取消定时')
    await click('倒计时')
    await click('15')
    await click('开始计时')
    await click('+5 分钟')
    await check((s) => assert.ok(Math.abs(s.tools.timer - Date.now() - 1200000) < 5000))
    await click('取消定时')
    await click('按曲数')
    await click('开始计时')
    await check((s) => assert.equal(s.tools.remainingTracks, 1))
    await w.keyboard.press('Escape')
    const first = await read()
    await w.locator('.progress .exact-readout:visible').first().click()
    await position.fill('45')
    await send({ type: 'next' })
    await check((s) => assert.notEqual(s.session, first.session))
    await position.waitFor({ state: 'detached' })
    await check((s) =>
      assert.ok(s.playing && s.duration > 0 && s.tools.remainingTracks === 1 && !s.nextKey)
    )
    assert.ok((await w.locator('#audio-system').getAttribute('data-clock')) < 45)
    const second = await read()
    await send({ type: 'seek', session: second.session, time: second.duration - 1.2 })
    await check((s) => {
      assert.equal(s.playing, false)
      assert.equal(s.tools.remainingTracks, undefined)
      assert.equal(s.session, second.session)
    })
    await send({ type: 'next' })
    await check((s) => assert.ok(s.playing))
    await send({
      type: 'playbackTools',
      action: 'sleep',
      session: (await read()).session,
      label: 'at',
      value: Date.now() + 1500
    })
    await check((s) => assert.ok(s.tools.timer))
    await check((s) => assert.ok(!s.playing && !s.tools.timer))
    await send({ type: 'settings', patch: { language: 'en' } })
    await w.locator('.dock-card .track-more').click()
    await w.getByRole('menuitem', { name: 'Sleep timer' }).click()
    await w.getByRole('dialog', { name: 'Sleep timer' }).waitFor()
    await click('At time')
    await w.waitForTimeout(350)
    await snap('timer-en')
    const fields = w.getByRole('group', { name: 'Stop at' }).getByRole('combobox')
    assert.equal(await fields.count(), 2)
    await checkFieldInsets(w, '定时关闭')
    assert.ok(
      await fields.evaluateAll((els) =>
        els.every((el) =>
          getComputedStyle(el).appearance === 'base-select' &&
          getComputedStyle(el).whiteSpace === 'nowrap' &&
          el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1
        )
      ),
      'Hours and minutes must fit on one line next to the chevrons'
    )
    await fields.last().click()
    await w.locator('.time-field select:open').waitFor()
    await w.keyboard.press('Escape')
    assert.ok(await fields.last().evaluate((el) => document.activeElement === el))
    assert.ok(await w.locator('.sleep-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await w.keyboard.press('Escape')
    console.log(
      'PASS artwork viewer, exact offset, playback position, volume, timed pause, extend, skip and natural end'
    )
  } catch (error) {
    await snap('control-failure')
    throw error
  }
}
