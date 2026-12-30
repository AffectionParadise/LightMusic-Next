// 离线样本验证原生键盘事件、列表作用域和文件保留。
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { guideWave } from '../helpers/guide-wave.mjs'
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-keys-'))
const ids = Array.from({ length: 8 }, (_, i) => 'song-' + i)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  const audio = guideWave(2)
  for (const id of ids) writeFileSync(join(profile.path, id + '.wav'), audio)
  const jobId = (i) => String(i + 1).padStart(64, '0')
  const published = {}
  for (const i of [6, 7]) {
    published[jobId(i)] = join(profile.path, 'download-' + i + '.wav')
    writeFileSync(published[jobId(i)], audio)
    writeFileSync(join(profile.path, 'download-' + i + '.lrc'), 'lyrics')
  }
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      lists: [
        { id: 'local', title: '本地音乐', kind: 'local', ids },
        { id: 'liked', title: '我的收藏', kind: 'collection', ids },
        { id: 'test-list', title: '快捷键歌单', kind: 'playlist', ids }
      ],
      data: Object.fromEntries(
        ids.map((id, i) => [
          id,
          {
            id,
            title: '山谷 Echo ' + i,
            artist: 'River',
            album: 'Rain ' + i,
            path: join(profile.path, id + '.wav'),
            duration: 180
          }
        ])
      ),
      history: ids,
      queue: ids.map((id) => ({ id, key: id })),
      current: ids[0],
      published,
      jobs: ids.map((id, i) => ({
        id: jobId(i),
        title: id,
        kind: 'music',
        state: '中断',
        bytes: 0,
        total: 0,
        ...(i >= 6 && {
          state: '已完成',
          format: 'wav',
          bytes: audio.length,
          total: audio.length,
          fileName: 'download-' + i + '.wav',
          lyricFormat: 'lrc',
          batchId: 'keyboard-group',
          batchName: '快捷键测试'
        })
      })),
      prefs: {
        language: 'zh',
        theme: 'default',
        followOS: false,
        reduce: false,
        autoResume: false,
        autoCheckUpdates: false,
        onlineLyrics: false,
        hotSearch: false,
        suggest: false
      }
    })
  )
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output']
  })
  const w = await app.firstWindow()
  const cdp = await w.context().newCDPSession(w)
  const compose = (text) => cdp.send('Input.imeSetComposition', {
    text, selectionStart: text.length, selectionEnd: text.length
  })
  w.setDefaultTimeout(5500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.waitForSelector('main:not(.reduce)')
  const win = await app.browserWindow(w)
  await win.evaluate((win) => win.setContentSize(1100, 800))
  await app.evaluate(({ ipcMain }) => {
    globalThis.fetch = async (input) => {
      if (!new URL(input.url || input).pathname.endsWith('/album/123')) return new Response('', { status: 503 })
      const album = { id: 123, name: '风景', artist: { name: 'River', id: 99 }, size: 8 }
      return Response.json({
        code: 200,
        album,
        songs: Array.from({ length: 8 }, (_, i) => ({
          id: i + 1, name: 'Song ' + i, ar: [album.artist], al: album, dt: 180000
        }))
      })
    }
    ipcMain.removeHandler('lookup')
    ipcMain.handle('lookup', (_, id, { source }) => ({
      items: [],
      responded: 1,
      ended: [source],
      more: false,
      failed: [],
      issues: {},
      songs: Array.from({ length: 8 }, (_, i) => ({
        source: 'NC',
        id: 'NC' + i,
        title: 'Echo ' + i,
        artist: 'River',
        duration: 180 + i,
        format: 'NC'
      }))
    }))
  })
  const go = (name) => w.locator('aside').getByRole('button', { name, exact: true }).first().click()
  const frame = () =>
    w.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    )
  const state = () => w.evaluate(() => window.light.initial())
  const key = async (shortcut) => {
    await w.keyboard.press(shortcut)
    await frame()
  }
  const cases = [
    ['本地音乐', '.local-music .item[data-row]', '.selected', 'local'],
    ['快捷键歌单', '.item[data-row]', '.selected', 'test-list'],
    ['我的收藏', '.item[data-row]', '.selected', 'liked'],
    ['播放队列', '.queue-full .queue-entry', '[aria-selected=true]', 'queue'],
    ['播放历史', '.hist-row', '[data-picked=true]', 'history'],
    ['下载管理', '.jobs .job', '[data-selected=true]', 'jobs'],
    ['搜索', '.search-page .track.item', '.selected', 'search'],
    ['专辑', '.resource-song', '.selected', 'album']
  ]
  for (const [name, selector, picked, id] of cases) {
    if (id === 'search') {
      await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
      const query = w.locator('.search-page .lookup-field input')
      await query.fill('echo')
      await query.press('Enter')
    } else if (id === 'album') {
      await w.getByLabel('搜索类型', { exact: true }).selectOption('albumId')
      const query = w.getByLabel('输入专辑 ID', { exact: true })
      await query.fill('https://music.163.com/#/album?id=123')
      await query.press('Enter')
    } else await go(name)
    const rows = w.locator(selector)
    await rows.nth(5).waitFor()
    await w.waitForTimeout(260)
    const total = await rows.count()
    assert.ok(total >= 7, name + ' fixture')
    const count = async (n, label) =>
      assert.equal(await w.locator(selector + picked).count(), n, name + ' ' + label)
    const click = async (i, ...modifiers) => {
      await rows.nth(i).click({ modifiers, position: { x: 5, y: 9 } })
      await frame()
    }
    await click(1)
    await key('Control+f')
    await w.locator('input:focus').waitFor()
    await key('Control+a')
    await count(1, 'input selection is local')
    if (!(await w.locator('input:focus').inputValue())) {
      await key('Delete')
      await count(1, 'input delete is local')
      assert.equal(await w.locator('dialog.decision').count(), 0)
      await compose('pin')
      await frame()
      assert.equal(await w.locator('input:focus').inputValue(), 'pin')
      await count(1, 'preedit keeps selection')
      await w.evaluate(() => {
        for (const key of ['Escape', 'Enter', 'ArrowDown', 'Delete', 'a', 'i']) {
          document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
            key, ctrlKey: key === 'a' || key === 'i', keyCode: 229, cancelable: true, bubbles: true
          }))
        }
      })
      await compose('')
      await frame()
      assert.equal(await w.locator('input:focus').inputValue(), '')
      await count(1, 'cancelled composition keeps selection')
      assert.equal(await w.locator('dialog.decision').count(), 0)
    }
    await click(1)
    await click(3, 'Control')
    await count(2, 'Ctrl+click')
    await click(4, 'Shift')
    await count(2, 'Shift+click')
    await click(0, 'Control', 'Shift')
    await count(5, 'Ctrl+Shift+click')
    await key('Control+a')
    await key('Control+a')
    await count(total, 'repeat select all')
    await key('Control+i')
    await count(0, 'invert')
    await click(2)
    await key('Escape')
    await count(0, 'clear')
    await key('Space')
    await count(1, 'space')
    await key('Shift+ArrowDown')
    await count(2, 'extend')
    await key('Shift+ArrowUp')
    await count(1, 'contract')
    await key('End')
    await key('Shift+Home')
    await count(total, 'range to first')
    await key('Escape')
    await click(1)
    // 队列用容器代理键盘焦点，其他入口由行本身接收快捷键。先区分点选失焦与菜单未呈现。
    const owner = id === 'queue' ? w.locator('.queue-full .queue-list') : rows.nth(1)
    const focused = await owner.evaluate((el) => el === document.activeElement)
    assert.ok(focused, name + ' Shift+F10 前焦点未落在列表键盘入口')
    await key('Shift+F10')
    try {
      await w.locator('.popup-menu').first().waitFor()
    } catch (error) {
      console.error(name, 'Shift+F10 后', await w.evaluate(() => ({
        focus: document.activeElement?.className,
        menus: document.querySelectorAll('.popup-menu').length,
        active: document.hasFocus()
      })))
      throw error
    }
    await key('Control+a')
    await key('Delete')
    await key('Escape')
    await w.locator('.popup-menu').first().waitFor({ state: 'hidden' })
    await count(1, 'menu isolation')
    assert.equal(
      await rows.evaluateAll((items) => items.some((row) => window.getSelection()?.containsNode(row, true))),
      false,
      name + ' menu selected underlying rows'
    )
    await click(2)
    const snapshot = async () => {
      const s = await state()
      if (id === 'queue') return s.queue.map((q) => q.key)
      if (id === 'jobs') return s.jobs.map((j) => j.id)
      if (id === 'history') return s.history
      return s.lists.find((list) => list.id === (id === 'album' || id === 'search' ? 'liked' : id)).ids
    }
    const before = await snapshot()
    const selectedKey = id === 'queue' ? await rows.nth(2).getAttribute('data-key') : undefined
    await w.evaluate(() => {
      for (const flags of [{ repeat: true }, { isComposing: true }, { keyCode: 229 }]) {
        document.activeElement.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true, ...flags })
        )
      }
    })
    for (const combo of ['Control+Delete', 'Shift+Delete', 'Alt+Delete']) await key(combo)
    assert.deepEqual(await snapshot(), before, name + ' modified Delete')
    assert.equal(await w.locator('dialog.decision').count(), 0)
    await key('Delete')
    if (id === 'jobs') {
      const dialog = w.locator('dialog.decision')
      await dialog.waitFor()
      assert.equal(await dialog.locator('[data-answer^=trash]').count(), 0)
      await dialog.locator('[data-answer=cancel]').click()
      await dialog.waitFor({ state: 'hidden' })
      assert.deepEqual(await snapshot(), before)
      await rows.nth(2).press('Delete')
      await dialog.locator('[data-answer=confirm]').click()
      await dialog.waitFor({ state: 'hidden' })
    }
    const readonly = id === 'album' || id === 'search'
    let after = await snapshot()
    const deadline = Date.now() + 4000
    while (!readonly && before.length === after.length && Date.now() < deadline) {
      await frame()
      after = await snapshot()
    }
    assert.equal(after.length, before.length - Number(!readonly), name + ' remove')
    if (readonly) assert.deepEqual(after, before)
    if (id === 'queue') {
      assert.ok(after.includes(ids[0]))
      assert.deepEqual(after, before.filter((k) => k !== selectedKey))
    }
    if (id === 'test-list') assert.ok((await state()).lists.find((l) => l.id === 'liked').ids.length === 8)
    if (id === 'jobs') {
      const group = w.locator('.dl-group')
      const pick = group.getByRole('button', { name: '选择整组' })
      const toggle = group.locator('[aria-expanded]')
      const dialog = w.locator('dialog.decision[open]')
      const remove = w.getByRole('button', { name: '移除选中记录', exact: true })
      const review = async () => {
        await dialog.waitFor()
        const options = dialog.getByRole('radio')
        assert.equal(await options.count(), 2)
        assert.ok(await options.first().isChecked())
        assert.ok(await options.last().isEnabled())
        assert.ok(await dialog.locator('[data-answer=cancel]').evaluate((el) => el === document.activeElement))
        return dialog.innerText()
      }
      const cancel = async () => {
        await key('Escape')
        await dialog.waitFor({ state: 'hidden' })
        assert.deepEqual(await snapshot(), after)
      }
      await pick.click()
      await count(2, 'select group')
      await w.locator('.dl-slot:has(.dl-group) .job:focus').waitFor()
      await key('Shift+ArrowDown')
      await count(2, 'group anchor')
      await remove.click()
      const buttonPrompt = await review()
      await cancel()
      await pick.click()
      await key('Delete')
      assert.equal(await review(), buttonPrompt)
      await cancel()
      await toggle.click()
      await pick.click()
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
      await key('Delete')
      assert.equal(await review(), buttonPrompt)
      await cancel()
      await key('Control+i')
      await count(after.length - 2, 'invert after closing prompt')
      await toggle.click()
      await toggle.click({ button: 'right' })
      await w.getByRole('menuitem', { name: '选择整组' }).click()
      await w.locator('.dl-slot:has(.dl-group) .job:focus').waitFor()
      await key('Delete')
      assert.equal(await review(), buttonPrompt)
      await dialog.locator('[data-answer=confirm]').click()
      await dialog.waitFor({ state: 'hidden' })
      const undo = w.getByRole('button', { name: '撤销移除记录' })
      await undo.waitFor()
      assert.deepEqual(await snapshot(), after.filter((id) => !published[id]))
      for (const i of [6, 7]) {
        assert.deepEqual(readFileSync(published[jobId(i)]), audio)
        assert.equal(readFileSync(join(profile.path, 'download-' + i + '.lrc'), 'utf8'), 'lyrics')
      }
      await undo.click()
      await pick.waitFor()
      assert.deepEqual((await snapshot()).sort(), after.slice().sort())
      await w.getByRole('checkbox', { name: '全选当前任务' }).check()
      await key('Delete')
      await review()
      await cancel()
      console.log('PASS download group, collapsed group, menu, header, button parity, media, lyrics and undo')
    }
    for (const track of ids) assert.deepEqual(readFileSync(join(profile.path, track + '.wav')), audio)
    console.log('PASS', name, 'selection, focus, menu, removal scope and unchanged audio')
  }
  // 保留专辑详情再离开搜索，后台详情不应截断前台列表的组合键和引导。
  await go('本地音乐')
  const localRows = w.locator('.local-music .item[data-row]')
  const localSelected = w.locator('.local-music .item[data-row].selected')
  const field = w.getByLabel('搜索本地音乐', { exact: true })
  await localRows.nth(1).click({ position: { x: 5, y: 9 } })
  await key('Control+a')
  assert.equal(await localSelected.count(), await localRows.count(), '后台专辑不影响本地全选')
  await key('Control+i')
  assert.equal(await localSelected.count(), 0, '后台专辑不影响本地反选')
  await field.fill('Echo')
  await localRows.first().click({ position: { x: 5, y: 9 } })
  await go('本地音乐')
  assert.equal(await field.inputValue(), 'Echo', '重复进入本地曲库保留查询')
  assert.equal(await localSelected.count(), 1, '重复进入本地曲库保留选区')
  const searchTab = w.locator('aside .nav').filter({ hasText: '搜索' })
  await searchTab.click()
  await w.locator('.resource-song').nth(5).waitFor()
  // 专辑详情隐藏搜索表单。先退出详情，再从编号页返回关键词搜索。
  await w.locator('.search-page .result-back:visible').first().click()
  await w.locator('.lookup-tabs .lookup-return').click()
  await w.locator('.lookup-tabs button[data-kind="music"][aria-pressed=true]').waitFor()
  const picker = w.locator('.search-page .source-picker select')
  const nextSource = (await picker.inputValue()) === 'KG' ? 'NC' : 'KG'
  await go('本地音乐')
  await field.fill('Echo')
  await localRows.first().click({ position: { x: 5, y: 9 } })
  await w.evaluate(defaultSource => window.light.send({
    type: 'settings', patch: { rememberSources: false, defaultSource }
  }), nextSource)
  await w.waitForFunction(async value => (await window.light.initial()).prefs.defaultSource === value, nextSource)
  await frame()
  assert.equal(await field.inputValue(), 'Echo', '更改后台搜索音源保留本地查询')
  assert.equal(await localSelected.count(), 1, '更改后台搜索音源保留本地选区')
  await searchTab.click()
  assert.equal(await picker.inputValue(), nextSource, '回到搜索使用新音源')
  console.log('PASS 曲库、后台目录和默认音源的操作范围')
  assert.deepEqual(errors, [])
} finally {
  await app?.close()
  profile.remove()
}
