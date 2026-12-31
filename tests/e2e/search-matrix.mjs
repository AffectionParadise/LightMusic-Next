// 界面样本补充 tests/live/search-matrix.mjs 的真实接口矩阵。
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync } from 'node:fs'
import assert from 'node:assert/strict'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-search-ui-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
const errors = []
let current = ''
try {
  const w = await app.firstWindow()
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(5000)
  await w.waitForSelector('main')
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { pageSize: 30, reduce: true, suggest: true, hotSearch: false, rememberSources: false }
    })
  )
  await app.evaluate(({ ipcMain }) => {
    globalThis.fetch = async () => {
      throw Error('Offline fixture')
    }
    ipcMain.removeHandler('command')
    ipcMain.handle('command', (_, cmd) => {
      if (cmd.type === 'sourcePage') globalThis.opened = cmd.id
      return ''
    })
    ipcMain.removeHandler('lookup')
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind, term) => ({
      songs: [],
      items: [],
      notes: kind === 'suggest' ? [term + ' 建议一', term + ' 建议二'] : ['详情'],
      more: false
    }))
    ipcMain.handle('lookup', async (event, id, { source, kind, term, page }) => {
      if (term.startsWith('更换'))
        await new Promise((resolve) => setTimeout(resolve, term === '更换20' ? 2 : 180))
      const label = term + ' ' + source + ' ' + kind + ' '
      const tracks = ['music', 'lyricSearch', 'programSearch', 'mv'].includes(kind)
      const rows = Array.from({ length: page === 1 ? 30 : 1 }, (_, i) => {
        const n = (page - 1) * 30 + i + 1
        const base = { id: String(n), source }
        return tracks
          ? {
              ...base,
              title: label + n,
              artist: '歌手',
              album: '专辑',
              duration: 188,
              format: source,
              video: kind === 'mv',
              credits: kind === 'music' && n === 1
                ? [{ id: '1122', name: '歌手' }, { id: '1123', name: '合唱乐团'.repeat(20) }]
                : [{ id: '1122', name: '歌手' }],
              releaseId: '1234',
              lyricHit: kind === 'lyricSearch' ? { text: term, ranges: [[0, term.length]] } : undefined
            }
          : { ...base, kind, by: '艺人', name: label + n, image: kind === 'user' ? 'cover' : undefined }
      })
      const result = {
        songs: tracks ? rows : [],
        items: tracks ? [] : rows,
        responded: 1,
        ended: page === 1 ? [] : [source],
        failed: [],
        issues: {},
        more: page === 1
      }
      if (term === '早到' && page === 1) {
        event.sender.send('lookup-ready', {id, page:{...result, items:rows.slice(0,2)}})
        await new Promise(resolve=>{globalThis.finishBatch=resolve})
      }
      if (term === '清空前') {
        await new Promise(resolve => { globalThis.finishPending = resolve })
        event.sender.send('lookup-ready', { id, page: result })
      }
      return result
    })
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const type = w.locator('.lookup-more select'),
    picker = w.locator('.search-page .source-picker select'),
    input = w.locator('.lookup-field input')
  const search = async (text) => {
    await input.fill(text)
    await input.press('Enter')
  }
  await picker.selectOption('KW')
  await input.fill('输入法')
  await input.dispatchEvent('compositionstart')
  await input.press('Enter')
  assert.equal(await w.locator('.track.item').count(), 0)
  await input.dispatchEvent('compositionend')
  await w.locator('#lookup-tip-0').waitFor()
  assert.equal(await w.locator('#lookup-tip-0 mark').textContent(), '输入法')
  await input.press('ArrowDown')
  await w.locator('#lookup-tip-1').hover()
  assert.equal(await input.getAttribute('aria-activedescendant'), 'lookup-tip-1')
  await w.mouse.move(3, 3)
  assert.equal(await input.getAttribute('aria-activedescendant'), 'lookup-tip-0')
  assert.equal(await w.locator('#lookup-tip-0').getAttribute('aria-selected'), 'true')
  await input.press('Enter')
  await w.locator('[data-track="输入法 建议一 KW music 1"]').waitFor()
  assert.deepEqual(await w.locator('.track.item').first().locator('mark').allTextContents(), ['输入法', '建议一'])
  await input.fill('修改')
  assert.equal(await w.locator('.track.item mark').count(), 0)
  await w.locator('#lookup-tip-0').waitFor()
  await input.press('Escape')
  assert.equal(await w.locator('#lookup-tip-0').count(), 0)
  assert.ok(await w.locator('.track.item').count())
  for (let i = 1; i <= 20; i++) await search('更换' + i)
  await w.locator('[data-track="更换20 KW music 1"]').waitFor()
  await w.waitForTimeout(240)
  assert.equal(await w.locator('.track.item').first().getAttribute('data-track'), '更换20 KW music 1')
  const clearPending = async () => {
    await search('清空前')
    await w.locator('.lookup-field .field-clear').click()
    await app.evaluate(() => {
      globalThis.finishPending()
      globalThis.finishPending = undefined
    })
    await w.waitForTimeout(240)
    assert.equal(await w.locator('.search-page :is(.track.item, .tile, .lookup-term, mark)').count(), 0)
    assert.equal(await input.inputValue(), '')
    assert.ok(await input.evaluate(el => document.activeElement === el))
  }
  await clearPending()
  // 真实下拉选择的 change 先于 Chromium 还焦，直接设置 select 值无法覆盖这段时序。
  const cdp = await w.context().newCDPSession(w)
  await input.focus()
  await cdp.send('Input.imeSetComposition', { text: 'zhou', selectionStart: 4, selectionEnd: 4 })
  await w.locator('.lookup-field .field-clear').click()
  assert.equal(await input.inputValue(), '')
  assert.ok(await input.evaluate(el => document.activeElement === el))
  await input.fill('周深')
  await cdp.send('Input.imeSetComposition', { text: 'shen', selectionStart: 4, selectionEnd: 4 })
  assert.equal(await input.inputValue(), '周深shen')
  await picker.click()
  await w.locator('select:open').waitFor()
  await picker.locator('option[value=NC]').click()
  await w.locator('[data-track="周深 NC music 1"]').waitFor()
  await w.waitForFunction(() => document.activeElement?.matches('.lookup-field input'))
  assert.equal(await input.inputValue(), '周深')
  assert.equal(await w.locator('.track.item').first().locator('mark').textContent(), '周深')
  // 重放微软拼音的两种边界顺序。原生点击时 compositionend 可能比 pointerdown 更早。
  const beginPinyin = async (base) => {
    await input.dispatchEvent('compositionstart')
    await input.fill(base + 'ni')
    await input.dispatchEvent('keyup', { key: 'Process', code: 'KeyI', isComposing: true, keyCode: 229 })
  }
  const endPinyin = (data) => input.evaluate((el, data) =>
    el.dispatchEvent(new CompositionEvent('compositionend', { data, bubbles: true })), data)
  const assertCancelled = async () => {
    await w.waitForTimeout(420)
    assert.equal(await input.inputValue(), '周深')
    assert.ok(await input.evaluate(el => el === document.activeElement))
    assert.equal(await w.locator('.lookup-tips').count(), 0)
    assert.equal(await w.locator('.track.item').first().locator('mark').textContent(), '周深')
  }
  await beginPinyin('周深')
  await input.fill('周深')
  await endPinyin('')
  await assertCancelled()
  await beginPinyin('周深')
  await input.dispatchEvent('keyup', { key: 'Escape', code: 'Escape', isComposing: true })
  await assertCancelled()
  await endPinyin('ni')
  await assertCancelled()
  await beginPinyin('周深')
  await endPinyin('ni')
  await picker.click()
  await w.locator('select:open').waitFor()
  await picker.locator('option[value=QQ]').click()
  await w.locator('[data-track="周深 QQ music 1"]').waitFor()
  await assertCancelled()
  // 回车确认拼音原文可以触发建议，不能直接提交，也不能被当成离开输入框。
  await input.fill('')
  await beginPinyin('')
  await input.dispatchEvent('keydown', { key: 'Process', code: 'Enter', isComposing: true, keyCode: 229 })
  await input.dispatchEvent('compositionupdate', { data: 'ni' })
  await endPinyin('ni')
  await w.locator('#lookup-tip-0 mark').waitFor()
  assert.equal(await input.inputValue(), 'ni')
  assert.equal(await w.locator('.track.item').first().getAttribute('data-track'), '周深 QQ music 1')
  await w.locator('.lookup-field .field-clear').click()
  assert.equal(await w.locator('.search-page mark').count(), 0)
  assert.ok(await input.evaluate(el => el === document.activeElement))
  await picker.selectOption('NC')
  await input.fill('https://music.163.com/#/playlist?id=12345')
  await w.locator('.lookup-direct').waitFor()
  await input.press('Enter')
  await w.locator('.entity-detail').waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await w.locator('.lookup-return').click()
  await input.fill('')
  await type.selectOption('album')
  await picker.selectOption('NC')
  await clearPending()
  await search('早到')
  await w.locator('.tile>button').first().press('Enter')
  await w.locator('.entity-detail').waitFor()
  await app.evaluate(()=>globalThis.finishBatch())
  await w.keyboard.press('Alt+ArrowLeft')
  await w.getByText('早到 NC album 30',{exact:true}).waitFor({state:'attached'})
  assert.equal(await w.locator('.tile strong mark').count(), 30)
  await input.fill('')
  assert.equal(await w.locator('.tile strong').count(), 30)
  assert.equal(await w.locator('.tile strong mark').count(), 0)
  const keys = await type
    .locator('option')
    .evaluateAll((rows) => rows.map((t) => t.value).filter((k) => !k.endsWith('Id')))
  const categoryIcons = {
    music: 'songSearch',
    programSearch: 'episodeSearch',
    artist: 'artistSearch',
    album: 'albumSearch',
    playlist: 'playlistSearch',
    lyricSearch: 'lyricSearch',
    mv: 'videoSearch',
    radio: 'radioSearch',
    user: 'userSearch'
  }
  const selectedIcon = w.locator('.lookup-tabs button[aria-pressed="true"] .category-icon')
  const done = []
  let managed = false
  for (const kind of keys) {
    await type.selectOption(kind)
    // 账号快捷入口依赖当前来源，切源后可能消失。遍历真实来源之前先验证。
    if (await picker.locator('option[value="manage-account"]').count()) {
      const before = await picker.inputValue()
      await picker.focus()
      await picker.selectOption('manage-account')
      const modal = w.locator('.pref-search input')
      await modal.waitFor()
      await w.keyboard.press('Escape')
      await modal.waitFor({ state: 'hidden' })
      await w.mouse.move(3, 3)
      assert.equal(await picker.inputValue(), before)
      assert.equal(await type.inputValue(), kind)
      assert.ok(await picker.evaluate((el) => document.activeElement === el && !el.matches(':hover, :open')))
      managed = true
    }
    const sources = await picker
      .locator('option')
      .evaluateAll((rows) => rows.map((t) => t.value).filter((s) => s !== 'ALL' && s !== 'manage-account'))
    for (const source of sources) {
      current = source + ' ' + kind
      await input.fill('')
      await picker.selectOption(source)
      assert.equal(await picker.inputValue(), source)
      assert.equal(await type.inputValue(), kind)
      await search('样本')
      const title = '样本 ' + current + ' '
      const at = (n) => w.getByText(title + n, { exact: true }).first()
      await at(1).waitFor()
      assert.equal(await at(1).locator('mark.lookup-match').textContent(), '样本', current)
      const icon = source === 'DB' && kind === 'radio' ? 'sourceFilm' : categoryIcons[kind]
      assert.equal(await selectedIcon.getAttribute('data-icon'), icon, current)
      if (kind === 'music' && source === 'NC') {
        const credits = w.locator('.track.item[data-row="0"] .artists .credit')
        assert.deepEqual(await credits.evaluateAll((names) => names.map((el) => ({
          fits: el.clientWidth >= el.scrollWidth,
          readable: el.clientWidth >= 2 * parseFloat(getComputedStyle(el).fontSize)
        }))), [{ fits: true, readable: true }, { fits: false, readable: true }])
      }
      const scroll = w.locator(
        kind === 'music' ? '.search-page .scroll:has(.track.item)' : '.catalogue-scroll'
      )
      await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight))
      await at(31).waitFor({ state: 'attached' })
      assert.equal(await at(31).locator('mark.lookup-match').textContent(), '样本', current)
      const click =
        kind === 'music'
          ? w.locator('.track.item[data-row="30"] .credit').first()
          : w.locator('.catalogue-scroll .tile>button:first-child,.catalogue-scroll .credit').last()
      if (kind === 'user' || (source === 'NC' && ['artist', 'album', 'playlist', 'radio'].includes(kind))) {
        const card = w.locator('.tile').filter({ has: at(31) })
        if (kind === 'user') {
          await card.hover()
          await card.locator('.resource-more').click()
          await w.getByRole('menuitem', { name: '查看封面' }).click()
          await w.locator('.photo-view').waitFor()
          await w.keyboard.press('Escape')
          await w.locator('.photo-view').waitFor({ state: 'detached' })
        }
        await card.locator('.tile-art img').click()
        await w.locator('.entity-detail').waitFor()
        assert.equal(await w.locator('.photo-view').count(), 0)
        await w.keyboard.press('Alt+ArrowLeft')
        await at(31).waitFor({ state: 'attached' })
      }
      await click.scrollIntoViewIfNeeded()
      await click.focus()
      const from = await scroll.evaluate((el) => el.scrollTop)
      await click.press('Enter')
      if (current === 'DB album') {
        const command = await app.evaluate(() => globalThis.opened)
        assert.match(command, /DB.*album.*31|album.*DB.*31/)
        done.push(current)
        continue
      }
      await w.locator('.entity-detail').waitFor()
      await w.keyboard.press('Alt+ArrowLeft')
      await at(31).waitFor({ state: 'attached' })
      await w.waitForFunction(() => document.activeElement?.matches('.credit,.tile>button,.track.item'))
      const after = await scroll.evaluate((el) => el.scrollTop)
      assert.ok(Math.abs(from - after) < 3, current + ' ' + from + ' → ' + after)
      if (kind === 'lyricSearch')
        assert.equal(await w.locator('.lyric-result mark').first().innerText(), '样本')
      done.push(current)
    }
    console.log(kind, sources.join(' '), done.length)
  }
  assert.ok(managed)
  console.log('PASS account settings shortcut, source, focus and suggestion recovery')
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    done.length,
    'provider/category paths, composition, suggestions, 20 stale queries, pasted link, scrolling, navigation and focus'
  )
} catch (e) {
  const w = await app.firstWindow()
  console.error(
    current,
    errors,
    await w.evaluate(() => [document.body.innerText.slice(-240), document.activeElement?.className])
  )
  if (process.env.LIGHTMUSIC_SHOTS)
    await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, 'search-issue.png') })
  throw e
} finally {
  await app.close()
}
