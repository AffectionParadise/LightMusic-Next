// Public catalogue reads only. Run after building, without the offline fixtures.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const cases = [
  ['music', 'NC', '周杰伦'],
  ['artistId', 'KW', '336'],
  ['albumId', 'NC', '18905'],
  ['playlistId', 'NC', '2829816518'],
  ['rankId', 'NC', '3778678']
]

async function check(kind, source, term) {
  const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-live-keys-'))
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  let app
  try {
    writeFileSync(
      join(profile.path, 'library.json'),
      JSON.stringify({
        version: 1,
        data: {},
        lists: [
          { id: 'local', title: '本地音乐', kind: 'local', ids: [] },
          { id: 'liked', title: '收藏的歌曲', kind: 'collection', ids: [] }
        ],
        prefs: {
          language: 'zh',
          autoCheckUpdates: false,
          hotSearch: false,
          suggest: false,
          onlineLyrics: false,
          autoResume: false,
          reduce: false
        }
      })
    )
    app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
    const w = await app.firstWindow()
    w.setDefaultTimeout(6500)
    const errors = []
    w.on('pageerror', (error) => errors.push(error.name))
    await w.waitForSelector('main')
    const win = await app.browserWindow(w)
    await win.evaluate((win) => win.setContentSize(1080, 740))
    await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
    const search = kind === 'music'
    const playlist = kind === 'playlistId'
    await w.getByLabel('搜索类型', { exact: true }).selectOption(playlist ? 'music' : kind)
    await w.getByLabel('搜索音源', { exact: true }).selectOption(source)
    const query = w.locator('.search-page .lookup-field input')
    await query.fill(playlist ? 'https://music.163.com/#/playlist?id=' + term : term)
    await query.press('Enter')

    const selector = search ? '.search-page .track.item' : '.resource-song'
    const index = search ? 'data-row' : 'data-result-index'
    const row = (i) => w.locator(selector + '[' + index + '="' + i + '"]')
    const selected = w.locator(selector + '.selected')
    const focus = w.locator(selector + ':focus')
    const selectedCount = async () => {
      if (!search || !(await selected.count())) return selected.count()
      return Number(await w.locator('.search-page button.primary[data-count]').getAttribute('data-count'))
    }
    const frame = () =>
      w.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
      )
    const press = async (key) => {
      await w.keyboard.press(key)
      await frame()
    }
    const click = async (i, ...modifiers) => {
      await row(i).click({ position: { x: 5, y: 9 }, modifiers })
      await frame()
    }
    const expectPicked = async (...expected) => {
      assert.deepEqual(
        await selected.evaluateAll((rows, name) => rows.map((r) => Number(r.getAttribute(name))), index),
        expected
      )
    }
    const snapshot = () =>
      w.evaluate(async () => {
        const s = await window.light.initial()
        return [s.lists.map((l) => l.ids), s.favorites, s.queue, s.current, s.jobs, s.history]
      })
    await row(5).waitFor({ timeout: 24000 })
    if (search) await w.locator('.lookup-term').filter({ hasText: term }).waitFor()
    else
      await w
        .locator('.search-page')
        .getByText('ID ' + term, { exact: true })
        .first()
        .waitFor()
    const before = await snapshot()
    await click(1)
    await click(3, 'Control')
    await expectPicked(1, 3)
    await click(4, 'Shift')
    await expectPicked(3, 4)
    await click(0, 'Control', 'Shift')
    await expectPicked(0, 1, 2, 3, 4)
    await press('Escape')
    await expectPicked()
    await press('Space')
    await press('Shift+ArrowDown')
    await expectPicked(0, 1)
    await press('Shift+ArrowUp')
    await expectPicked(0)
    await press('Shift+F10')
    await w.locator('.popup-menu').first().waitFor()
    await press('Control+a')
    await press('Delete')
    await press('Escape')
    await w.locator('.popup-menu').first().waitFor({ state: 'hidden' })
    await row(0).and(focus).waitFor()
    await expectPicked(0)
    for (const k of ['Control+Delete', 'Shift+Delete', 'Alt+Delete', 'Delete']) await press(k)
    await expectPicked(0)
    assert.equal(await w.locator('dialog[open]').count(), 0)
    assert.deepEqual(await snapshot(), before)

    await press('Control+a')
    const first = await selectedCount()
    assert.ok(first >= 6)
    await press('Control+a')
    assert.equal(await selectedCount(), first)
    await press('Control+i')
    await expectPicked()
    await press('End')
    await row(first - 1)
      .and(focus)
      .waitFor()
    const identity = search ? 'data-track' : 'data-result-id'
    const last = await focus.getAttribute(identity)
    assert.ok(last)
    const more = kind !== 'albumId'
    if (more) {
      await row(first).waitFor({ timeout: 24000 })
      assert.equal(await focus.getAttribute(identity), last, 'append changed focused track')
      await expectPicked(first - 1)
      await press('Shift+ArrowDown')
      await expectPicked(first - 1, first)
      await press('Shift+ArrowUp')
      await expectPicked(first - 1)
    }
    await press('Shift+Home')
    await row(0).and(focus).waitFor()
    assert.equal(await selectedCount(), first)
    await press('Control+a')
    const second = await selectedCount()
    if (more) assert.ok(second > first)
    else assert.equal(second, first)
    await press('Control+i')
    await expectPicked()
    await click(1)
    await press('Control+f')
    const input = w.locator('input:focus')
    await input.waitFor()
    const cdp = await w.context().newCDPSession(w)
    const compose = (text) =>
      cdp.send('Input.imeSetComposition', {
        text,
        selectionStart: text.length,
        selectionEnd: text.length
      })
    await compose('pin')
    await frame()
    await expectPicked(1)
    await compose('')
    await frame()
    await expectPicked(1)
    await press('Control+a')
    await press('Delete')
    assert.equal(await input.inputValue(), '')
    await expectPicked(1)
    assert.deepEqual(await snapshot(), before)
    assert.deepEqual(errors, [])
    console.log('PASS', kind, source, term, first, '->', second)
  } finally {
    await app?.close()
    profile.remove()
  }
}

const chosen = cases.filter(([kind]) => !process.argv[2] || process.argv.slice(2).includes(kind))
assert.ok(chosen.length, 'Unknown case')
for (const args of chosen) {
  try {
    await check(...args)
  } catch (e) {
    console.error(
      'FAIL',
      ...args,
      e.name,
      e.message.split('\n').slice(0, 4).join(' '),
      e.stack.match(/list-shortcuts.mjs:\d+/)?.[0]
    )
    process.exitCode = 1
  }
}
