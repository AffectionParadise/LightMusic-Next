// Real Electron sessions, private library and synthetic 30-second WAVs.
// The renderers and output stay hidden and muted.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
const folder = mkdtempDisposableSync(join(tmpdir(), 'lm-queue-review-'))
const root = folder.path
const tracks = [...'ABCD'].map((key, i) => {
  const id = key.toLowerCase().repeat(64)
  const path = join(root, key + '.wav')
  const wav = Buffer.alloc(44 + 48000 * 2 * 30)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(48000, 24)
  wav.writeUInt32LE(96000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  for (let k = 44; k < wav.length; k += 2)
    wav.writeInt16LE(Math.round(900 * Math.sin(((k - 44) * (i + 2)) / 134)), k)
  writeFileSync(path, wav)
  return {
    id,
    path,
    filename: key + '.wav',
    format: 'WAV',
    title: key,
    artist: 'Synthetic',
    duration: 30,
    qualityChecked: true
  }
})
writeFileSync(
  join(root, 'library.json'),
  JSON.stringify({
    version: 1,
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: tracks.map((t) => t.id) },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
    ],
    queue: tracks.map((t) => ({ id: t.id, key: t.title })),
    current: 'A',
    prefs: {
      mode: 104,
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      reduce: true,
      hotSearch: false,
      suggest: false,
      output: 'browser',
      theme: 'default',
      followOS: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: root, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  let w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  await w.waitForSelector('main')
  const send = async (c) => {
    await w.evaluate((c) => window.light.send(c), c)
    await w.waitForTimeout(65)
  }
  const state = () => w.evaluate(() => window.light.initial())

  const mode = (mode, round = true) =>
    send({ type: 'settings', patch: { mode, shuffleRoundNoRepeat: round, transition: 'normal' } })
  const edit = async (action, keys, extra = {}) =>
    send({ type: 'queueEdit', action, keys, version: (await state()).queueView.version, ...extra })
  const wait = async (fn, label) => {
    for (let i = 0; i < 90; i++) {
      const s = await state()
      if (fn(s)) return s
      await w.waitForTimeout(65)
    }
    const s = await state()
    throw Error(
      JSON.stringify({
        label,
        current: s.current,
        session: s.session,
        error: s.error,
        next: s.nextKey,
        playing: s.playing,
        time: s.time,
        mode: s.prefs.mode,
        order: s.queueView
      })
    )
  }
  const ids = tracks.map((t) => t.id)
  const sequence = async () => (await state()).queue.map((e) => e.key)
  const start = async (index = 0) => {
    await send({ type: 'play', ids, index })
    const s = await wait((s) => s.playing && s.time > 0.1 && !s.error, 'start')
    return s.queue.map((e) => e.key)
  }
  const end = async () => {
    const s = await state()
    await send({ type: 'seek', session: s.session, time: 29.3 })
    return wait((x) => (x.session !== s.session && x.playing && x.time > 0.1) || !x.playing, 'end')
  }
  const keys = (w) =>
    w.locator('.queue-entry[aria-selected=true]').evaluateAll((els) => els.map((e) => e.dataset.key))
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const open = async () => {
    await w.locator('.queue-trigger:visible').first().click()
    await w.locator('.queue-panel').waitFor()
  }
  const panel = w.locator('.queue-panel')
  const cmd = async (text) => {
    await w.keyboard.press('Control+k')
    const box = w.locator('dialog.command-palette').getByRole('combobox')
    await box.fill(text)
    await box.press('Enter')
    await box.waitFor({ state: 'hidden' })
  }
  const button = (root, name) => root.getByRole('button', { name, exact: true }).first()
  const [a, b, c, d] = await start()
  const picked = (await state()).nextKey === d ? c : d
  await cmd('queue --next #' + (picked === d ? '4' : '3'))
  await wait((s) => s.nextKey === picked, 'command next')
  assert.deepEqual(await sequence(), [a, b, c, d])
  await send({ type: 'next' })
  await wait((s) => s.current === picked && s.time > 0.1 && s.playing, 'manual next')
  await open()
  await button(panel, '全部').click()
  const search = panel.locator('.filter input')
  await search.fill('#1')
  assert.equal(await panel.locator('.filter small').innerText(), '1/1')
  await search.press('Enter')
  assert.deepEqual(await keys(w), [])
  await panel.locator('[data-key="' + a + '"] strong').click()
  await button(panel, '打开完整队列').click()
  const page = w.locator('.queue-full')
  await page.waitFor()
  assert.equal(await page.locator('.filter input').inputValue(), '#1')
  await send({ type: 'reverse' })
  assert.deepEqual(await keys(w), [a])
  await page.locator('.filter input').press('Escape')
  await button(page, '移出队列').click()
  await wait((s) => s.queue.length === 3, 'keyed remove')
  assert.ok(!(await sequence()).includes(a))
  await send({ type: 'dedupe' })
  await edit('undo')
  assert.deepEqual(await sequence(), [d, c, b, a])
  await edit('redo')
  assert.ok(!(await sequence()).includes(a))
  await edit('undo')
  await edit('undo')
  assert.deepEqual(await sequence(), [a, b, c, d])
  console.log('PASS command, handoff, find, selection across external edit, remove, no-op, undo and redo')
  {
    await edit('release', (await state()).queueView.pins)
    await mode(103)
    const [A, B, C, D] = await start()
    await open()
    const manage = async (name) => {
      await button(panel, '整理队列').click()
      await w.locator('.qb-menu [role="menuitem"]').filter({ hasText: name }).first().click()
    }
    await button(panel, '全部').click()
    const row = (k) => panel.locator('.queue-entry[data-key="' + k + '"]')
    const grid = panel.locator('.queue-list')
    await row(B).locator('strong').click()
    await row(C)
      .locator('strong')
      .click({ modifiers: ['Shift'] })
    assert.deepEqual(await keys(panel), [B, C])
    await w.keyboard.press('Alt+ArrowUp')
    await wait((s) => s.queue[0].key === B, 'Alt reorder')
    assert.deepEqual(await sequence(), [B, C, A, D])
    await w.keyboard.press('Control+z')
    await wait((s) => s.queue[0].key === A, 'ctrl z')
    await w.keyboard.press('Escape')
    await row(C).dragTo(row(A), { targetPosition: { x: 80, y: 5 } })
    await wait((s) => s.queue[0].key === C, 'drag reorder')
    await grid.focus()
    await grid.press('Control+z')
    await wait((s) => s.queue[0].key === A, 'undo drag')
    await grid.press('Escape')
    await grid.press('Home')
    await grid.press('ArrowDown')
    await grid.press('Space')
    assert.deepEqual(await keys(panel), [B])
    await grid.press('Shift+F10')
    await w.getByRole('menuitem', { name: '下一首播放', exact: true }).click()
    await wait((s) => s.queueView.pins[0] === B, 'keyboard priority')
    await send({ type: 'append', ids: [ids[1]] })
    await manage('队列去重')
    await wait((s) => s.queue.length === 4, 'dedupe menu')
    await grid.focus()
    await grid.press('Control+z')
    await wait((s) => s.queue.length === 5, 'undo dedupe')
    await grid.press('Control+y')
    await wait((s) => s.queue.length === 4, 'redo dedupe')
    console.log('PASS range, keyboard, drag, menu priority, exact dedupe, undo and redo')
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith('#main'))
        .setContentSize(690, 490)
    )
    await send({ type: 'settings', patch: { language: 'en', theme: 'day', followOS: false } })
    await w.waitForTimeout(400)
    const fits = async (scope) => {
      for (const part of ['.queue-foot', '.queue-heading', '.queue-bar']) {
        const delta = await scope.locator(part).evaluate((el) => el.scrollWidth - el.clientWidth)
        assert.ok(delta <= 1, part + ' overflow ' + delta)
      }
      assert.ok(await scope.locator('.queue-list').evaluate((el) => el.clientHeight >= 40))
    }
    await fits(panel)
    await button(panel, 'Open full queue').click()
    await w.locator('.queue-full').waitFor()
    await w.waitForTimeout(350)
    await fits(w.locator('.queue-full'))
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith('#main'))
        .setContentSize(1050, 760)
    )
    await send({ type: 'settings', patch: { language: 'zh', theme: 'default' } })
    await edit('release', [B])
    console.log('PASS English day theme, narrow queue popup and full layout')
  }
  for (const [id, round] of [
    [100, true],
    [101, true],
    [102, true],
    [103, true],
    [104, true],
    [104, false]
  ]) {
    await mode(id, round)
    const [A, B, C, D] = await start()
    await edit('next', [B, C])
    await edit('next', [D])
    await send({ type: 'append', ids: [ids[2]] })
    let s = await state()
    assert.equal(s.prefs.mode, id)
    assert.equal(s.prefs.shuffleRoundNoRepeat, round)
    assert.equal(s.queueView.next, D)
    assert.equal(s.nextKey, id === 100 ? undefined : id === 101 ? A : D)
    const after = await end()
    if (id === 100) {
      assert.equal(after.playing, false)
      assert.equal(after.current, A)
    } else assert.equal(after.current, id === 101 ? A : D)
    if (id === 100 || id === 101) {
      await edit('once')
      if (!after.playing) await send({ type: 'toggle' })
      await wait((s) => s.playing && s.time > 0.1 && s.time < 28, 'resume')
      assert.equal((await state()).nextKey, D)
      assert.equal((await end()).current, D)
    }
    assert.deepEqual((await state()).queueView.pins, [B, C])
    await send({ type: 'next' })
    await wait((s) => s.current === B && s.time > 0.1 && s.playing, 'manual B')
    await send({ type: 'next' })
    await wait((s) => s.current === C && s.time > 0.1 && s.playing, 'manual C')
    await send({ type: 'previous' })
    assert.equal((await state()).current, B)
    await send({ type: 'next' })
    assert.equal((await state()).current, C)
    await edit('remove', [C, A])
    assert.equal((await state()).current, C)
    await edit('undo')
    const old = await state()
    await edit('clear')
    assert.equal((await state()).playing, false)
    await edit('undo')
    s = await state()
    assert.equal(s.current, C)
    assert.equal(s.playing, false)
    assert.ok(Math.abs(s.time - old.time) < 0.5)
    console.log(
      'PASS mode',
      id,
      'round',
      round,
      'auto, priority, append, step, back, protected batch, clear and restore'
    )
  }
  await mode(102)
  await start(3)
  assert.equal((await end()).playing, false)
  await mode(103)
  const [A, B, C, D] = await start(3)
  assert.equal((await end()).current, A)
  await edit('done')
  assert.equal((await end()).current, B)
  assert.ok(!(await sequence()).includes(A))
  await edit('next', [D])
  await edit('save', [], { name: 'test queue' })
  await edit('remove', [C, D])
  await edit('restore', [], { name: 'test queue' })
  assert.equal((await state()).playing, false)
  assert.equal((await state()).nextKey, D)
  await app.close()
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  w = await app.firstWindow()
  await w.waitForSelector('main')
  const back = await state()
  assert.equal(back.nextKey, D)
  assert.equal(back.current, B)
  assert.deepEqual(back.queueView.saved, ['test queue'])
  assert.equal(back.playing, false)
  await edit('forget', [], { name: 'test queue' })
  assert.deepEqual((await state()).queueView.saved, [])
  assert.deepEqual(errors, [])
  console.log('PASS sequence and loop boundary, remove after track, snapshot, restart, forget')
} finally {
  await app.close()
  folder.remove()
}
