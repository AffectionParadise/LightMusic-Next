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
