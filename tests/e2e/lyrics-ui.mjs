import assert from 'node:assert/strict'
import { clickGlyph } from '../helpers/icon-target.mjs'
import { dragTextarea } from '../helpers/browser-ui.mjs'

// 用独立临时曲库运行 node tests/e2e/appearance.mjs --lyrics。
export async function testLyrics({ app, w, send, read, snap, click }) {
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
  await click('打开播放页')
  await click('暂停')
  await settings({ follow: 1, reduce: false })
  await seek(10.7)
  await w.waitForTimeout(1100)
  // 记录真实滚动位置，避免仅凭焦点样式或最终行号把瞬移判成平滑定位。
  const list = $('.lyric-scroll')
  const next = $('.line').nth(3).locator('.line-body').first()
  async function trackMove(action, animate = true) {
    const frames = await list.evaluateHandle(el => {
      const values = [el.scrollTop]
      let id
      function sample() {
        values.push(el.scrollTop)
        id = requestAnimationFrame(sample)
      }
      sample()
      return () => { cancelAnimationFrame(id); return values }
    })
    await action()
    await w.waitForTimeout(560)
    const values = await frames.evaluate(finish => finish())
    await frames.dispose()
    const sign = Math.sign(values.at(-1) - values[0])
    const progress = values.map(value => sign * (value - values[0]))
    const positions = new Set(progress).size
    assert.ok(progress.at(-1) > 10 && (animate ? positions >= 4 : positions === 2), JSON.stringify([...new Set(values)]))
    assert.ok(progress.every((v, i) => !i || v >= progress[i - 1] - 1), JSON.stringify(values))
    console.log('歌词定位', values[0], values.at(-1), '中间位置', positions - 2)
    return values.at(-1)
  }
  const origin = await list.evaluate(el => el.scrollTop)
  await trackMove(async () => {
    await next.dblclick()
    await at(14)
  })
  const back = await trackMove(() => seek(10.7))
  assert.ok(Math.abs(back - origin) < 2)
  // 手动定位期间保持阅读，避免采样与下一次真实按键之间的一秒自动跟随抢先代替 Home。
  // 后面的拖动和松开用例单独核验一秒定时器与回到原位的动画。
  await settings({ follow: 0 })
  await list.focus()
  const end = await trackMove(() => press('End'))
  assert.ok(end > origin + 10)
  assert.ok(await list.evaluate(el => el.classList.contains('reading')))
  const home = await trackMove(() => press('Home'))
  assert.ok(Math.abs(home - origin) < 2)
  assert.ok(await list.evaluate(el => !el.classList.contains('reading')))
  await settings({ follow: 1, reduce: true })
  assert.equal((await read()).prefs.follow, 1)
  await $('.lyric-scroll.low-motion').waitFor()
  await trackMove(() => seek(14), false)
  await seek(10.7)
  await settings({ reduce: false })
  await $('.lyric-scroll:not(.low-motion)').waitFor()
  await w.mouse.move(15, 15)
  await w.waitForTimeout(560)
  assert.equal(await row.locator('.word').count(), 5)
  const progress = () =>
    row
      .locator('.word')
      .evaluateAll((words) => words.map((el) => parseFloat(el.style.getPropertyValue('--progress'))))
  assert.deepEqual((await progress()).map(Math.round), [100, 100, 100, 50, 0])
  const effects = await row.locator('.word').evaluateAll((words) =>
    words.map((word) => {
      const style = getComputedStyle(word)
      const glyph = word.querySelector('.lyric-glyph')
      return {
        filter: style.filter,
        translate: glyph ? getComputedStyle(glyph).translate : style.translate
      }
    })
  )
  assert.equal(effects[3].filter, 'none')
  assert.ok(effects[3].translate.includes('-'))
  assert.match(effects[4].filter, /^blur\(/)
  assert.equal(effects[0].filter, 'none')
  await snap('focus')
  await next.click()
  assert.match(await next.getAttribute('data-tip'), /双击/)
  await w.mouse.move(15, 15)
  await w.waitForTimeout(600)
  await at(10.7)
  assert.equal(await list.locator('[tabindex="0"]').count(), 0)
  assert.deepEqual(await next.evaluate(el => [
    document.activeElement === el,
    Number(getComputedStyle(el).opacity) < 0.5,
    getComputedStyle(el.closest('.line').querySelector('.stamp')).opacity
  ]), [true, true, '0'])
  await list.focus()
  await press('ArrowDown')
  assert(await next.evaluate(el => document.activeElement === el && el.matches(':focus-visible')))
  await $('.follow').waitFor()
  await w.waitForTimeout(90)
  assert(await $('.lyric-return').evaluate(el => Number(getComputedStyle(el).opacity) > 0 && !el.inert))
  await press('Home')
  await w.waitForTimeout(40)
  assert(await $('.lyric-return').evaluate(el => el.inert && el.getAttribute('aria-hidden') === 'true'))
  await press('ArrowDown')
  await $('.follow').waitFor()
  assert(await next.evaluate(el => document.activeElement === el))
  await press('Enter')
  await at(14)
  await $('.follow').waitFor({ state: 'detached' })
  assert(await list.evaluate(el => document.activeElement === el))
  await seek(10.7)
  await list.focus()
  await press('End')
  assert(await $('.line-body').last().evaluate(el => document.activeElement === el))
  await press('Escape')
  assert(await list.evaluate(el => document.activeElement === el && !el.classList.contains('reading')))
  await w.waitForTimeout(1050)
  // 验证实际文字选择和指针捕获，含跨越跟随超时的情况。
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
    const box = await next.boundingBox()
    const point = { x: box.x + 10, y: box.y + box.height / 2 }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await at(10.7)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await at(14)
    await seek(10.7)
    await w.waitForTimeout(1050)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await w.waitForTimeout(800)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.equal(await w.evaluate(() => getSelection().toString()), '')
    if (await menu.isVisible()) await press('Escape')
  } finally {
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false })
    await touch.detach()
  }
  // 只在临时测试渲染进程内拦截剪贴板写入。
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
  assert.equal(await menu.getByText('复制歌词').count(), 0)
  assert.equal(await menu.locator('.lyric-status').innerText(), '逐字时间')
  for (const index of [0, 4, 2, 1]) {
    const step = menu.locator('.offset-steps button').nth(index)
    await step.hover()
    const drift = await step.evaluate(async (button) => {
      const mark = button.closest('.lyric-menu').querySelector('.menu-highlight')
      await Promise.allSettled(mark.getAnimations().map((a) => a.finished))
      const a = button.getBoundingClientRect()
      const b = mark.getBoundingClientRect()
      return Math.max(...['left', 'top', 'width', 'height'].map((edge) => Math.abs(a[edge] - b[edge])))
    })
    assert.ok(drift < 1, 'Offset button ' + index + ' drift ' + drift)
  }
  await menu.getByText('+0.5', { exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.offset === 0.5)
  const stamp = row.getByRole('button', { name: '定位到 00:07', exact: true })
  assert.equal(await stamp.innerText(), '00:07')
  assert.equal(await stamp.locator('[data-icon="seekLine"][aria-hidden="true"]').count(), 1)
  assert.ok(await stamp.evaluate(el => {
    const icon = el.querySelector('[data-icon="seekLine"]').getBoundingClientRect()
    const box = el.getBoundingClientRect()
    return icon.width === 11 && icon.height === 11 && el.scrollWidth <= el.clientWidth && icon.left >= box.left && icon.right < box.left + box.width / 2
  }))
  await w.waitForTimeout(250)
  await snap('lyric-menu')
  // 只延迟真实回包，核对打开文件到收到原文之间不会短暂显示空歌词。
  const gate = await app.evaluateHandle(({ ipcMain }) => {
    const original = ipcMain._invokeHandlers.get('command')
    const pending = Promise.withResolvers()
    ipcMain.removeHandler('command')
    ipcMain.handle('command', async (event, command) => {
      const value = await original(event, command)
      if (command?.type === 'lyricText') await pending.promise
      return value
    })
    return () => {
      ipcMain.removeHandler('command')
      ipcMain.handle('command', original)
      pending.resolve()
    }
  })
  const source = $('.lyricFile textarea')
  try {
    await menu.getByText('查看歌词文件').click()
    await $('.lyricFile [role=status]').filter({ hasText: '正在加载歌词' }).waitFor()
    assert.equal(await source.count(), 0)
  } finally {
    await gate.evaluate(release => release())
    await gate.dispose()
  }
  assert.match(await source.inputValue(), /<1150,900>晚风/)
  assert.equal(await $('.lyricFile button').filter({ hasText: '复制' }).count(), 0)
  await source.evaluate(el => Promise.allSettled(el.closest('.dialog').getAnimations().map(a => a.finished)))
  await source.scrollIntoViewIfNeeded()
  const viewerTop = (await source.boundingBox()).y
  for (const delta of [-98, 98]) {
    const change = await dragTextarea(w, source, delta)
    assert.ok(Math.abs(change - delta) < 2, 'file viewer grip should follow the pointer')
    assert.ok(Math.abs((await source.boundingBox()).y - viewerTop) < 2, 'file viewer should keep its top edge')
  }
  await source.press('Control+a')
  assert(await source.evaluate((el) => el.selectionEnd === el.value.length))
  await press('Escape')
  await rightClick()
  await menu.getByText('定位到此句', { exact: false }).click()
  await at(7.5)
  assert.equal((await read()).playing, false)
  await menu.waitFor({ state: 'hidden' })
  await stamp.hover()
  await w.waitForFunction(() => Number(getComputedStyle(document.querySelector('.line.now .stamp')).opacity) > 0.98)
  await snap('lyric-jump')
  await seek(7.8)
  await clickGlyph(w, stamp)
  await at(7.5)
  await seek(7.8)
  await stamp.press('Enter')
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
  const originalAlign = (await read()).prefs.lyricAlign
  for (const lyricAlign of ['left', 'right', originalAlign]) {
    await settings({ lyricAlign })
    await w.waitForFunction((side) => getComputedStyle(document.querySelector('.lyric-scroll')).textAlign === side, lyricAlign)
  }
  await click('歌词选项')
  assert.equal(await $('.lyric-availability .lyric-status').innerText(), '逐行时间 · 模拟逐字中')
  await $('.popup-menu').getByText('繁体歌词').click()
  await w.waitForFunction(() =>
    document.querySelector('.line.now .line-body > div')?.textContent.includes('雲')
  )
  const secondary = (key) => row.locator('p[data-track="' + key + '"]')
  assert.equal(await secondary('sub').textContent(), '云影随风')
  const toggle = (title) => $('.popup-menu').getByText(title, { exact: true }).click()
  await w.evaluate(() => {
    const body = document.querySelector('.line.now .line-body')
    window.scriptChanges = []
    window.scriptObserver = new MutationObserver(() => {
      const text = body.querySelector('div')?.textContent
      if (text && !text.includes('雲')) window.scriptChanges.push(text)
    })
    window.scriptObserver.observe(body, { childList: true, subtree: true, characterData: true })
  })
  await toggle('罗马音')
  await secondary('roman').waitFor()
  assert.deepEqual(await w.evaluate(() => {
    window.scriptObserver.disconnect()
    return window.scriptChanges
  }), [], 'annotation refresh temporarily reverted the main lyric')
  await w.waitForFunction(() =>
    document.querySelector('.line.now .line-body > div')?.textContent.includes('雲')
  )
  assert.equal(await secondary('roman').textContent(), 'yun de ying zi')
  assert.equal(await secondary('sub').textContent(), '云影随风')
  await settings({ lyricReadingFirst: true })
  const primary = row.locator('.line-body > div')
  await row.locator('div[data-track="roman"]').waitFor()
  assert.equal(await primary.textContent(), 'yun de ying zi')
  assert.match(await secondary('text').textContent(), /雲/)
  assert.equal(await $('.lyric-availability .lyric-status').innerText(), '逐行时间')
  await settings({ lyricHideOriginal: true })
  await secondary('text').waitFor({ state: 'detached' })
  assert.equal(await secondary('sub').textContent(), '云影随风')
  assert.equal(await $('.line').nth(2).locator('div[data-track=text]').count(), 1)
  await settings({ lyricReadingFirst: false, lyricHideOriginal: false })
  await secondary('roman').waitFor()
  const converted = (await read()).lines.find((l) => l.time === 8)
  assert.equal(converted.words.map((w) => w.text).join(''), converted.text)
  assert.match(converted.text, /風/)
  await toggle('翻译')
  await secondary('sub').waitFor({ state: 'hidden' })
  assert.equal(await secondary('roman').textContent(), 'yun de ying zi')
  assert.equal((await read()).prefs.traditionalLyric, true)
  await toggle('罗马音')
  await secondary('roman').waitFor({ state: 'hidden' })
  await toggle('翻译')
  await secondary('sub').waitFor()
  await w.waitForFunction(() =>
    document.querySelector('.line.now .line-body > div')?.textContent.includes('雲')
  )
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
  // 播放到 Wi 的一半时，较宽的 W 应尚未完成。
  await seek(42)
  await row.locator('.lyric-token').waitFor()
  const [wide, narrow] = await progress()
  assert.ok(wide > 50 && wide < 100 && narrow === 0)
  await seek(45)
  await click('歌词选项')
  await $('.popup-menu').getByText('罗马音').click()
  await secondary('roman').waitFor({ timeout: 15000 })
  // 生成的读音沿用 spacedRomaji 的音拍间距。
  assert.equal((await secondary('roman').innerText()).toLowerCase(), 'ha ru no so ra')
  await press('Escape')
  const startReading = performance.now()
  await settings({ furigana: true })
  await row.locator('.lyric-ruby rt').first().waitFor()
  console.log('主词注音显示耗时', Math.round(performance.now() - startReading), 'ms')
  await w.waitForTimeout(600)
  assert.equal(await secondary('sub').innerText(), '春日的天空')
  assert(await row.evaluate(el => {
    const box = el.closest('.lyric-scroll').getBoundingClientRect()
    const top = el.querySelector('rt').getBoundingClientRect().top
    const sub = el.querySelector('[data-track="sub"]').getBoundingClientRect()
    return box.top < top && top < sub.top && sub.bottom < box.bottom
  }))
  await snap('lyric-readings')
  await settings({ furigana: false })
  await click('下一首')
  await $('.lyric-unsynced').waitFor()
  assert.equal(await $('.line.now').count(), 0)
  assert.equal(await $('.stamp').count(), 0)
  await $('.line').first().click({ button: 'right' })
  await menu.waitFor()
  assert.equal(await menu.getByText('定位到此句').count(), 0)
  assert.equal(await menu.locator('.lyric-status').innerText(), '未同步')
  console.log(
    'PASS word timing, no text selection, drag, follow, Ctrl+C, context menu, offset, seek, subtitles and unsynced lyrics'
  )
}
