// 使用构建后的 Electron 和独立的离线样本，避免读取用户的曲库、账号及系统字体。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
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
const frame = () => w.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
const close = async () => {
  await w.keyboard.press('Escape')
  await w.locator('.backdrop, dialog.command-palette[open]').first().waitFor({ state: 'hidden' })
}

async function check(selector, { keyboard = false, focus, shot, en = false, last, scope = w } = {}) {
  const list = scope.locator(selector)
  const button = scope.locator(selector + ' + .list-return .back-to-top')
  await list.waitFor()
  await list.scrollIntoViewIfNeeded()
  await w.mouse.move(1, 1)
  await list.evaluate(el => { el.scrollTop = el.scrollHeight })
  await button.waitFor()
  await frame()
  await button.evaluate(el => Promise.all(el.parentElement.getAnimations().map(a => a.finished.catch(() => {}))))
  assert.equal(await button.getAttribute('aria-label'), en ? 'Back to top' : '回到顶部')
  const metrics = await list.evaluate((el, last) => {
    const target = el.nextElementSibling.querySelector('.back-to-top')
    const b = target.getBoundingClientRect()
    const bounds = el.getBoundingClientRect()
    const final = last && el.querySelector(last)?.getBoundingClientRect()
    return {
      rect: [b.x, b.y, b.width, b.height],
      bounds: [bounds.x, bounds.y, bounds.width, bounds.height],
      hit: target.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)),
      inside: b.left >= bounds.left - 1 && b.right <= bounds.right + 1 &&
        b.top >= bounds.top - 1 && b.bottom <= bounds.bottom + 1,
      clear: !last || (!!final && final.bottom <= b.top + 1),
      height: el.clientHeight, y: el.scrollTop
    }
  }, last)
  if (shot && shots) {
    const png = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(join(shots, shot + '.png'), Buffer.from(png, 'base64'))
  }
  assert.ok(metrics.hit && metrics.inside && metrics.clear && metrics.y > 0, selector + ' ' + JSON.stringify(metrics))
  if (keyboard) await button.press('Enter')
  else await button.click()
  await button.waitFor({ state: 'detached' })
  await frame()
  assert.equal(await list.evaluate(el => el.scrollTop), 0, selector + ' scroll')
  assert.ok(await scope.locator(focus || selector).evaluate(el => document.activeElement === el), selector + ' focus')
  console.log('PASS', selector, shot ?? '')
}

try {
  await w.locator('main').waitFor()
  await resize(1024, 692)
  await send({ type: 'play', ids: [id] })
  await w.waitForFunction(async () => (await window.light.initial()).lines.length > 40)
  await send({ type: 'toggle' })
  await check('.library > aside', { keyboard: true, shot: 'library' })
  await w.locator('.library > aside .nav').filter({ hasText: '搜索' }).first().click()
  await check('.search-start .history-chips', { last: '.lookup-chip:last-child', shot: 'recent' })

  await open('style')
  const style = '.style .dialog > .body'
  const last = '.style-item:last-child'
  await check(style, { keyboard: true, shot: 'styles', last })
  const list = w.locator(style)
  await list.evaluate(el => { el.scrollTop = el.scrollHeight })
  await w.locator(style + ' + .list-return button').waitFor()
  await w.locator('.style-tools input').fill('no-such-lyric-style')
  await w.locator('.style-item').first().waitFor({ state: 'detached' })
  await w.locator(style + ' + .list-return button').waitFor({ state: 'detached' })
  assert.equal(await list.evaluate(el => el.hasAttribute('data-return-space')), false)
  await w.locator('.style-tools input').fill('')
  await w.locator('.style-item').first().waitFor()
  await w.locator('[data-edit="normal"]').click()
  const inspector = w.frameLocator('.fx-parameters iframe[data-ready]')
  await check('.lm-inspector', { scope: inspector, shot: 'parameters', keyboard: true })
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
  await check('.pref-side nav', { shot: 'categories' })
  await check('.pref-page', { keyboard: true, shot: 'settings' })
  await w.evaluate(() => {
    window.queryLocalFonts = async () => Array.from({ length: 64 }, (_, i) => ({ family: 'Test family ' + i }))
  })
  await w.locator('.type-library').getByText('系统字体', { exact: true }).click()
  const inner = w.locator('.type-list')
  await inner.waitFor()
  await inner.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await frame()
  const outerY = () => w.locator('.pref-page').evaluate(el => el.scrollTop)
  const y = await outerY()
  assert.ok(y > 0)
  await check('.type-list', { last: '.type-item:last-child', shot: 'fonts' })
  assert.equal(await outerY(), y, 'inner return preserves settings scroll')
  await w.locator('.pref-search input').fill('歌')
  await check('.pref-results', { shot: 'matches' })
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
