import { checkSurface } from './dialog-surfaces.mjs'
import assert from 'node:assert/strict'
import { checkControls } from '../helpers/browser-ui.mjs'
import { testDesktopLyrics } from './desktop-lyrics.mjs'
import { answerPrompt } from '../helpers/decision.mjs'

export async function testDesktop({ app, w, send, read, snap, click }) {
  const set = (patch) => send({ type: 'settings', patch })
  const bounds = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith('#desktop'))
        .getBounds()
    )
  await click('暂停')
  await set({
    deskMode: 'next',
    deskBackground: 'soft',
    deskSize: 42,
    deskTitle: true,
    deskSimulate: true,
    deskShade: 80
  })
  await send({ type: 'seek', session: (await read()).session, time: 10.75 })
  const upcoming = app.waitForEvent('window')
  await send({ type: 'desktop' })
  const desk = await upcoming
  const errors = []
  desk.on('pageerror', (e) => errors.push(e.message))
  desk.setDefaultTimeout(6000)
  const $ = (sel) => desk.locator(sel)
  await $('.desk-view .word').first().waitFor()
  const wait = (ms = 320) => desk.waitForTimeout(ms)
  await wait()
  const row = $('.desk-lines > .desktop-line').first()
  const progress = () =>
    row.evaluate((el) =>
      [...el.querySelectorAll('.word')].map((word) => parseFloat(word.style.getPropertyValue('--progress')))
    )
  const p = await progress()
  assert.ok(p.some((value) => value > 0 && value < 100))
  assert.equal(await row.evaluate((el) => getComputedStyle(el).userSelect), 'none')
  assert.match(await $('.desk-sub').textContent(), /星光/)
  await snap('desktop-follow', desk)
  await wait()
  assert.deepEqual(await progress(), p)
  const actualY = async () => (await bounds()).y + (await row.boundingBox()).y
  const originalY = await actualY()
  await $('.desk-reading').hover()
  await $('.desktop.editing').waitFor()
  await $('.desk-playback .play [data-icon="playSolid"]').waitFor()
  await checkControls(desk, 'desktop lyrics')
  await $('.desk-playback [data-icon="previousSolid"]').waitFor()
  await $('.desk-playback [data-icon="nextSolid"]').waitFor()
  await $('.desk-reset-size').hover()
  assert.equal(await $('.desk-reset-size').innerText(), '42')
  const frames = await desk.evaluateHandle(() => {
    const samples = []
    let id
    function tick() {
      const panel = document.querySelector('.desk-choices')
      const y = selector => screenY + document.querySelector(selector).getBoundingClientRect().top
      samples.push({
        bar: y('.desk-bar'), text: y('.desktop-line'),
        opacity: panel ? Number(getComputedStyle(panel).opacity) : 0,
        height: panel?.clientHeight, content: panel?.scrollHeight
      })
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => { cancelAnimationFrame(id); return samples }
  })
  const opening = await app.evaluateHandle(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#desktop'))
    const heights = [win.getBounds().height]
    const sample = () => heights.push(win.getBounds().height)
    win.on('resize', sample)
    return () => {
      win.off('resize', sample)
      return heights
    }
  })
  await desk.locator('[data-tip*="显示选项"]').click()
  await $('.desk-choices').waitFor()
  // 扩展原生点击区域时 Chromium 会报告无位移的指针离开。用键盘接管后再测量布局，
  // 避免截图和跨进程读数占用离开宽限期。纯鼠标退出和失焦由窗口悬停回归单独检查。
  await desk.keyboard.press('Tab')
  await desk.waitForFunction(() =>
    document.hasFocus() && !!document.querySelector('.desktop.editing :focus-visible')
  )
  await checkSurface(desk, '.desk-bar')
  await checkSurface(desk, '.desk-choices')
  await wait()
  assert.ok(Math.abs(originalY - (await actualY())) <= 2, 'opening toolbar must preserve screen baseline')
  const heights = await opening.evaluate((finish) => finish())
  await opening.dispose()
  const samples = await frames.evaluate(finish => finish())
  await frames.dispose()
  if (process.platform === 'win32' || process.platform === 'linux') {
    assert.ok(heights.every(h => h === heights[0]), JSON.stringify(heights))
    for (const item of samples) {
      assert.ok(Math.abs(item.text - samples[0].text) <= 1 && Math.abs(item.bar - samples[0].bar) <= 1, JSON.stringify(item))
      if (item.opacity) assert.ok(item.content <= item.height + 1, JSON.stringify(item))
    }
    assert.ok(samples.some(item => item.opacity > 0 && item.opacity < 1), '显示选项缺少过渡帧')
    assert.equal(samples.at(-1).opacity, 1)
  } else {
    assert.ok(heights.some((h) => h > heights[0] + 2 && h < heights.at(-1) - 2), JSON.stringify(heights))
  }
  const panel = await $('.desk-choices').boundingBox()
  const bar = await $('.desk-bar').boundingBox()
  const lyric = await row.boundingBox()
  assert.ok(panel.y >= 0 && panel.y + panel.height <= bar.y && bar.y + bar.height <= lyric.y)
  const choices = await $('.desk-choices').evaluate((panel) => {
    const rows = [...panel.querySelectorAll(':scope > .desk-choice .segments')].map((el) =>
      el.getBoundingClientRect()
    )
    return {
      count: rows.length,
      items: panel.childElementCount,
      gaps: rows.slice(1).map((rect, i) => rect.top - rows[i].bottom),
      clipped: panel.scrollHeight - panel.clientHeight,
      overflow: panel.scrollWidth - panel.clientWidth
    }
  })
  assert.equal(choices.count, 3)
  assert.equal(choices.items, choices.count, '显示选项只保留布局、对齐和背景')
  assert.ok(choices.gaps.every((gap) => gap >= 3), JSON.stringify(choices))
  assert.ok(choices.overflow <= 1, JSON.stringify(choices))
  assert.ok(choices.clipped <= 1, JSON.stringify(choices))
  await snap('desktop-edit', desk)
  await desk.keyboard.press('Escape')
  await $('.desk-choices').waitFor({ state: 'detached' })
  await wait()
  const before = await bounds()
  const rect = await $('.desk-reading').boundingBox()
  const x = rect.width / 2,
    y = rect.y + rect.height / 2
  await desk.mouse.move(x, y)
  await desk.keyboard.down('Shift')
  await desk.mouse.down()
  await desk.mouse.move(x - 50, y - 20)
  await desk.mouse.up()
  await desk.keyboard.up('Shift')
  await wait()
  const after = await bounds()
  assert.ok(
    after.x < before.x && Math.abs(after.y - before.y) <= 1,
    'Shift drag must only move horizontally'
  )
  const edge = await $('[data-edge=right]').boundingBox()
  await desk.mouse.move(edge.x + edge.width / 2, y)
  await desk.mouse.down()
  await desk.mouse.move(edge.x - 60, y)
  await desk.mouse.up()
  await wait()
  assert.ok((await bounds()).width < after.width, 'resize via right handle')
  // 松开边缘拖柄时指针可能已在新窗口之外。重新从阅读区进入后，再操作锁定按钮。
  await $('.desk-reading').hover()
  await desk.locator('.desktop.editing [data-tip="锁定"]').click()
  await $('.desktop.locked').waitFor()
  assert.equal(await $('.desk-tools').count(), 0)
  await $('.desk-lock-hint').waitFor()
  await click('歌词选项')
  await w.getByText('解锁桌面歌词', { exact: true }).click()
  await $('.desktop:not(.locked)').waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#desktop'))
    globalThis.returnPath = [win.getBounds().x]
    win.on('move', () => globalThis.returnPath.push(win.getBounds().x))
  })
  await send({ type: 'recenter' })
  await wait(460)
  const path = await app.evaluate(() => globalThis.returnPath)
  assert.ok(
    path.some((x) => x > path[0] && x < before.x),
    'desktop must pass through intermediate positions'
  )
  assert.ok(Math.abs((await bounds()).x - before.x) <= 1)
  await set({ deskMode: 'dual', translation: true, romaji: true, traditionalLyric: true, reduce: true })
  await send({ type: 'seek', session: (await read()).session, time: 4.6 })
  await desk.waitForFunction(() =>
    document.querySelector('.desk-lines > .desktop-line')?.textContent.includes('雲')
  )
  const subs = $('.desk-sub.two-rows .desktop-line')
  await subs.nth(1).waitFor()
  assert.deepEqual(await subs.allTextContents(), ['yun de ying zi', '云影随风'])
  await snap('desktop-bilingual', desk)
  await set({ translation: false })
  await desk.waitForFunction(() => document.querySelector('.desk-sub')?.textContent === 'yun de ying zi')
  await send({ type: 'seek', session: (await read()).session, time: 10.75 })
  await set({
    deskSize: 70,
    deskMode: 'dual',
    deskBackground: 'contrast',
    reduce: true,
    romaji: false,
    traditionalLyric: false
  })
  await $('.desk-view.contrast.single').waitFor()
  await wait()
  assert.equal(await $('.desk-sub').count(), 0)
  assert.equal(await desk.evaluate(() => document.getAnimations().length), 0)
  await snap('desktop-contrast', desk)
  await set({ lyricFont: 'mi' })
  await desk.waitForFunction(() =>
    getComputedStyle(document.querySelector('.desktop-line')).fontFamily.includes('LM MiSans')
  )
  assert.equal(
    await desk.evaluate(async () => (await document.fonts.load('20px "LM MiSans"'))[0]?.status),
    'loaded'
  )
  await set({ lyricFont: 'inherit' })
  await set({ deskSize: 40, deskMode: 'single', deskBackground: 'clear', deskTitle: false, reduce: false })
  await desk.addStyleTag({ content: 'body{background:#f5f6f8!important}' })
  await wait()
  await snap('desktop-on-white', desk)
  await send({ type: 'toggle' })
  await desk.waitForFunction(() => document.querySelector('.desk-view.playing'))
  await wait(700)
  assert.notDeepEqual(await progress(), p)
  await send({ type: 'toggle' })
  await testDesktopLyrics({ app, desk, read, send })
  // 上一项已把真实窗口缩到最小宽度。只对这次导入的测试歌曲写入长文本。
  const title = '海风吹过透明的窗格与春天的灯光'.repeat(3)
  const artist = 'LightMusic Workshop · Quiet City at Midnight'
  const track = Object.values((await read()).tracks).find(t => t.title === '晚风来信')
  const writing = send({ type: 'tags', ids: [track.id], patch: { title, artist } })
  await answerPrompt(w, 'edit')
  await writing
  await set({ deskTitle: true, deskSize: 70, deskBackground: 'soft', language: 'en', reduce: true })
  const labels = $('.desk-view > .desk-lines .desk-title span:not(.desk-meter)')
  const hint = $('.control-hint:popover-open')
  await labels.nth(1).waitFor()
  await desk.waitForFunction(() => document.querySelectorAll('.desk-title span[data-tip][tabindex="0"]').length === 2)
  await labels.first().hover()
  await hint.filter({ hasText: title }).waitFor()
  await labels.first().press('Tab')
  assert(await labels.nth(1).evaluate(el => document.activeElement === el))
  await hint.filter({ hasText: artist }).waitFor()
  assert(await hint.evaluate(el => {
    const box = el.getBoundingClientRect()
    return box.left >= 0 && box.top >= 0 && box.bottom <= innerHeight + 1 && box.right <= innerWidth + 1
  }))
  await snap('desktop-long-artist', desk)
  await set({ lock: true })
  await $('.desktop.locked').waitFor()
  await $('.desk-title [tabindex]').first().waitFor({ state: 'detached' })
  await send({ type: 'desktop' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS desktop word clock, pause, anchored toolbar, move, resize, lock, recenter and subtitle fallback'
  )
}
