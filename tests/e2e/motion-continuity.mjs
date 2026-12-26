import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-frame-audit-'))
const profile = temp.path
const rows = Array.from({ length: 60 }, (_, i) => ({
  id: 'NC-' + (8100 + i),
  title: ['晚风', '晴天', '晴天 · 日落时分现场版', '秋日来信'][i % 4] + (i > 3 ? ' ' + i : ''),
  artist: '星河乐队',
  album: '回声',
  source: 'NC',
  format: 'NC',
  duration: 185 + i,
  remote: { id: String(8100 + i), qualityType: 2 }
}))
const ids = rows.map((row) => row.id)
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids },
      { id: 'liked', title: '我喜欢', kind: 'collection', ids: [] }
    ],
    listening: rows.map((t) => {
      const d = new Date()
      const slot = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) * 4
      return { id: t.id, title: t.title, artist: t.artist, slots: { [slot]: 180000 } }
    }),
    history: ids,
    historyLog: rows.map((t, i) => ({
      ...t,
      key: 'e' + (i + 1),
      started: Date.now() - (80 - i) * 300000,
      updated: Date.now() - (80 - i) * 300000 + 90000,
      ms: 90000,
      position: 90,
      covered: 90,
      quality: '',
      origin: '',
      end: 'changed',
      slots: {}
    })),
    queue: ids.map((id, i) => ({ id, key: 'key-' + i })),
    current: 'key-0',
    data: Object.fromEntries(rows.map((row) => [row.id, row])),
    prefs: {
      language: 'zh',
      rememberLibraryPage: false,
      reduce: false,
      autoResume: false,
      autoCheckUpdates: false,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: [
    resolve('.'),
    '--mute-audio',
    '--disable-audio-output',
    '--force-device-scale-factor=' + (process.env.DPI || 1)
  ]
})
try {
  const w = await app.firstWindow()
  const motion = process.env.MOTION
  await w.emulateMedia({ reducedMotion: motion === 'system' ? 'reduce' : 'no-preference' })
  w.setDefaultTimeout(5500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const settings = (patch) =>
    w.evaluate((value) => window.light.send({ type: 'settings', patch: value }), patch)
  const first = w.locator('.content .track.item').first()
  await first.waitFor()
  await app.evaluate(({ ipcMain }, songs) => {
    ipcMain.removeHandler('lookup')
    ipcMain.handle('lookup', async (_, __, { source, term }) => {
      const delay = term === '晴天' ? 0 : term === '晚风' ? 500 : 100
      await new Promise((r) => setTimeout(r, delay))
      return {
        songs,
        items: [],
        responded: 1,
        ended: [source],
        failed: [],
        more: false
      }
    })
  }, rows)
  const win = await app.browserWindow(w)
  const size = async (x, y) => {
    await win.evaluate((b, arg) => b.setContentSize(...arg), [x, y])
    await w.waitForTimeout(400)
  }
  const wait = (n = 380) => w.waitForTimeout(n)
  const click = (sel) => w.locator(sel).first().click()
  const nav = (name) => w.locator('aside .nav').filter({ hasText: name }).first().click()
  const key = (name) => w.keyboard.press(name)

  const width = Number(process.env.WIDE || 1280)
  await size(width, width > 1000 ? 780 : 655)
  await settings({
    reduce: motion === 'off',
    reduceOverlays: motion === 'overlays',
    reduceListMotion: motion === 'lists',
    reduceFeedback: motion === 'feedback'
  })
  const untilGone = (selector) => w.locator(selector).waitFor({ state: 'hidden' })
  const rect = (selector) =>
    w
      .locator(selector)
      .first()
      .evaluate((el) => el.getBoundingClientRect().toJSON())
  function stable(a, b, label) {
    assert.ok(Math.abs(a - b) <= 1, label + ' moved ' + a + ' -> ' + b)
  }
  await app.evaluate(({ ipcMain }, songs) => {
    ipcMain.removeHandler('recommendation-tags')
    ipcMain.handle('recommendation-tags', async () => {
      await new Promise((r) => setTimeout(r, process.env.TAGS_FIRST ? 100 : 500))
      return { tags: ['流行', '摇滚', '电子', '民谣', '影视', '古典', '独立', '说唱'], failed: [] }
    })
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async () => {
      await new Promise((r) => setTimeout(r, process.env.TAGS_FIRST ? 500 : 100))
      return { items: [], songs: songs.slice(0, 20), more: false }
    })
  }, rows)
  // Sample intermediate frames as well as endpoints. Native popovers used
  // for exit paint must never expose a second active dialog.
  async function trace(selector, field, act, settle = 350) {
    await w.evaluate(
      ({ selector, field }) => {
        const samples = []
        let id
        const record = () => {
          const el = document.querySelector(selector)
          if (el?.getClientRects().length)
            samples.push(
              field === 'gutter' ? el.offsetWidth - el.clientWidth : el.getBoundingClientRect()[field]
            )
          id = requestAnimationFrame(record)
        }
        record()
        window.endMotionTrace = () => {
          cancelAnimationFrame(id)
          return samples
        }
      },
      { selector, field }
    )
    await act()
    await wait(settle)
    const samples = await w.evaluate(() => window.endMotionTrace())
    assert.ok(samples.length >= 2, selector)
    stable(Math.min(...samples), Math.max(...samples), selector + ' ' + field)
  }
  const local = '.content .scroll:has(.track.item)'
  const filter = w.locator('.content .filter input').first()
  await filter.fill('晚风')
  await wait()
  await w
    .locator(local)
    .first()
    .evaluate((el) => (el.scrollTop = 320))
  await nav('本地音乐')
  await wait()
  assert.equal(await filter.inputValue(), '晚风')
  assert.ok(
    await w
      .locator(local)
      .first()
      .evaluate((el) => Math.abs(el.scrollTop - 320) < 1)
  )
  await key('Control+k')
  const cmd = w.locator('.command-search input')
  await cmd.waitFor()
  await wait()
  await trace('dialog.command-palette[open]', 'height', async () => {
    for (const t of ['播放历史', 'zzzzzzzzzzz', '']) {
      await cmd.fill(t)
      await wait(130)
    }
  })
  await w.evaluate(() => {
    window.exitPaints = []
    const observer = new MutationObserver((records) => {
      for (const mutation of records)
        for (const el of mutation.addedNodes) {
          if (el.dataset?.surfaceExit)
            window.exitPaints.push([
              el.dataset.surfaceExit,
              el.inert,
              el.querySelectorAll('dialog[open],[id]').length
            ])
        }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    window.stopWatching = () => {
      observer.disconnect()
      return window.exitPaints
    }
  })
  await key('Escape')
  await untilGone('dialog.command-palette[open]')
  await wait(260)
  const exits = await w.evaluate(() => window.stopWatching())
  assert.deepEqual(exits, ['system', 'off', 'overlays'].includes(motion) ? [] : [['modal', true, 0]])
  assert.equal(await w.locator('[data-surface-exit]').count(), 0)
  console.log('PASS local filter, command geometry and inert exit', width, motion)
  await click('footer .queue-trigger')
  await wait()
  const input = w.locator('.queue-bar .filter input')
  await trace('.queue-bar .filter input', 'width', () => input.fill('晴天'))
  await trace('.queue-list', 'y', () => input.fill('no-match-xyz'))
  await input.fill('')
  const list = w.locator('.queue-panel .queue-list')
  for (const offset of [0, 315]) {
    await list.evaluate((el, n) => (el.scrollTop = n), offset)
    await wait(80)
    await input.fill('晴天')
    await input.fill('晚风 56')
    await wait(250)
    assert.ok(await list.evaluate((el) => el.scrollTop > 400))
    await input.fill('')
    await wait(120)
    stable(offset, await list.evaluate((el) => el.scrollTop), 'restore after find')
  }
  await key('Escape')
  await untilGone('.queue-panel')
  await nav('播放队列')
  await wait()
  await trace('.queue-bar .filter input', 'width', () => input.fill('晴天'))
  await click('.queue-bar .qb-matches')
  await wait()
  await trace('.queue-list', 'gutter', () => input.fill('晚风 8'))
  await input.fill('')
  await nav('推荐')
  const source = w.locator('.discover-page select.station')
  await source.waitFor()
  if ((await source.inputValue()) !== 'NC') await source.selectOption('NC')
  const section = (i) => w.locator('.browse-nav .choice-item').nth(i).click()
  await wait(700)
  await section(1)
  await wait(700)
  // Late tags can extend the visible track. Its allocation and leading edge must stay put.
  await trace('.recommendation-filter-slot', 'width', () => section(2), 730)
  await trace('.recommendation-filters', 'x', () => section(1), 730)
  // Switching within the same set of tags must preserve the visible width as well.
  await trace('.recommendation-filters', 'width', () => click('.recommendation-filters .choice-item:nth-of-type(2)'))
  await nav('搜索')
  await w.getByLabel('搜索音源', { exact: true }).selectOption('NC')
  const query = w.getByLabel('搜索在线歌曲', { exact: true })
  const submit = async (term) => {
    await query.fill(term)
    await query.press('Enter')
  }
  await submit('晴天')
  const row = '.search-page .track.item'
  await w.locator(row).first().waitFor()
  await wait()
  await trace(row, 'y', async () => {
    await submit('晚风')
    await w.locator('.search-placeholder[inert]').waitFor()
    await untilGone('.search-placeholder')
    await w.locator(row).first().waitFor()
  })
  for (const term of ['日落', '晴天']) {
    await trace(row, 'y', async () => {
      await submit(term)
      await w.locator('.lookup-term').filter({ hasText: term }).first().waitFor()
    })
  }
  await click('.effects-trigger:visible')
  await w.locator('.studio').waitFor()
  const studio = (page) => click('.studio-tabs [data-page="' + page + '"]')
  await studio('viper')
  await wait()
  await trace('.studio-body', 'gutter', () => studio('saved'))
  await key('Escape')
  await untilGone('.studio')
  console.log('PASS queue, recommendations, repeat search and sound studio')
  await nav('播放历史')
  await w.locator('.hist-row').first().waitFor()
  const selection = '.hist-selection [data-icon=selectionMenu]'
  const trigger = '.hist-options [data-range=custom]'
  const picker = 'dialog.date-picker[open]'
  const selected = () =>
    w.locator(selection).evaluateAll((nodes) => nodes[0]?.closest('button')?.textContent.trim() || '')
  const toggle = '.hist-filter-button'
  const esc = () => key('Escape')
  const closeDate = async () => {
    await esc()
    await untilGone(picker)
    assert.equal(await w.locator(toggle).getAttribute('aria-expanded'), 'true')
    assert.ok(await w.locator(trigger).evaluate((el) => el === document.activeElement))
  }
  for (const i of [0, 1, 2]) {
    if (i) await w.locator('.hist-tabs button').nth(i).click()
    await wait()
    await click(toggle)
    await click(trigger)
    await w.locator(picker).waitFor()
    await key('Control+a')
    assert.equal(await selected(), '')
    await closeDate()
    await esc()
    await untilGone('.hist-options')
    const tabs = '.hist-tabs'
    const initial = await rect(tabs)
    await click('.hist-selection button:has([data-icon=selectAll])')
    await wait()
    const before = await selected()
    assert.ok(+before > 0)
    stable(initial.width, (await rect(tabs)).width, 'selection tabs')
    await click(toggle)
    await click(trigger)
    await w
      .locator(picker + ' button:enabled')
      .first()
      .focus()
    for (const k of ['Delete', 'Control+z', 'Control+f']) {
      await key(k)
      await wait(100)
      assert.equal(await w.locator('dialog[open]').count(), 1)
      assert.equal(await selected(), before)
      assert.ok(await w.locator(picker).evaluate((el) => el.contains(document.activeElement)))
      assert.equal(await w.locator('.hist-undo').count(), 0)
    }
    await closeDate()
    assert.equal(await selected(), before)
    await key('Control+k')
    await w.locator('dialog.command-palette[open]').waitFor()
    await esc()
    await untilGone('dialog.command-palette[open]')
    assert.equal(await selected(), before)
    await esc()
    // Reveal keeps the outgoing count painted but removes it from interaction immediately.
    assert.ok(await w.locator(selection).evaluateAll((nodes) => nodes.every((el) => el.closest('[inert]'))))
    await w.locator(selection).waitFor({ state: 'detached' })
    assert.equal(await selected(), '')
    await esc()
    await untilGone('.hist-options')
    console.log('PASS modal isolation', i, before)
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  temp.remove()
}
