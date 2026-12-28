import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'LightMusic-settings-')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.on('console', (m) => {
    if (/font|refused/i.test(m.text())) console.warn(m.text().slice(0, 150))
  })
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  const snap = async (name) => {
    if (!process.env.LIGHTMUSIC_SHOTS) return
    await w.waitForTimeout(350)
    await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, name + '.png') })
  }
  await w.waitForSelector('main')
  await app.evaluate(() => {
    globalThis.fetch = async (input) => {
      const u = new URL(input)
      if (u.hostname === 'music.163.com' && u.pathname.includes('discovery/new/songs')) {
        const data = [1, 2, 3].map((id) => ({
          id,
          name: id === 1 ? '晴天（はれ）' : '推荐作品 ' + id,
          artists: [{ name: '歌手' }],
          hr: id === 1 ? { br: 1843000 } : null,
          h: id === 2 ? { br: 320000 } : null,
          duration: id === 3 ? 0 : 4000
        }))
        return Response.json({ code: 200, data })
      }
      if (u.hostname === 'songsearch.kugou.com') {
        const query = u.searchParams.get('keyword')
        const alt = query === 'はれ 歌手'
        const lists = [
          {
            ID: alt ? 45 : 44,
            FileHash: (alt ? '1' : '0').repeat(32),
            SongName: alt ? 'はれ' : '晴天（はれ）',
            SingerName: '歌手',
            Duration: 4
          }
        ]
        return Response.json({ data: { lists } })
      }
      if (u.hostname === 'm.kugou.com' && u.href.includes('1'.repeat(32))) {
        return Response.json({
          status: 1,
          url: 'https://cdn.kugou.com/demo.mp3',
          timeLength: 4,
          bitRate: 128
        })
      }
      if (u.hostname === 'cdn.kugou.com') {
        // 44.1 kHz、128 kbps 的 MPEG-1 Layer III 空帧。
        const bytes = Buffer.alloc(417 * 160)
        for (let i = 0; i < 160; i++) bytes.writeUInt32BE(0xfffb9000, i * 417)
        return new Response(bytes, {
          headers: { 'content-type': 'audio/mpeg', 'content-length': String(bytes.length) }
        })
      }
      return new Response(null, { status: 404 })
    }
  })
  await click('设置')
  assert.equal(await w.locator('.pref-category').count(), 4)
  await w.locator('.pref-anchors').getByText('字体', { exact: true }).click()
  await w.waitForTimeout(480)
  await snap('typography')
  assert.equal(await w.locator('.pref-anchors [aria-current]').innerText(), '字体')
  const loaded = await w.evaluate(async () =>
    Promise.all(
      ['LM Harmony', 'LM MiSans', 'LM Source Han', 'LM Pixel'].map(async (family) => {
        const fonts = await document.fonts.load('18px "' + family + '"', '轻音')
        return fonts[0]?.status
      })
    )
  )
  assert.deepEqual(loaded, Array(4).fill('loaded'))
  await w.locator('.font-choices button').nth(2).click()
  await w
    .locator('.pref-card')
    .filter({ has: w.locator('.font-choices') })
    .locator('select')
    .first()
    .selectOption('pixel')
  await w.waitForFunction(
    () =>
      getComputedStyle(document.body).fontFamily.includes('LM MiSans') &&
      getComputedStyle(document.querySelector('.font-sample')).fontFamily.includes('LM Pixel')
  )
  assert.equal((await read()).prefs.uiFont, 'mi')
  await w.keyboard.press('Control+f')
  const field = w.locator('.pref-search input')
  assert(await field.evaluate((el) => el === document.activeElement))
  const { playQuality, downloadQuality, theme: priorTheme, followOS } = (await read()).prefs
  for (const [label, value, theme] of [
    ['播放音质偏好', 'hires', 'default'],
    ['下载音质偏好', 'master', 'day']
  ]) {
    await send({ type: 'settings', patch: { theme, followOS: false } })
    await field.fill(label)
    await field.press('Enter')
    const box = w.getByLabel(label, { exact: true })
    await box.waitFor()
    await box.selectOption(value)
    await w.waitForTimeout(400)
    const all = await box.evaluate((el) => {
      const image = (node) => getComputedStyle(node, '::before').backgroundImage
      const icons = Array.from(el.options, (option) => image(option))
      return {
        count: new Set(icons).size,
        loaded: icons.every((url) => url.startsWith('url("data:image/svg+xml')),
        selected: image(el) === icons[el.selectedIndex],
        text: el.selectedOptions[0].textContent
      }
    })
    assert.equal(all.text, value === 'hires' ? '高解析音频' : '至臻母带')
    await box.click()
    await snap('qualities-' + theme)
    await w.keyboard.press('Escape')
    assert.equal(all.count, 7)
    assert.ok(all.loaded && all.selected)
    await field.fill('默认搜索来源')
    await field.press('Enter')
    const source = w.getByLabel('默认搜索来源', { exact: true })
    await source.waitFor()
    assert.equal(await w.locator('.pref-page').getAttribute('data-page'), 'sources')
    await w.locator('.pref-anchors button').first().click()
    await w.waitForFunction(() => document.querySelector('.pref-page')?.scrollTop === 0)
    await snap('sources-' + theme)
  }
  await send({ type: 'settings', patch: { theme: priorTheme, followOS, playQuality, downloadQuality } })
  console.log('PASS seven audio quality icons, selected values and both themes')
  await field.fill('饱和度')
  await field.press('Enter')
  await w.locator('details.picture-settings[open]').getByText('饱和度', { exact: true }).waitFor()
  await field.fill('歌词字体')
  await field.press('Enter')
  await w.locator('.font-choices').waitFor()
  await field.fill('窗口尺寸')
  await field.press('Enter')
  await w.locator('[data-pref="windowSize"] select').selectOption('1040')
  await w.waitForFunction(() => window.innerWidth <= 1041)
  await w.getByText('显示侧栏文字', { exact: true }).click()
  await w.locator('aside.icons-only').waitFor()
  await snap('window-size')
  await field.fill('换源')
  assert.deepEqual(await w.locator('.pref-results button strong').allTextContents(), [
    '播放失败时自动换源',
    '音质不足时自动换源',
    '下载失败或音质不足时自动换源',
    '下载换源时仅替换音频链接'
  ])
  await snap('lookup')
  await field.press('Enter')
  await w.locator('.pref-anchors [aria-current]').filter({ hasText: '换源' }).waitFor()
  assert.equal(await w.locator('.pref-page').getAttribute('data-page'), 'sources')
  await field.fill('LX')
  await field.press('Enter')
  await w.locator('.pref-anchors [aria-current]').filter({ hasText: '音源配置' }).waitFor()
  await field.fill('链接导入')
  assert.deepEqual(await w.locator('.pref-results button strong').allTextContents(), ['链接导入'])
  await field.press('Enter')
  const entry = w.locator('.source-config-entry')
  await entry.click()
  const importLink = w.locator('.lx-panel').getByRole('button', { name: '链接导入' })
  assert.equal(await importLink.getAttribute('aria-expanded'), 'false')
  assert.equal(await importLink.evaluate((el) => {
    const page = el.closest('.source-config-dialog .body').getBoundingClientRect()
    const rect = el.getBoundingClientRect()
    return rect.top >= page.top && rect.bottom <= page.bottom
  }), true)
  await w.keyboard.press('Escape')
  await w.locator('.source-config-dialog').waitFor({ state: 'hidden' })
  assert.ok(await entry.evaluate(el => document.activeElement === el))
  await field.fill('xyz123nomatch')
  assert.equal(await w.locator('.pref-results button').count(), 0)
  await field.press('Escape')
  await w.locator('.pref-page').waitFor()
  await field.fill('关闭主窗口')
  await field.press('Enter')
  await w.locator('.pref-anchors [aria-current]').filter({ hasText: '窗口与托盘' }).waitFor()
  assert.equal(await w.locator('.pref-page').getAttribute('data-page'), 'desktop')
  const dialog = w.locator('.close-prompt')
  await field.focus()
  await send({ type: 'close' })
  await dialog.waitFor()
  assert.match(await dialog.innerText(), /设置 → 桌面 → 窗口与托盘 → 关闭主窗口/)
  await w.keyboard.press('Tab')
  assert(await dialog.evaluate((el) => el.contains(document.activeElement)))
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert(await field.evaluate((el) => el === document.activeElement))
  await click('完成')
  await w.locator('.settings').waitFor({ state: 'hidden' })
  console.log('PASS preset loading, font changes, anchor navigation, keyboard search and global results')
  await w.locator('aside.icons-only').getByRole('button', { name: '推荐', exact: true }).click()
  await w.getByLabel('推荐音源', { exact: true }).selectOption('NC')
  await w.locator('.browse-nav').getByText('新歌', { exact: true }).click()
  const rows = w.locator('.resource-song')
  const menu = w.locator('.discovery-context')
  await rows.nth(2).waitFor()
  assert.deepEqual(
    await rows.locator('[data-quality]').evaluateAll((b) => b.map((el) => el.dataset.quality)),
    ['hr', 'hq', 'unknown']
  )
  assert.match(await rows.first().locator('[data-quality="hr"]').getAttribute('aria-label'), /^Hi-Res · /)
  assert.equal(await rows.nth(2).locator('.song-actions small').innerText(), '--:--')
  assert.equal(await rows.first().locator('.song-actions small').innerText(), '00:04')
  await snap('catalogue-quality')
  await rows.first().click({ button: 'right' })
  await menu.waitFor()
  await snap('recommend-menu')
  assert.equal(await w.locator('.resource-song.selected').count(), 1)
  await w.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await rows.nth(1).click({ modifiers: ['Control'] })
  await rows.first().press('Shift+F10')
  await menu.waitFor()
  assert.equal(await w.locator('.resource-song.selected').count(), 2)
  await menu.getByText('追加到队尾', { exact: true }).click()
  await w.waitForFunction(() => window.light.initial().then((s) => s.queue.length === 2))
  console.log('PASS recommendation context menu, keyboard access and multi-selection queue action')
  const first = (await read()).queue[0]
  await send({ type: 'settings', patch: { connectionRetries: 0, skipFailed: false, playQuality: 128000 } })
  await send({ type: 'select', id: first.key })
  await w.waitForFunction(
    () => window.light.initial().then((s) => s.actualSource === 'KG' && s.time > 0.1),
    null,
    { timeout: 12000 }
  )
  await rows.first().locator('[data-quality="lq"]').waitFor()
  await snap('playing-quality')
  const recovered = await read()
  assert.equal(recovered.tracks[first.id].source, 'NC')
  assert.equal(recovered.current, first.key)
  assert.equal(recovered.tracks[first.id].qualityType, 0)
  assert.equal(recovered.tracks[first.id].lastQuality, undefined)
  await send({ type: 'toggle' })
  console.log('PASS playback recovered via alias on another provider without changing library metadata')
  await send({ type: 'settings', patch: { uiFont: 'system', lyricFont: 'inherit' } })
  await click('关闭')
  await dialog.waitFor()
  await snap('exit-dialog')
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal((await read()).prefs.close, 'ask')
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .close()
  )
  await dialog.waitFor()
  await dialog
    .locator('label')
    .filter({ has: w.locator('[value="mini"]') })
    .click()
  await dialog.locator('.remember-close').click()
  await dialog.locator('button[data-answer="confirm"]').click()
  await w.waitForFunction(() => window.light.initial().then((s) => s.mini && s.prefs.close === 'mini'))
  await send({ type: 'main' })
  await w.waitForFunction(() => window.light.initial().then((s) => !s.mini))
  await dialog.waitFor({ state: 'detached' })
  await send({ type: 'close' })
  await w.waitForFunction(() => window.light.initial().then((s) => s.mini))
  assert.equal(await dialog.count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS cancel, native window close, remember and switch to mini player')
} finally {
  await app.close()
}
