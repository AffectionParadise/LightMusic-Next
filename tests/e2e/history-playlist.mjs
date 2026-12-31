import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-history-save-'))
const tracks = ['春风', '夏夜', '秋日', '旧记录'].map((title, i) => ({
  id: 'NC-' + (i + 11),
  title,
  artist: 'Sample',
  duration: 125,
  format: 'NC',
  source: 'NC',
  remote: { id: String(i + 11) }
}))
const base = Date.now() - 3600000
const record = [1, 0, 1, 2, 1, 2, 0, 2, 1, 0]
const historyLog = record.map((n, i) => {
  const started = base + i * 180000
  return {
    ...tracks[n],
    key: 'e' + (i + 1),
    album: '',
    started,
    updated: started + 120000,
    ms: 120000,
    position: 120,
    start: 0,
    covered: 120,
    end: 'ended',
    slots: {},
    origin: 'Sample'
  }
})
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
    ],
    history: [...tracks.map((t) => t.id), 'NC-15'],
    historyLog,
    historyLegacy: [],
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    prefs: {
      mode: 102,
      followOS: false,
      theme: 'default',
      reduce: false,
      autoResume: false,
      hotSearch: false,
      onlineLyrics: false,
      suggest: false,
      autoCheckUpdates: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(7200)
  await w.waitForSelector('main')
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  const read = () => w.evaluate(() => window.light.initial())
  await w.getByRole('button', { name: '播放历史', exact: true }).first().click()
  await w.locator('.hist-row').first().waitFor()
  const selectAll = w.getByRole('button', { name: '全选', exact: true })
  const trigger = w.locator('.hist-batch').getByRole('button', { name: '保存为歌单' })
  const dialog = w.locator('.hist-create')
  const field = dialog.getByRole('textbox')
  const save = dialog.locator('button[type="submit"]')
  const group = dialog.getByRole('radiogroup', { name: '生成方式' })
  const open = async () => {
    await trigger.click()
    await field.waitFor()
    assert.ok(
      await field.evaluate(
        (el) =>
          document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length
      )
    )
    assert.ok(await group.getByRole('radio', { name: '按列表去重' }).isChecked())
    assert.equal(await group.getByRole('radio').count(), 4)
    assert.equal(await dialog.locator('.playlist-choices-heading span').innerText(), '10 条播放记录')
  }
  const closed = async () => {
    await dialog.waitFor({ state: 'detached' })
    assert.ok(
      await trigger.evaluate((el) => document.activeElement === el),
      'restore focus to the selected batch action'
    )
  }
  // 最近视图包含一首无日期曲目和一条缺失的曲库记录。
  await selectAll.click()
  await trigger.click()
  await dialog.getByText('有 1 条记录的曲目不在曲库中，将跳过').waitFor()
  await field.fill('旧记录')
  await group.getByText('按播放先后').click()
  assert.equal(await dialog.locator('footer strong').innerText(), '4')
  await save.click()
  await closed()
  const initial = await read()
  assert.deepEqual(
    initial.lists.find((l) => l.title === '旧记录')?.ids,
    [3, 2, 1, 0].map((i) => tracks[i].id)
  )

  await w.locator('.hist-tabs button').nth(1).click()
  await w.locator('.hist-body:not([inert]) .hist-day').first().waitFor()
  await selectAll.click()
  await open()
  await field.fill('   ')
  assert.ok(await save.isDisabled())
  await field.press('Enter')
  assert.ok(await dialog.isVisible())
  await field.press('Escape')
  await closed()
  assert.deepEqual((await read()).lists, initial.lists)

  // 时间线按新到旧排列，同频曲目保持在该视图中首次出现的顺序。
  for (const [name, ids] of [
    ['按列表去重', [0, 1, 2]],
    ['保留重复', [...record].reverse()],
    ['按播放先后', record],
    ['按播放次数', [1, 0, 2]]
  ]) {
    await open()
    await field.fill('  ' + name + '  ')
    if (name === '保留重复') {
      await field.press('Tab')
      const clear = dialog.getByRole('button', { name: '清空歌单名称' })
      assert.ok(await clear.evaluate(el => el === document.activeElement))
      await w.keyboard.press('Tab')
      assert.ok(await group.getByRole('radio', { checked: true }).evaluate(el => el === document.activeElement))
      await w.keyboard.press('ArrowRight')
    } else if (name !== '按列表去重') await group.getByText(name, { exact: true }).click()
    assert.ok(await group.getByRole('radio', { name }).isChecked())
    assert.equal(await dialog.locator('footer strong').innerText(), String(ids.length))
    if (name === '按列表去重') await field.press('Enter')
    else await save.click()
    await closed()
    assert.deepEqual(
      (await read()).lists.find((l) => l.title === name)?.ids,
      ids.map((i) => tracks[i].id),
      name
    )
  }
  await open()
  await w.emulateMedia({ forcedColors: 'active' })
  const close = dialog.getByRole('button', { name: '关闭', exact: true })
  await close.focus()
  assert.notEqual(await field.evaluate((el) => getComputedStyle(el).outlineStyle), 'none')
  assert.ok(
    await close.evaluate(
      (el) =>
        getComputedStyle(el.querySelector('i')).backgroundColor !== getComputedStyle(el).backgroundColor
    ),
    'close glyph remains visible in forced colors'
  )
  await close.click()
  await closed()
  await w.emulateMedia({ forcedColors: 'none' })
  await open()
  await field.fill('临时名称')
  await send({
    type: 'settings',
    patch: { theme: 'day', language: 'en', reduce: true, appearanceMode: 'light' }
  })
  await dialog.getByRole('radio', { name: 'Most played' }).waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    win.setContentSize(690, 490)
    win.webContents.setZoomFactor(1.5)
  })
  // 系统分数缩放时客户区物理尺寸取整。
  await w.waitForFunction(() => innerWidth <= 465)
  assert.equal(await field.inputValue(), '临时名称')
  assert.ok(
    await dialog.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const body = el.querySelector('.hist-create-body')
      const last = body.querySelector('label:last-child').getBoundingClientRect()
      return (
        rect.top >= 0 &&
        rect.bottom <= innerHeight &&
        body.scrollHeight <= body.clientHeight &&
        last.bottom + 8 <= el.querySelector('footer button').getBoundingClientRect().top &&
        [el, body, ...body.querySelectorAll('label')].every((node) => node.scrollWidth <= node.clientWidth)
      )
    }),
    'visible choices and actions in a compact window at 150%'
  )
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await dialog.waitFor({ state: 'detached' })
  const final = await read()
  assert.equal(final.lists.length, initial.lists.length + 4)
  for (const key of ['queue', 'current', 'session', 'history'])
    assert.deepEqual(final[key], initial[key], key)
  console.log(
    'PASS history playlist · order, repeats, ties, counts, keyboard, focus, cancel and compact English layout'
  )
} finally {
  await app.close()
  profile.remove()
}
