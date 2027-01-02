// 使用构建后的 Electron 和独立的离线样本，避免读取用户的曲库和账号。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { checkReturnWheel, listChecks } from '../helpers/list-return.mjs'
import { checkHistoryActions } from '../helpers/search-history.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-return-'))
const id = 'a'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(60))
writeFileSync(join(profile.path, id + '.lrc'), Array.from({ length: 55 }, (_, i) =>
  '[00:' + String(i).padStart(2, '0') + '.00]山谷中的回声 ' + i).join('\n'))
// 只用停用的空白脚本记录填充配置页，不加载扩展或请求外部服务。
const sources = Array.from({ length: 36 }, (_, i) => ({
  meta: { name: '列表测试 ' + i, version: '1', author: '', description: '', homepage: '', rawScript: '/* ' + i + ' */' },
  sources: { wy: ['128k'] }, enabled: false
}))
writeFileSync(join(profile.path, 'lx-source.json'), JSON.stringify({
  version: 2, scripts: sources, selected: createHash('sha256').update(sources[0].meta.rawScript).digest('hex')
}))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  current: id, queue: [{ id, key: id }],
  data: { [id]: { id, path, title: 'Echo', artist: 'River', format: 'WAV', duration: 60 } },
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] },
    ...Array.from({ length: 64 }, (_, i) => ({ id: 'demo' + i, kind: 'playlist', title: '歌单 ' + i, ids: [id] }))
  ],
  searches: Array.from({ length: 32 }, (_, i) => '搜索历史 · 长文本测试 ' + i),
  prefs: {
    output: 'browser', autoResume: false, autoCheckUpdates: false, onlineLyrics: false, hotSearch: false,
    suggest: false, language: 'zh', languageSystem: false, reduce: false, followOS: false, followSystemMotion: false
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
const w = await app.firstWindow()
const win = await app.browserWindow(w)
w.setDefaultTimeout(7000)
const errors = []
w.on('pageerror', e => errors.push(e.message))
const shots = env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const send = cmd => w.evaluate(c => window.light.send(c), cmd)
const open = name => win.evaluate((b, name) => b.webContents.send('track-tool', name), name)
const resize = (width, height, zoom = 1) => win.evaluate((b, [width, height, zoom]) => {
  b.setContentSize(width, height)
  b.webContents.setZoomFactor(zoom)
}, [width, height, zoom])
const { check, frame } = listChecks(w, win, shots)
const close = async () => {
  await w.keyboard.press('Escape')
  await w.locator('.backdrop, dialog.command-palette[open]').first().waitFor({ state: 'hidden' })
}

try {
  await w.locator('main').waitFor()
  await resize(1024, 692)
  await send({ type: 'play', ids: [id] })
  await w.waitForFunction(async () => (await window.light.initial()).lines.length > 40)
  await send({ type: 'toggle' })
  await check('.library > aside', { keyboard: true, shot: 'library' })
  await w.locator('.library > aside .nav').filter({ hasText: '搜索' }).first().click()
  const recent = '.search-start .history-chips'
  await check(recent, { last: '.lookup-chip:last-child', shot: 'recent', size: 40 })
  assert.equal(await w.locator(recent).evaluate(el => el.clientHeight), 124)
  // 先让已聚焦的回顶按钮随滚动条一起消失，再缩窗检查停靠区和键盘焦点能否恢复。
  await w.locator(recent).evaluate(el => { el.scrollTop = el.scrollHeight })
  const back = w.locator(recent + ' + .list-return .back-to-top')
  await back.focus()
  await resize(2270, 1080, 0.8)
  await back.waitFor({ state: 'detached' })
  assert.ok(await w.locator(recent).evaluate(el => !el.hasAttribute('data-return-space') &&
    el === document.activeElement && el.scrollHeight === el.clientHeight))
  await resize(690, 490, 2)
  await frame()
  await check(recent, { size: 40, keyboard: true })
  await resize(1024, 692)
  await frame()
  await checkHistoryActions(w, win, false)

  await open('style')
  const style = '.style .dialog > .body'
  const last = '.style-item:last-child'
  await check(style, { keyboard: true, shot: 'styles', last })
  const list = w.locator(style)
  await list.evaluate(el => { el.scrollTop = el.scrollHeight })
  await w.locator(style + ' + .list-return button').waitFor()
  // 末端包含按钮留白。编辑后返回及重新打开时，恢复同一个位置和可操作的末行。
  const end = await list.evaluate(el => el.scrollTop)
  const edit = w.locator('.style-item [data-edit]').last()
  const mode = await edit.getAttribute('data-edit')
  await edit.click()
  await w.getByRole('button', { name: '返回歌词样式' }).click()
  await w.locator('[data-edit="' + mode + '"]:focus').waitFor()
  await frame()
  assert.ok(Math.abs(await list.evaluate(el => el.scrollTop) - end) < 1, 'style editor return')
  await close()
  await open('style')
  await w.locator(style + ' + .list-return button').waitFor()
  await frame()
  assert.ok(Math.abs(await list.evaluate(el => el.scrollTop) - end) < 1, 'style reopen')
  console.log('PASS style edit and reopen', end)
  await w.locator('.style-tools input').fill('no-such-lyric-style')
  await w.locator('.style-item').first().waitFor({ state: 'detached' })
  await w.locator(style + ' + .list-return button').waitFor({ state: 'detached' })
  assert.equal(await list.evaluate(el => el.hasAttribute('data-return-space')), false)
  await w.locator('.style-tools input').fill('')
  await w.locator('.style-item').first().waitFor()
  await w.locator('[data-edit="normal"]').click()
  const inspector = w.frameLocator('.fx-parameters iframe[data-ready]')
  const parameters = inspector.locator('.lm-inspector')
  await parameters.waitFor()
  const toolbarReturn = w.locator('.fx-finder .fx-return')
  if (await toolbarReturn.count()) {
    // 工具栏接管回顶时，面板不能再叠加浮动按钮。跨文档核对实际滚动和按钮状态。
    const outer = w.locator('.fx-parameters')
    const start = await outer.evaluate(el => el.scrollTop)
    await parameters.evaluate(el => el.scrollTo({ top: 0, behavior: 'instant' }))
    await w.locator('.fx-return:disabled').waitFor()
    await parameters.evaluate(el => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }))
    await w.locator('.fx-return:enabled').waitFor()
    assert.ok(await parameters.evaluate(el => el.scrollTop > 0 && el.scrollHeight - el.clientHeight - el.scrollTop <= 1))
    assert.equal(await inspector.locator('.back-to-top').count(), 0)
    assert.equal(await toolbarReturn.getAttribute('aria-label'), '回到参数顶部')
    await toolbarReturn.focus()
    await checkReturnWheel(w, parameters, toolbarReturn, '歌词参数', true)
    assert.ok(await parameters.evaluate(el => document.activeElement === el), '工具栏回顶键禁用后保留参数焦点')
    await toolbarReturn.hover()
    await toolbarReturn.focus()
    await w.locator('.fx-return:focus').waitFor()
    await toolbarReturn.press('Enter')
    await w.locator('.fx-return:disabled').waitFor()
    await frame()
    assert.equal(await parameters.evaluate(el => el.scrollTop), 0)
    assert.ok(await parameters.evaluate(el => document.activeElement === el &&
      getComputedStyle(el).outlineStyle !== 'none'), '键盘回顶焦点应回到参数列表并保持可见')
    assert.equal(await outer.evaluate(el => el.scrollTop), start)
    // 只露出查找栏时，完全不可见的参数帧会暂停发送滚动通知。缩窗后从宿主核对可见范围。
    const finder = w.locator('.fx-finder input').first()
    await resize(820, 630, 1.75)
    await frame()
    await finder.focus()
    await resize(820, 630, 2)
    await frame()
    const columns = w.locator('.fx-columns')
    const offset = await columns.evaluate(el => {
      const frame = el.querySelector('.fx-parameters iframe').getBoundingClientRect()
      return frame.top < el.getBoundingClientRect().bottom ? el.scrollTop : -1
    })
    assert.ok(offset >= 0, '窄窗中有焦点的参数区仍应可见')
    await toolbarReturn.hover()
    await w.mouse.wheel(0, 260)
    await w.locator('.fx-return:enabled').waitFor()
    await w.mouse.wheel(0, -6000)
    await w.locator('.fx-return:disabled').waitFor()
    assert.equal(await parameters.evaluate(el => el.scrollTop), 0)
    assert.equal(await columns.evaluate(el => el.scrollTop), offset)
    assert.ok(await finder.evaluate(el => el === document.activeElement), '滚动时保留查找框焦点')
    // 参数已经露出时，点击不能把按钮移出指针，紧接着的滚轮才能留在同一控件上。
    await resize(820, 630, 1.5)
    await frame()
    await columns.evaluate(el => { el.scrollTop = 0 })
    await toolbarReturn.hover()
    await w.mouse.wheel(0, 600)
    await w.locator('.fx-return:enabled').waitFor()
    const beforeClick = await toolbarReturn.boundingBox()
    await toolbarReturn.click()
    await w.locator('.fx-return:disabled').waitFor()
    const afterClick = await toolbarReturn.boundingBox()
    assert.ok(Math.abs(beforeClick.y - afterClick.y) <= 1, '参数回顶后指针仍应命中同一位置')
    await resize(1024, 692)
    await frame()
    console.log('PASS parameter toolbar return, keyboard and outer position')
  } else {
    await check('.lm-inspector', { scope: inspector, shot: 'parameters', keyboard: true })
  }
  await w.getByRole('button', { name: '返回歌词样式' }).click()
  await w.locator('[data-edit="normal"]:focus').waitFor()
  await close()

  await open('theme')
  await check('.theme .dialog > .body', { shot: 'themes' })
  await close()
  await open('commands')
  await check('.command-list', { keyboard: true, focus: '.command-search input', shot: 'commands' })
  await close()
  await open('settings:appearance')
  await check('.pref-side nav', { shot: 'categories', size: 40 })
  await check('.pref-page', { keyboard: true, shot: 'settings', size: 40 })
  const page = w.locator('.pref-page[data-page=appearance]')
  const switchTo = async name => {
    await w.locator('.pref-side nav button[data-page="' + name + '"]').click()
    await w.locator('.pref-page[data-page="' + name + '"][data-ready]').waitFor()
    await frame()
  }
  await page.evaluate(el => { el.scrollTop = 540 })
  await frame()
  const held = await page.evaluate(el => el.scrollTop)
  assert.ok(held > 500)
  await switchTo('lyrics')
  await switchTo('appearance')
  assert.equal(await page.evaluate(el => el.scrollTop), held, 'settings tab return')
  await w.locator('.pref-page + .list-return .back-to-top').click()
  await w.locator('.pref-page[data-returning]').waitFor({ state: 'detached' })
  await frame()
  await switchTo('lyrics')
  await switchTo('appearance')
  assert.equal(await page.evaluate(el => el.scrollTop), 0, 'settings return stored')
  console.log('PASS settings tab restore and clear')
  // 只用键盘启动分区跳转，让指针始终停在回顶按钮上。首个反向滚轮必须接管剩余动画。
  await page.evaluate(el => { el.scrollTop = 300 })
  const settingBack = w.locator('.pref-page + .list-return .back-to-top')
  await settingBack.hover()
  await w.locator('.pref-anchors button').last().press('Enter')
  await frame()
  const sample = await settingBack.evaluateHandle(el => {
    const result = { top: 0 }
    el.addEventListener('wheel', () => {
      result.top = el.closest('.list-return').previousElementSibling.scrollTop
    }, { once: true })
    return result
  })
  await w.mouse.wheel(0, -180)
  await frame()
  const beforeWheel = await sample.evaluate(value => value.top)
  await sample.dispose()
  const afterWheel = await page.evaluate(async el => {
    const positions = []
    for (let i = 0; i < 24; i++) {
      await new Promise(done => requestAnimationFrame(done))
      positions.push(el.scrollTop)
    }
    return positions
  })
  assert.ok(afterWheel[0] < beforeWheel && afterWheel.every(y => Math.abs(y - afterWheel[0]) <= 1),
    '设置分区定位不应抵消反向滚轮 ' + JSON.stringify([beforeWheel, ...afterWheel]))
  await settingBack.click()
  await settingBack.waitFor({ state: 'detached' })
  await w.locator('.pref-page[data-returning]').waitFor({ state: 'detached' })
  console.log('PASS settings jump interrupted on return button')
  await w.locator('.type-library').getByText('系统字体', { exact: true }).click()
  const inner = w.locator('.type-list')
  await inner.waitFor()
  await inner.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await frame()
  const outerY = () => w.locator('.pref-page').evaluate(el => el.scrollTop)
  const y = await outerY()
  assert.ok(y > 0)
  await check('.type-list', { last: '.type-item:last-child', shot: 'fonts', size: 40 })
  assert.equal(await outerY(), y, 'inner return preserves settings scroll')
  for (const [width, height, zoom] of [[900, 660, 1.5], [690, 490, 2], [1024, 692, 1]]) {
    await resize(width, height, zoom)
    await frame()
    await check('.pref-side nav', { size: 40, keyboard: true })
    await check('.pref-page', { size: 40 })
    await inner.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await frame()
    await check('.type-list', { size: 40, keyboard: true, last: '.type-item:last-child' })
  }
  await w.locator('.pref-search input').fill('歌')
  await check('.pref-results', { shot: 'matches', size: 40 })
  await w.locator('.pref-results').evaluate(el => { el.scrollTop = el.scrollHeight })
  const matchBack = w.locator('.pref-results + .list-return .back-to-top')
  await matchBack.waitFor()
  await w.locator('.pref-search input').fill('不会匹配的设置名称')
  await matchBack.waitFor({ state: 'detached' })
  assert.ok(await w.locator('.pref-search input').evaluate(el => el === document.activeElement))
  await w.locator('.pref-search input').fill('歌')
  await check('.pref-results', { size: 40, keyboard: true })
  await w.locator('.pref-search input').fill('')
  await close()
  await open('sourceLogin')
  await check('.source-login-dialog > .body', { shot: 'accounts' })
  await close()
  await open('sourceConfig')
  const sourcesPanel = '.source-config-dialog > .body'
  await w.locator(sourcesPanel + ' .lx-record').last().waitFor()
  assert.equal(await w.locator(sourcesPanel + ' .lx-record').count(), sources.length)
  await check(sourcesPanel, { last: '.lx-record:last-child', shot: 'sources' })
  await close()
  await open('foliaSegmentation')
  await check('.folia-segmentation-list', { last: '[role=option]:last-child', shot: 'segments' })
  await close()

  await open('style')
  await w.locator(style).waitFor()
  for (const [width, height, zoom] of [[1366, 768, 1], [1920, 1080, 1.25], [900, 620, 1.5], [690, 490, 1.75], [690, 490, 2]]) {
    await resize(width, height, zoom)
    await frame()
    await check(style, { shot: 'style-' + zoom, last })
  }
  await send({ type: 'settings', patch: { language: 'en', reduce: true } })
  await w.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
  await w.locator('.style-tools input[aria-label="Find style"]').waitFor()
  await check(style, { keyboard: true, en: true, shot: 'style-contrast', last })
  await close()
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
