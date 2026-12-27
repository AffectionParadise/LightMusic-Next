// Real Electron sessions, private library and synthetic 30-second WAVs.
// The renderers and output stay hidden and muted.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
const review = process.argv.includes('--review')
const missing = process.argv.includes('--missing')
const consecutive = process.argv.includes('--skip-limit')
const benchSize = Number(process.argv.find((a) => a.startsWith('--benchmark='))?.split('=')[1])
if (benchSize && ![1000, 10000, 100000].includes(benchSize))
  throw Error('Expected 1000, 10000 or 100000 entries')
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
  if (!(missing && key === 'B') && !(consecutive && ['B','C'].includes(key))) writeFileSync(path, wav)
  return {
    id,
    path,
    filename: key + '.wav',
    format: 'WAV',
    title:
      review && key === 'C'
        ? 'A (Live)'
        : review && key === 'B'
          ? '长标题测试 · Long track name '.repeat(9)
          : key,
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
    queue: benchSize
      ? Array.from({ length: benchSize }, (_, i) => ({
          id: tracks[i % 4].id,
          key: i === 0 ? 'A' : 'key-' + i
        }))
      : tracks.map((t) => ({ id: t.id, key: t.id[0].toUpperCase() })),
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
  await run()
} finally {
  await app.close()
  folder.remove()
}
async function run() {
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
  let panel = w.locator('.queue-panel')
  const cmd = async (text) => {
    await w.keyboard.press('Control+k')
    const box = w.locator('dialog.command-palette').getByRole('combobox')
    await box.fill(text)
    await box.press('Enter')
    await box.waitFor({ state: 'hidden' })
  }
  const button = (root, name) => root.getByRole('button', { name, exact: true }).first()
  const checkFindAll = async (scope, en = false) => {
    await button(scope, en ? 'Played' : '已播').click()
    const input = scope.locator('.filter input')
    const width = await input.evaluate((el) => el.clientWidth)
    await input.fill('#2')
    const findAll = button(scope, en ? 'Find in all tracks' : '在全部队列中查找')
    const bounds = await findAll.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const content = range.getBoundingClientRect()
      const box = el.getBoundingClientRect()
      const clear = el.closest('.filter').querySelector('.field-clear').getBoundingClientRect()
      return { left: content.left - box.left, right: box.right - content.right, gap: clear.left - box.right }
    })
    assert.ok(bounds.left >= 0 && bounds.right >= 0 && bounds.gap > 0, JSON.stringify(bounds))
    assert.equal(await input.evaluate((el) => el.clientWidth), width)
    await findAll.click()
    assert.equal(await scope.locator('.filter small').innerText(), '1/1')
    assert.ok(await input.evaluate((el) => el === document.activeElement))
    await button(scope, en ? 'Clear search' : '清除查找').click()
    assert.equal(await input.inputValue(), '')
  }
  if (benchSize) {
    const metrics = await w.evaluate(async (n) => {
      const api = window.light
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const wait = async (f) => {
        for (let i = 0; i < 4500; i++) {
          if (f()) return
          await sleep(1)
        }
        throw Error('timeout ' + f)
      }
      const by = (selector) => document.querySelector(selector)
      let measurements = {}
      let heapPeak = 0
      async function timed(label, f) {
        const start = performance.now()
        await f()
        ;(measurements[label] ??= []).push(performance.now() - start)
      }
      const count = 31
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      for (let i = 0; i < count; i++) {
        await timed(i ? 'open' : 'cold', async () => {
          by('.queue-trigger').click()
          await wait(() => by('.queue-entry'))
        })
        await timed('find', async () => {
          let el = by('.queue-board input')
          setter.call(el, '#' + (n - 1))
          el.dispatchEvent(new Event('input', { bubbles: true }))
          await wait(() => by('.queue-board .filter small')?.textContent === '1/1')
        })
        let keys
        await timed('read', async () => {
          keys = (await api.initial()).queue.map((e) => e.key)
        })
        await timed('move', async () => {
          await api.send({ type: 'queueEdit', action: 'before', keys: keys.slice(n / 2), anchor: keys[0] })
          await wait(() => by('.queue-board .filter small')?.textContent === '1/1')
        })
        await api.send({ type: 'queueEdit', action: 'undo' })
        await sleep(20)
        await timed('remove', async () => {
          await api.send({ type: 'queueEdit', action: 'remove', keys: keys.slice(n / 2) })
          await wait(() => Number(by('.queue-heading .muted')?.textContent) === n / 2)
        })
        await api.send({ type: 'queueEdit', action: 'undo' })
        await wait(() => Number(by('.queue-heading .muted')?.textContent) === n)
        by('.queue-board button[aria-label="关闭队列"]').click()
        await wait(() => !by('.queue-board'))
        heapPeak = Math.max(heapPeak, performance.memory.usedJSHeapSize)
        await sleep(10)
      }
      return {
        n,
        count,
        heapPeak: Math.round(heapPeak / 1048576),
        heap: Math.round(performance.memory.usedJSHeapSize / 1048576),
        ...Object.fromEntries(
          Object.entries(measurements).map(([key, x]) => [
            key,
            x.sort((a, b) => a - b)[Math.ceil(0.95 * x.length) - 1].toFixed(1)
          ])
        )
      }
    }, benchSize)
    console.log(metrics)

    return
  }
  if (review) {
    await mode(103)
    const [A, B, C, D] = await start()
    await edit('next', [C])
    await open()
    const preview = async (name) => {
      await button(panel, '整理队列').click()
      const expand = w.getByRole('menuitem', { name: /分组与检查/ })
      await expand.hover()
      const action = w.getByRole('menuitem', { name })
      await action.waitFor()
      await action.click()
      await panel.locator('.qb-note').waitFor()
    }
    await preview(/预览疑似重复/)
    assert.equal(await panel.locator('.queue-entry').count(), 2)
    assert.deepEqual(await sequence(), [A, B, C, D])
    assert.equal((await state()).queueView.next, C)
    assert.equal(await panel.locator('.queue-entry').first().getAttribute('draggable'), 'false')
    await panel.locator('.qb-note').click()
    await preview(/按音源分组/)
    assert.equal(await panel.locator('.queue-entry').count(), 4)
    await panel.locator('.qb-note').click()
    await preview(/失效与缺失/)
    assert.equal(await panel.locator('.queue-entry').count(), 0)
    await panel.locator('.qb-note').click()
    await button(panel, '接下来').click()
    const list = panel.locator('.queue-list')
    const headings = list.locator('.qb-group')
    await headings.nth(1).waitFor()
    assert.equal(await list.evaluate((el) => getComputedStyle(el).borderTopWidth), '0px')
    assert.deepEqual(
      await headings.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::after').content !== 'none')),
      [false, true],
      'Only draw a divider between requests and the remaining queue'
    )
    for (const zoom of [1.25, 1.5]) {
      await app.evaluate(
        ({ BrowserWindow }, zoom) =>
          BrowserWindow.getAllWindows()
            .find((win) => win.webContents.getURL().endsWith('#main'))
            .webContents.setZoomFactor(zoom),
        zoom
      )
      await w.waitForTimeout(400)
      const fit = await panel.evaluate((el) =>
        [...el.querySelectorAll('.queue-list,.queue-heading,.queue-bar,.queue-foot')].map((box) => [
          box.clientHeight,
          box.scrollWidth - box.clientWidth
        ])
      )
      console.log('zoom', zoom, fit)
      assert.ok(fit.every(([, delta]) => delta <= 1))
      await checkFindAll(panel)
      await button(panel, '接下来').click()
    }
    assert.deepEqual(errors, [])
    console.log('PASS source, versions, missing, plan order, long titles, zoom')

    return
  }
  if (consecutive) {
    await mode(103)
    for (const [skipFailed, skipLimit, expected] of [[false, 2, 1], [true, 1, 2], [true, 2, 3]]) {
      await send({ type: 'settings', patch: { skipFailed, skipLimit, preload: false } })
      const sequence = await start()
      await send({ type: 'next' })
      await wait((s) => s.current === sequence[1] && s.error, 'first failure')
      if (expected > 1) await wait((s) => s.current === sequence[2] && s.error, 'second failure')
      if (expected === 3) await wait((s) => s.current === sequence[3] && s.playing && s.time > 0.1, 'resume')
      else await w.waitForTimeout(2300)
      const end = await state()
      assert.equal(end.current, sequence[expected])
      assert.equal(end.playing, expected === 3)
      assert.equal(end.queue.length, 4)
      console.log('PASS skip', skipFailed, skipLimit, expected)
    }
    return
  }
  if (missing) {
    await mode(103)
    const [a, b, c, d] = await start()
    await send({ type: 'settings', patch: { skipFailed: true, skipLimit: 2 } })
    await edit('next', [b])
    await send({ type: 'next' })
    await wait((s) => s.current === b && !!s.error, 'missing file')
    await open()
    await button(panel, '全部').click()
    assert.ok((await panel.locator('[data-key="' + b + '"]').textContent()).includes('失败'))
    const after = await wait((s) => s.current === c && s.playing && s.time > 0.2, 'skip missing')
    assert.ok(!after.queueView.played.includes(b))
    assert.ok(after.queueView.failed.includes(b))
    assert.deepEqual(await sequence(), [a, b, c, d])
    await send({ type: 'previous' })
    await wait((s) => s.current === a && s.playing, 'back after failure')
    console.log(
      'PASS missing local file, bounded skip, failure status, order retained and previous playable'
    )

    return
  }
  const [a, b, c, d] = await start()
  const picked = (await state()).nextKey === d ? c : d
  await cmd('queue --next #' + (picked === d ? '4' : '3'))
  await wait((s) => s.nextKey === picked, 'command next')
  assert.deepEqual(await sequence(), [a, b, c, d])
  await send({ type: 'next' })
  await wait((s) => s.current === picked && s.time > 0.1 && s.playing, 'manual next')
  await open()
  await checkFindAll(panel)
  await button(panel, '全部').click()
  // An edit in another view can keep the very same keys in a different
  // order. A drop that started before that edit must not reapply the draft.
  const entry = key => panel.locator('.queue-entry[data-key="' + key + '"]')
  await entry(a).evaluate(el => {
    const dataTransfer = new DataTransfer()
    window.pendingQueueDrag = dataTransfer
    el.dispatchEvent(new DragEvent('dragstart', { bubbles:true, cancelable:true, dataTransfer }))
  })
  await edit('reverse')
  await wait(s=>s.queue[0]?.key===d, 'concurrent reverse')
  await w.waitForFunction(key=>document.querySelector('.queue-panel .queue-entry')?.dataset.key === key,d)
  await entry(b).evaluate(el => {
    const {left,top} = el.getBoundingClientRect()
    const dataTransfer = window.pendingQueueDrag
    for (const type of ['dragover','drop','dragend'])
      el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,clientX:left+4,clientY:top+2,dataTransfer}))
    delete window.pendingQueueDrag
  })
  await w.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.deepEqual(await sequence(),[d,c,b,a],'outdated queue drag replaced a newer order')
  await edit('undo')
  await wait(s=>s.queue[0]?.key===a, 'undo concurrent reverse')
  assert.deepEqual(await sequence(),[a,b,c,d])
  console.log('PASS stale drag rejected after concurrent reorder, undo restores the exact queue')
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
    // Leave the keyboard cursor on C without changing the selected occurrence B.
    await grid.press('ArrowDown')
    await row(C).locator('strong').waitFor()
    assert.equal(await row(C).getAttribute('data-focus'), 'true')
    assert.deepEqual(await keys(panel), [B])
    const actions = w.locator('.qb-menu:not(.child-menu)')
    const choices = () => actions.locator('button').evaluateAll((nodes) =>
      nodes.map((b) => [b.textContent, b.disabled, b.querySelector('[data-icon]')?.dataset.icon]))
    await row(B).click({ button: 'right' })
    await actions.waitFor()
    const expected = await choices()
    assert.ok(expected.length)
    await w.keyboard.press('Escape')
    const more = row(B).locator('.search-row-more')
    for (const via of ['click', 'Shift+F10']) {
      if (via === 'click') await more.click()
      else await more.press(via)
      await actions.waitFor()
      assert.deepEqual(await choices(), expected)
      await w.keyboard.press('Escape')
      assert.ok(await more.evaluate((b) => b === document.activeElement))
    }
    await grid.press('Shift+F10')
    await actions.waitFor()
    assert.deepEqual(await choices(), expected)
    for (const [name, icon] of [
      ['下一首播放', 'queueMoveNext'],
      ['加到点播末尾', 'requestEnd'],
      ['移至队尾', 'queueMoveEnd']
    ]) {
      await w.getByRole('menuitem', { name, exact: true }).locator('[data-icon="' + icon + '"]').waitFor()
    }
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
    await checkFindAll(panel, true)
    await button(panel, 'Open full queue').click()
    await w.locator('.queue-full').waitFor()
    await w.waitForTimeout(350)
    await fits(w.locator('.queue-full'))
    await checkFindAll(w.locator('.queue-full'), true)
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
  {
    panel = w.locator('.queue-panel')
    await edit('clear')
    await mode(102)
    const [A, B, C, D] = await start()
    assert.equal((await state()).current, A)
    await edit('next', [D])
    await send({ type: 'toggle' })
    await edit('skip')
    let x = await state()
    assert.equal(x.current, D)
    assert.equal(x.playing, false)
    assert.deepEqual(await sequence(), [B, C, D])
    await edit('undo')
    x = await state()
    assert.equal(x.current, D)
    assert.equal(x.playing, false)
    await edit('next', [C])
    const replace = () =>
      w.evaluate((ids) => window.light.send({ type: 'play', ids: ids.slice(0, 2) }), ids)
    const cancel = replace()
    await w.getByText('替换播放队列？', { exact: true }).waitFor()
    await w.keyboard.press('Escape')
    await cancel
    assert.equal((await state()).queueView.next, C)
    const submit = replace()
    await button(w, '替换并播放').click()
    await submit
    await wait((s) => s.playing && s.queue.length === 2 && !s.error, 'replace')
    await edit('undo')
    x = await state()
    assert.equal(x.current, D)
    assert.equal(x.playing, false)
    assert.equal(x.queueView.next, C)
    console.log('PASS paused skip, protected replacement: cancel, replace and restore')
    await edit('clear')
    await start()
    const playing = await state()
    await edit('undo')
    x = await state()
    assert.equal(x.current, playing.current)
    assert.equal(x.session, playing.session)
    assert.equal(x.playing, true)
    console.log('PASS undo after clear never interrupts newer playback')
    await edit('next', [x.queue[3].key])
    await send({ type: 'mini' })
    let mini
    for (let i = 0; i < 60; i++) {
      mini = app.windows().find((win) => win.url().endsWith('#mini'))
      if (mini) break
      await w.waitForTimeout(85)
    }
    await mini.waitForSelector('.mini-strip, .mini-label, .mini-body, [aria-label="播放队列"]', {
      timeout: 4000
    })
    await send({ type: 'miniMenu', panel: 'queue' })
    const rows = mini.locator('.mini-queue-row')
    await rows.first().waitFor({ timeout: 4000 })
    assert.equal(await rows.nth(1).locator('[data-entry]').getAttribute('data-entry'), x.queue[3].key)
    await rows.nth(2).locator('.mini-pin').click()
    await wait((s) => s.queueView.next === x.queue[1].key, 'mini to main')
    await rows.nth(1).locator('.mini-pin').click()
    await wait((s) => s.queueView.next === x.queue[3].key, 'mini release')
    await rows.nth(2).locator('.mini-pin').click()
    await wait((s) => s.queueView.next === x.queue[1].key, 'mini priority restored')
    await send({ type: 'main' })
    await w.waitForTimeout(350)
    await open()
    // The drawer remembers "All" across restarts. Check the priority in
    // the upcoming plan, without treating the library order as the plan.
    await button(panel, '接下来').click()
    assert.equal(await panel.locator('.queue-entry').first().getAttribute('data-key'), x.queue[1].key)
    console.log('PASS mini priority reflected by renderer and popup')
  }
}
