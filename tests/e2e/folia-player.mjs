// 在构建后的播放器运行，录音、歌词和全部设置均为临时数据。
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { guideWave } from '../helpers/guide-wave.mjs'
import assert from 'node:assert/strict'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-player-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = {}
for (const [index, id] of ids.entries()) {
  const filename = id + '.wav'
  const path = join(profile.path, filename)
  writeFileSync(path, guideWave(90))
  writeFileSync(join(profile.path, id + '.lrc'), '[00:00.00]晚风吹过山岗\n[00:10.00]秋日回声\n[00:36.00]花开')
  data[id] = { id, path, filename, format: 'WAV', title: index ? '秋日回声' : '晚风来信'.repeat(12),
    artist: '轻音 · 测试样本', duration: 90, qualityChecked: true }
}
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
  queue: ids.map((id) => ({ id, key: id })), current: ids[0],
  prefs: { autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false, output: 'browser',
    style: 'sonnet', followOS: false, showSeekButtons: true, mode: 101 }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
const set = (patch) => send({ type: 'settings', patch })
const state = () => w.evaluate(() => window.light.initial())
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const snap = async (name) => {
  if (!process.env.LIGHTMUSIC_SHOTS) return
  await w.waitForTimeout(350)
  await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, name + '.png'), scale: 'css' })
}
const tools = w.locator('.folia-tools .dialog')
const scene = w.locator('[data-pref=scene]')
const close = async (fromTools = false) => {
  if (fromTools) {
    assert.ok(await tools.evaluate(el => !!el.closest('[inert]')))
    await w.keyboard.press('Escape')
    await w.locator('.backdrop:not(.folia-tools)').waitFor({ state: 'detached' })
    assert.ok(await tools.evaluate(el => !el.closest('[inert]') && el.contains(document.activeElement)))
  }
  await w.keyboard.press('Escape')
  await w.locator('.backdrop').waitFor({ state: 'hidden' })
}
const frame = w.frameLocator('main > .folia')
const stage = frame.locator('#stage')
try {
  await w.locator('header').waitFor()
  await send({ type: 'play', ids, index: 0 })
  await click('打开播放页')
  await stage.locator('canvas').first().waitFor()
  const bar = w.locator('footer[data-mode=compact]:not([data-moving])')
  const track = bar.locator('.seek-rail input')
  await bar.waitFor()
  await send({ type: 'toggle' })
  // 直接测试渲染器。译文缺失时也应像手动布局一样遵守预览开关，不播放或跳转音频。
  const display = (await state()).prefs.foliaDisplay
  const captions = frame.locator('.lm-captions[data-mode="sonnet"]')
  const preview = captions.locator('[data-companion="next"]').filter({ hasText: /^秋日回声$/ })
  await set({foliaDisplay:{...display,upcoming:true}})
  await preview.first().waitFor()
  await set({foliaDisplay:{...display,upcoming:false}})
  await preview.first().waitFor({state:'hidden'})
  await set({foliaDisplay:{...display,rows:'current+next+next'}})
  await preview.first().waitFor()
  await captions.locator('[data-companion="next"]').filter({ hasText: /^花开$/ }).waitFor()
  assert.deepEqual(await captions.locator('[data-companion]').allTextContents(), ['晚风吹过山岗', '秋日回声', '花开'])
  await set({foliaDisplay:display})
  await preview.first().waitFor({state:'hidden'})
  assert.equal((await state()).playing,false)
  await click('播放选项')
  await tools.getByRole('button',{name:'Folia 动效'}).click()
  await w.locator('.folia-groups').waitFor()
  assert.ok(await w.locator('.folia-groups').evaluate(el=>{
    const {top,bottom}=el.closest('.pref-page').getBoundingClientRect()
    const y=el.getBoundingClientRect().top
    return y>=top && y<bottom
  }))
  await w.getByRole('button',{name:'舞台帧率、画质与采样'}).click()
  const report = w.locator('.sampling-report')
  await report.locator('[role=status]').filter({hasText:'DPR'}).waitFor()
  await w.locator('[data-pref=foliaAutoReload] input').uncheck()
  await report.locator('[role=status]').filter({hasText:'手动重载'}).waitFor()
  await report.getByRole('button',{name:'重新应用采样'}).click()
  await w.waitForFunction(async () => !!(await window.light.initial()).prefs.foliaDisplay.sampling?.revision)
  await report.getByRole('button',{name:'诊断当前舞台'}).click()
  await report.locator('[role=status]').filter({hasText:'DPR'}).waitFor()
  await set({foliaDisplay:display})
  await close(true)
  console.log('PASS live preview gating, three rows, paused clock, player settings shortcut and sampling report')
  for (const showSeekButtons of [false, true]) {
    await set({ showSeekButtons })
    await bar.locator(`.center > :last-child:nth-child(${showSeekButtons ? 5 : 3})`).waitFor()
    const rect = await track.boundingBox()
    assert.ok(rect.width >= 140 && rect.width <= 170 && rect.height >= 24)
    assert.ok((await bar.boundingBox()).width <= (showSeekButtons ? 480 : 410))
    const y = rect.y + rect.height / 2
    await w.mouse.move(rect.x + 16, y)
    await w.mouse.down()
    await w.mouse.move(rect.x + rect.width / 2, y, { steps: 5 })
    await w.mouse.up()
    await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 45) < 1)
    const at = await state()
    await track.press('ArrowRight')
    await w.waitForFunction(async (target) => Math.abs((await window.light.initial()).time - target) < 0.5,
      at.time + at.prefs.seekStep)
  }
  await send({ type: 'seek', session: (await state()).session, time: 0 })
  await send({ type: 'toggle' })
  console.log('Compact seek travel, dragging and keyboard seeking passed with both control layouts')
  await snap('transport')
  await click('播放选项')
  await snap('options')
  await tools.locator('label input').click()
  await w.waitForFunction(() => document.querySelector('.folia-tools .dialog label input')?.checked)
  await tools.getByText('歌词样式', { exact: true }).click()
  await w.locator('[data-pref=foliaRandom] input').click()
  await w.waitForFunction(() => document.querySelector('[data-pref=foliaRandom] input')?.checked)
  await snap('shuffle')
  await close(true)
  const before = await state()
  assert.ok(before.prefs.foliaRandom && before.prefs.foliaAutoHide)
  await send({ type: 'seek', time: 3, session: before.session })
  await send({ type: 'toggle' })
  assert.equal((await state()).prefs.style, 'sonnet')
  const win = await app.browserWindow(w)
  const size = await win.evaluate(win => [...win.getContentSize(), win.webContents.getZoomFactor()])
  const pin = w.locator('.folia-pin')
  await pin.waitFor()
  for (const [width, height, zoom] of [[790,524,1],[690,524,1],[690,524,1.25],[690,524,1.5],
    [690,524,1.75],[690,524,2],size]) {
    await win.evaluate((win,[x,y,z]) => {
      win.setContentSize(x,y)
      win.webContents.setZoomFactor(z)
    }, [width,height,zoom])
    await w.waitForFunction(() => {
      const targets = ['footer', '.folia-launch', '.folia-pin'].map(sel => document.querySelector(sel))
      if (targets.some(el => !el || el.hasAttribute('data-moving'))) return false
      const boxes = targets.map(el => el.getBoundingClientRect())
      return boxes.every((b,i) => b.width && b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 &&
        b.bottom <= innerHeight + 1 && boxes.slice(i+1).every(a =>
          Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom) >= 5))
    })
    await pin.click({trial:true})
  }
  console.log('PASS pin, playback options and transport separation at 100–200%')
  await send({ type: 'toggle' })
  await w.mouse.move(0, 180)
  await w.locator('footer[data-idle]').waitFor({ state: 'attached' })
  await snap('idle')
  const launchButton = w.locator('.folia-launch')
  await launchButton.waitFor({ state: 'hidden' })
  await w.keyboard.press('Shift')
  await launchButton.waitFor()
  await w.locator('footer[data-idle]').waitFor({ state: 'attached' })
  await send({ type: 'toggle' })
  await launchButton.waitFor()
  await send({ type: 'toggle' })
  await w.locator('footer[data-idle]').waitFor({ state: 'attached' })
  await w.mouse.move(225, 220)
  await w.locator('footer:not([data-idle])').waitFor()
  assert.ok(await launchButton.isVisible())
  await click('下一首')
  const after = await state()
  assert.notEqual(after.current, before.current)
  assert.ok(!['normal', 'sonnet'].includes(after.prefs.style))
  await stage.locator('xpath=self::*[@data-mode="' + after.prefs.style + '"]').waitFor()
  assert.deepEqual(after.styleRecent, before.styleRecent)
  console.log('Shuffle, clock stability, idle and iframe pointer wake passed')
  await set({ style: 'sonnet' })
  if ((await state()).windowing.wallpaper !== 'unsupported') {
    const created = app.waitForEvent('window', { timeout: 8000 })
    const enabling = send({ type: 'wallpaperMode' })
    await w.locator('.decision-actions [data-answer=confirm]').click()
    await enabling
    await w.waitForFunction(async () => (await window.light.initial()).windowing.wallpaper === 'active')
    const desktop = await created
    await desktop.waitForURL(/#wallpaper$/, { timeout: 8000 })
    const checkBoth = async (mode) => {
      for (const page of [w, desktop])
        await page.frameLocator('iframe.folia').locator('#stage[data-mode="' + mode + '"]').waitFor()
    }
    await checkBoth('sonnet')
    // 桌面初始化可能超过空闲期限。检查上一首前先经舞台唤醒真实播放控件。
    await w.mouse.move(255, 237)
    await w.locator('footer:not([data-idle])').waitFor()
    await click('上一首')
    const random = (await state()).prefs.style
    assert.notEqual(random, 'sonnet')
    await checkBoth(random)
    await set({ style: 'sonnet' })
    await checkBoth('sonnet')
    await send({ type: 'wallpaperMode' })
    await w.mouse.move(231, 254)
    await launchButton.waitFor()
    console.log('Player and follow wallpaper committed the same shuffled effect')
  }
  await click('播放选项')
  await tools.getByText('背景', { exact: true }).click()
  await w.locator('.background .pref-card').waitFor()
  assert.equal(await scene.locator('[aria-pressed=true]').getAttribute('data-value'), 'visual')
  await w.locator('[data-pref=source] [data-value=gradient]').click()
  await snap('background')
  assert.equal((await state()).scenes.visual.source, 'gradient')
  await close(true)
  await click('设置')
  const tabs = w.locator('.pref-grid nav button')
  await tabs.nth(1).click()
  for (const key of ['foliaAutoHide', 'foliaRandom']) assert.ok(await w.locator('[data-pref=' + key + '] input').isChecked())
  await tabs.nth(2).click()
  await scene.locator('[data-value=visual]').click()
  assert.equal(await w.locator('[data-pref=source] [aria-pressed=true]').getAttribute('data-value'), 'gradient')
  await w.locator('[data-pref=source] [data-value=cover]').click()
  await close()
  await click('播放选项')
  await tools.getByText('背景', { exact: true }).click()
  assert.equal(await w.locator('[data-pref=source] [aria-pressed=true]').getAttribute('data-value'), 'cover')
  await close(true)
  console.log('Background and settings synchronized in both directions')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .find((win) => win.webContents.getURL().endsWith('#main')).setContentSize(690, 490))
  await set({ theme: 'day', language: 'en', reduce: true, uiZoomEnabled: true, uiZoomStep: 125 })
  await click('Playback options')
  await snap('english')
  assert.ok(await tools.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1))
  await tools.locator('.rate-button').press('ArrowDown')
  await w.locator('.popup-menu').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.popup-menu').waitFor({ state: 'hidden' })
  assert.ok(await tools.isVisible())
  await close()
  assert.ok(await w.locator('.folia-launch').evaluate((button) => document.activeElement === button))
  await set({ style: 'normal' })
  await send({ type: 'previous' })
  assert.equal((await state()).prefs.style, 'normal')
  await w.locator('footer:not([data-mode=compact])').waitFor()
  await click('Lyric options')
  await w.getByRole('menuitem', { name: 'Background', exact: true }).click()
  assert.equal(await scene.locator('[aria-pressed=true]').getAttribute('data-value'), 'player')
  await close()
  assert.deepEqual(errors, [])
  console.log('English, narrow window, nested Escape, standard lyrics and background entry passed')
} catch (error) {
  await snap('failed')
  throw error
} finally {
  await app.close()
  profile.remove()
}
