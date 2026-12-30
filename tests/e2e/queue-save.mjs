import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-queue-save-'))
const tracks = ['Spring', 'Summer', 'Fall'].map((title, i) => ({
  id: 'NC-' + (i + 11),
  title,
  artist: 'Sample',
  duration: 125,
  format: 'NC',
  source: 'NC',
  remote: { id: String(i + 11) }
}))
const queue = [0, 1, 0, 2, 0].map((i, n) => ({ id: tracks[i].id, key: 'k' + n }))
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    prefs: {
      mode: 102,
      theme: 'default',
      followOS: false,
      autoResume: false,
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      onlineLyrics: false
    },
    lists: [
      { id: 'local', title: '本地音乐', ids: [], kind: 'local' },
      { id: 'liked', title: '我喜欢', ids: [], kind: 'collection' }
    ],
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    queue,
    current: 'k1'
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  const edit = async (action, keys) =>
    send({ type: 'queueEdit', action, keys, version: (await read()).queueView.version })
  const panel = w.locator('.queue-panel')
  const trigger = w.locator('.queue-trigger:visible').first()
  const dialog = w.locator('.saveQueue .dialog')
  const field = dialog.locator('input.name')
  const save = dialog.locator('button[type=submit]')
  const all = dialog.getByRole('radio', { name: '全部队列' })
  const next = dialog.getByRole('radio', { name: '接下来' })
  const open = async (en = false) => {
    await trigger.click()
    await panel.getByRole('button', { name: en ? 'Manage queue' : '整理队列', exact: true }).click()
    await w
      .getByRole('menuitem', {
        name: en ? 'Save queue as playlist' : '队列另存为歌单',
        exact: true
      })
      .click()
    await field.waitFor()
    assert.ok(await field.evaluate((el) => el === document.activeElement))
    assert.ok(await save.isDisabled())
  }
  const closed = async () => {
    await dialog.waitFor({ state: 'detached' })
    assert.ok(await panel.evaluate((el) => !el.closest('[inert]')), '另存结束后应回到队列')
    assert.ok(await panel.locator('.qb-manage').evaluate((el) => el === document.activeElement), '返回队列整理按钮')
    await w.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })
    assert.ok(await trigger.evaluate((el) => el === document.activeElement), '队列关闭后返回播放栏')
  }
  await edit('next', ['k3'])
  const initial = await read()
  assert.deepEqual(initial.queueView.upcoming, ['k3', 'k2', 'k4'])
  await open()
  assert.ok(await all.isChecked())
  assert.deepEqual(await dialog.locator('.playlist-choice-count').allInnerTexts(), ['5 首', '3 首'])
  await field.fill('    ')
  assert.ok(await save.isDisabled())
  await field.fill('  完整队列  ')
  await field.press('Enter')
  await closed()
  assert.deepEqual(
    (await read()).lists.find((l) => l.title === '完整队列').ids,
    queue.map((e) => e.id)
  )

  await open()
  await field.fill('待播顺序')
  await field.press('Tab')
  // 有内容时清空键进入 Tab 顺序。先确认焦点，再由键盘进入单选组。
  const clear = dialog.getByRole('button', { name: '清空歌单名', exact: true })
  assert.ok(await clear.evaluate(el => el === document.activeElement))
  await w.keyboard.press('Tab')
  assert.ok(await all.evaluate(el => el === document.activeElement))
  await w.keyboard.press('ArrowRight')
  assert.ok(await next.isChecked())
  assert.ok(await next.evaluate(el => el === document.activeElement))
  assert.equal(await field.inputValue(), '待播顺序')
  await save.click()
  await closed()
  const saved = await read()
  assert.deepEqual(saved.lists.find((l) => l.title === '待播顺序').ids, [
    tracks[2].id,
    tracks[0].id,
    tracks[0].id
  ])
  assert.equal(saved.session, initial.session)
  assert.equal(saved.current, initial.current)
  assert.deepEqual(saved.queue, initial.queue)
  console.log('PASS order, duplicates, keyboard selection, playlist name and playback session')

  await open()
  await field.fill('保持草稿')
  await next.check()
  await edit('remove', ['k2', 'k3', 'k4'])
  await dialog.getByText('暂无已排定的待播曲目').waitFor()
  assert.ok(await next.isDisabled())
  assert.ok(await save.isDisabled())
  await field.press('Enter')
  assert.ok(await dialog.isVisible())
  await all.check()
  assert.ok(await save.isEnabled())
  await dialog.getByRole('button', { name: '取消' }).click()
  await closed()
  assert.deepEqual((await read()).lists, saved.lists)

  await send({ type: 'settings', patch: { theme: 'day', language: 'en', reduce: true } })
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    win.setContentSize(690, 490)
  })
  await open(true)
  assert.ok(await dialog.getByRole('radio', { name: 'Up next' }).isDisabled())
  assert.ok(await dialog.getByRole('radio', { name: 'Entire queue' }).isChecked())
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    win.webContents.setZoomFactor(1.5)
  })
  await w.waitForFunction(() => innerWidth <= 465)
  assert.ok(
    await dialog.evaluate((el) =>
      [...el.querySelectorAll('.body, form, label, .playlist-choice-title')].every(
        (node) => node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1
      )
    )
  )
  await w.keyboard.press('Escape')
  await closed()
  console.log('PASS empty upcoming, live changes, cancel, focus restoration and narrow English layout')
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    win.webContents.setZoomFactor(1)
  })
  await trigger.click()
  await panel.getByRole('button', { name: 'Open full queue' }).click()
  const manage = w.locator('.queue-full').getByRole('button', { name: 'Manage queue' })
  await manage.click()
  await w.getByRole('menuitem', { name: 'Save queue as playlist' }).click()
  await field.waitFor()
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert.ok(await manage.evaluate((el) => el === document.activeElement))
  console.log('PASS full queue focus restoration')
} finally {
  await app.close()
  profile.remove()
}
