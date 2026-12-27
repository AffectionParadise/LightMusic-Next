import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-window-options-'))
const id = 'c'.repeat(64)
const path = join(profile.path, 'test.wav')
writeFileSync(path, guideWave())
writeFileSync(join(profile.path, 'test.lrc'), '[00:00.00]First line\n[00:12.00]Second line\n')
const notes = join(profile.path, 'test.folia-notes.json')
const song = { name: 'Synthetic', sourceRef: { kind: 'online', providerId: 'netease', mediaId: '234' } }
writeFileSync(notes, JSON.stringify({ format: 'folia-song-notes', version: 1, songs: [
  { source: 'online', song, comments: [{ text: 'Test', at: 7.25 }], tags: [{ name: 'demo' }] },
  { source: 'online', song: { name: 'Unmatched' }, comments: [{ text: 'No reference' }] }
] }))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  data: {
    [id]: { id, path, filename: 'test.wav', title: 'Fixture', format: 'WAV', duration: 24, artist: 'Test' },
    'NC-234': { id: 'NC-234', source: 'NC', remote: { id: '234' }, title: 'Synthetic', format: 'NC',
      artist: 'Test', duration: 60, playbackNotes: { marks: [], position: 19 } }
  },
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [id, 'NC-234'] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  queue: [{ id, key: 'one' }], current: 'one',
  prefs: { autoCheckUpdates: false, autoResume: false, onlineLyrics: false, hotSearch: false,
    suggest: false, reduce: true, output: 'browser', followOS: false, language: 'zh' }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
let app
try {
  app = await launch()
  let page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  const state = () => page.evaluate(() => window.light.initial())
  const send = msg => page.evaluate(msg => window.light.send(msg), msg)
  const set = patch => send({ type: 'settings', patch })
  const menu = name => page.getByRole('menuitem', { name, exact: true })
  await page.locator('main').waitFor()
  assert.equal((await state()).prefs.scratchHandle, 'off')
  await set({ scratchHandle: 'badge', scratchPosition: 70, tipsTouch: true })
  const handle = page.locator('.scratch-handle')
  await handle.waitFor()
  const box = await handle.boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 24, y - 60, { steps: 5 })
  await page.mouse.up()
  await page.waitForFunction(async () => (await window.light.initial()).prefs.scratchPosition < 70)
  assert.equal(await handle.getAttribute('aria-expanded'), 'false')
  await set({ scratchPosition: 70 })
  await handle.click()
  const later = page.locator('.popup-menu.scratch-menu')
  assert.equal(await later.locator('.menu-heading small').innerText(), '0 首')
  assert.match(await later.locator('.scratch-track').innerText(), /Fixture/)
  assert.equal(await menu('移除当前曲目').count(), 0)
  await menu('加入当前曲目').click()
  await page.locator('.scratch-handle b', { hasText: '1' }).waitFor()
  await handle.press('ArrowDown')
  assert.equal(await later.locator('.menu-heading small').innerText(), '1 首')
  assert.ok(await menu('播放全部').isEnabled())
  await menu('打开列表').click()
  await page.locator('[data-import-list="scratchpad"]').waitFor()
  await handle.click()
  assert.equal(await menu('加入当前曲目').count(), 0)
  await menu('移除当前曲目').click()
  await page.locator('.scratch-handle b', { hasText: '0' }).waitFor()
  assert.equal((await state()).queue.length, 1)
  await handle.press('ArrowDown')
  await page.keyboard.press('End')
  assert.ok(await menu('外观设置').evaluate(el => el === document.activeElement))
  await page.keyboard.press('Enter')
  const setting = page.locator('.pref-page[data-page="appearance"] [data-pref="scratchHandle"]')
  await setting.waitFor()
  await page.locator('.pref-page .setting-lesson').waitFor()
  await page.waitForFunction(() => document.activeElement?.matches(
    '[data-pref="scratchHandle"] button[aria-pressed="true"]'
  ))
  assert.ok(await setting.evaluate(el => {
    const page = el.closest('.pref-page').getBoundingClientRect()
    const row = el.getBoundingClientRect()
    return row.top >= page.top - 1 && row.bottom <= page.bottom + 1
  }))
  assert.equal(await page.locator('.pref-anchors [aria-current="location"]').innerText(), '侧栏与快捷入口')
  await page.keyboard.press('Escape')
  await handle.waitFor()
  assert.ok(await handle.evaluate(el => el === document.activeElement))
  const main = await app.browserWindow(page)
  const originalSize = await main.evaluate(win => win.getSize())
  await main.evaluate(win => {
    win.setSize(800, 600)
    win.webContents.setZoomFactor(2)
  })
  await set({ scratchPosition: 100, tipsTouch: false, language: 'en' })
  await page.waitForFunction(() => document.querySelector('.scratch-position')?.style.top === '100%' &&
    document.querySelector('.scratch-handle').getBoundingClientRect().bottom <=
      document.querySelector('footer.playback-bar').getBoundingClientRect().top)
  await handle.click()
  await menu('Appearance settings').click()
  await setting.waitFor()
  assert.equal(await page.locator('.pref-anchors [aria-current="location"]').innerText(), 'Sidebar & shortcuts')
  assert.ok(await setting.evaluate(el => {
    const viewport = el.closest('.pref-page').getBoundingClientRect()
    const control = el.querySelector('.segments').getBoundingClientRect()
    return control.top >= viewport.top - 1 && control.bottom <= viewport.bottom + 1 &&
      control.right <= viewport.right + 1 && el.contains(document.activeElement)
  }))
  assert.ok(await setting.locator('.segment-label').evaluateAll(labels => labels.every(label =>
    label.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(label).lineHeight)) &&
    label.scrollWidth <= label.clientWidth + 1
  )), 'Handle styles should fit without breaking words at 200% zoom')
  await page.keyboard.press('Escape')
  await main.evaluate((win, size) => {
    win.webContents.setZoomFactor(1)
    win.setSize(...size)
  }, originalSize)
  await set({ scratchPosition: 70, language: 'zh' })
  for (const style of ['slim', 'dot', 'shapes']) {
    await set({ scratchHandle: style })
    const tab = page.locator('.scratch-handle.' + style)
    await tab.waitFor()
    await tab.press('ArrowDown')
    await menu('加入当前曲目').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.scratch-menu').waitFor({ state: 'hidden' })
  }
  await app.evaluate(({ dialog }, filename) => {
    dialog.showOpenDialog = async () => ({ filePaths: [filename] })
  }, notes)
  await page.getByRole('button', { name: '主菜单', exact: true }).click()
  await menu('家庭媒体库').click()
  const button = name => page.locator('.media-hub').getByRole('button', { name, exact: true })
  await button('进度与书签').click()
  await button('预览导入').click()
  await page.locator('.media-hub').getByText('Unmatched', { exact: true }).waitFor()
  const preview = (await state()).home.preview
  assert.equal(preview.length, 1)
  assert.equal(preview[0].marks, 2)
  assert.equal(preview[0].position, 19)
  assert.equal(preview[0].tags, 1)
  assert.equal(preview[0].comments, 1)
  await button('合并笔记').click()
  await page.getByText('没有待合并的差异').waitFor()
  await button('关闭预览').click()
  await page.keyboard.press('Escape')
  await page.locator('.media-hub').waitFor({ state: 'hidden' })
  console.log('PASS scratchpad drag, four handle styles, save, keyboard navigation, removal and Folia preview with unchanged progress')

  const invalidClip = join(profile.path, 'no-picture.webm')
  writeFileSync(invalidClip, guideWave(1))
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, invalidClip)
  await set({ reduce: false, reduceBackground: false, followSystemMotion: false })
  assert.equal(await page.evaluate(() => window.light.chooseVideoBackdrop(false)), 'ok')
  const videoId = (await state()).videoBackdropFile.id
  await page.getByRole('button', { name: '打开播放页', exact: true }).first().click()
  await page.waitForFunction(async () => !(await window.light.initial()).prefs.videoBackdrop)
  await set({ videoBackdrop: true })
  await page.waitForFunction(async () => !(await window.light.initial()).prefs.videoBackdrop)
  assert.equal((await state()).videoBackdropFile.id, videoId)
  assert.equal(await page.evaluate(() => window.light.chooseVideoBackdrop(true)), 'ok')
  await page.keyboard.press('Escape')
  await page.locator('header .collapse').waitFor({ state: 'detached' })
  await set({ reduce: true, followSystemMotion: true })
  console.log('PASS an invalid local background falls back on first load and on retry with the same file')

  await set({ languageSystem: true, systemMediaCover: '300', miniNext: true, miniExpandCover: true,
    miniTextShade: true, miniHide: false, miniLyric: true, miniSkipTaskbar: true, miniClickThrough: true })
  const language = await app.evaluate(({ app }) => app.getPreferredSystemLanguages()
    .map(tag => tag.toLowerCase().split(/[-_]/)[0]).find(v => v === 'zh' || v === 'en') ?? 'en')
  assert.equal((await state()).prefs.language, language)
  assert.equal((await state()).mediaBackend, 'chromium')
  await send({ type: 'play', ids: [id] })
  await page.waitForFunction(async () => (await window.light.initial()).lines.length >= 2)
  await send({ type: 'mini' })
  const mini = app.windows().find(w => w.url().endsWith('#mini')) ||
    await app.waitForEvent('window', w => w.url().endsWith('#mini'))
  const rows = mini.locator('.mini-strip.mini-pairs.text-shade.expand-art .mini-lyric b')
  await rows.nth(1).waitFor({ state: 'attached' })
  assert.deepEqual(await rows.allTextContents(), ['First line', 'Second line'])
  await send({ type: 'main' })
  await set({ miniCurrentExtra: 'auto', miniNext: false })
  await send({ type: 'mini' })
  await mini.locator('.mini-strip .mini-lyric b[data-extra][data-next]').waitFor({ state: 'attached' })
  assert.deepEqual(await rows.allTextContents(), ['First line', 'Second line'])
  await send({ type: 'main' })
  await set({ miniClickThrough: false, miniSkipTaskbar: false, playerMaterial: 'transparent' })
  const supportsAlpha = ['win32', 'darwin'].includes(process.platform)
  // Windows 10 software compositing already has an alpha-capable main
  // surface, even when the app started with the opaque player.
  const softwareFrame = await app.evaluate(({ app }) =>
    process.platform === 'win32' && Number(process.getSystemVersion().split('.')[2]) < 22000 &&
    (!app.isHardwareAccelerationEnabled() ||
      /disabled|software|unavailable/.test(app.getGPUFeatureStatus().gpu_compositing)))
  assert.equal((await state()).playerSurface, !supportsAlpha ? 'unavailable' : softwareFrame ? undefined : 'restart')
  if (softwareFrame) {
    await page.evaluate(() => window.light.playerPage(true))
    await page.waitForFunction(async () => (await window.light.initial()).playerSurface === 'transparent')
    await page.evaluate(() => window.light.playerPage(false))
    await page.waitForFunction(async () => !(await window.light.initial()).playerSurface)
  }
  console.log('PASS resolved system language and mini lyrics. Hidden test windows force click-through and taskbar flags.')
  await app.close()
  app = await launch()
  page = await app.firstWindow()
  await page.locator('main').waitFor()
  assert.equal((await state()).prefs.scratchPosition, 70)
  assert.equal((await state()).prefs.systemMediaCover, '300')
  assert.equal((await state()).prefs.languageSystem, true)
  if (supportsAlpha) {
    await page.evaluate(() => window.light.playerPage(true))
    await page.waitForFunction(async () => (await window.light.initial()).playerSurface === 'transparent')
    await page.evaluate(() => window.light.playerPage(false))
    await page.waitForFunction(async () => !(await window.light.initial()).playerSurface)
    if (process.platform === 'win32' && Number((await app.evaluate(() => process.getSystemVersion())).split('.')[2]) >= 22621) {
      await set({ playerMaterial: 'follow', material: 'mica' })
      assert.equal((await state()).playerSurface, 'restart')
    }
  }
  console.log('PASS persisted settings and playback material transitions')
} finally {
  await app?.close()
  profile.remove()
}
