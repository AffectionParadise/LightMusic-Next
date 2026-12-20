import '../helpers/test-output.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/icon-interactions')
mkdirSync(out, { recursive: true })
const folder = mkdtempDisposableSync(join(tmpdir(), 'lm-icon-controls-'))
const profile = folder.path
const id = 'b'.repeat(64)
const audio = join(profile, 'sample.wav')
writeFileSync(audio, guideWave(6))
writeFileSync(join(profile, 'library.json'), JSON.stringify({
  version: 1,
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  data: {
    [id]: {
      id, path: audio, title: '长标题遮罩检查'.repeat(10), artist: '本地样本', album: '',
      duration: 6, format: 'WAV'
    }
  },
  queue: [{ id, key: 'one' }, { id, key: 'two' }],
  current: 'one',
  history: [id],
  prefs: { onlineLyrics: false, autoResume: false, hotSearch: false, autoCheckUpdates: false }
}))
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'],
  env: {
    ...process.env,
    LIGHTMUSIC_PROFILE: profile,
    LIGHTMUSIC_TEST_WINDOWS: 'hidden'
  }
})

const rows = []
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  w.setDefaultTimeout(6500)
  const button = (name) => w.getByRole('button', { name, exact: true }).first()
  const palette = w.locator('dialog.command-palette')
  await button('主菜单').click()
  await w.getByRole('menuitem', { name: '命令面板', exact: true }).click()
  const options = palette.locator('[data-command]')
  await options.first().waitFor()
  await palette.screenshot({ path: join(out, 'commands.png'), animations: 'disabled' })
  const count = await options.count()
  assert.ok(count > 0)
  // Use physical down/up on the glyph. Intercept the resulting click only during the
  // hit-test sweep. Never run arbitrary commands (quit, delete, system integration).
  // Individual safe actions are executed and checked after the listener is removed.
  const probe = await palette.evaluateHandle((dialog) => {
    let target
    const observe = (e) => {
      if (!dialog.contains(e.target)) return
      e.stopImmediatePropagation()
      e.preventDefault()
      const item = e.target.closest('[data-command]')
      if (e.isTrusted && item) target = item.dataset.command
    }
    window.addEventListener('click', observe, true)
    return {
      take() {
        const command = target
        target = undefined
        return command
      },
      dispose() { window.removeEventListener('click', observe, true) }
    }
  })
  for (let i = 0; i < count; i++) {
    const point = await w.evaluate((index) => {
      const item = document.querySelector('#command-results').children[index]
      item.scrollIntoView({ block: 'center', behavior: 'instant' })
      const icon = item.querySelector('[data-icon]')
      const r = icon.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, command: item.dataset.command }
    }, i)
    await w.mouse.move(point.x, point.y)
    await w.waitForFunction(({ x, y, command }) => {
      const option = document.elementFromPoint(x, y)?.closest('[data-command]')
      return option?.dataset.command === command && option.matches(':hover[aria-selected=true]')
    }, point)
    await w.mouse.down()
    const result = await w.evaluate(({ x, y }) => {
      const item = document.elementFromPoint(x, y)?.closest('[data-command]')
      if (!item) return null
      const icon = item.querySelector('[data-icon]')
      const r = item.getBoundingClientRect()
      const g = icon.getBoundingClientRect()
      const style = getComputedStyle(icon)
      return {
        command: item.dataset.command,
        width: Math.round(r.width), height: Math.round(r.height),
        key: icon.dataset.icon,
        label: item.querySelector('.command-label').textContent,
        size: Math.round(g.width),
        inset: Math.min(g.left - r.left, r.right - g.right, g.top - r.top, r.bottom - g.bottom),
        visible: style.maskImage !== 'none' && +style.opacity > 0 && style.visibility === 'visible',
        hover: item.matches(':hover') && item.getAttribute('aria-selected') === 'true',
        pressed: item.matches(':active'),
        disabled: item.getAttribute('aria-disabled') === 'true'
      }
    }, point)
    await w.mouse.up()
    assert.equal(await probe.evaluate((p) => p.take()), point.command, 'click missed ' + point.command)
    assert.equal(result?.command, point.command, JSON.stringify({ point, result }))
    rows.push({ ...result, hitClick: true })
  }
  await probe.evaluate((p) => p.dispose())
  await probe.dispose()
  const failed = rows.filter((r) => !r.visible || !r.hover || !r.pressed || r.inset < 5 || r.size < 15)
  assert.deepEqual(failed.slice(0, 4), [])
  console.log('PASS trusted click targets and selection feedback for', rows.length, 'command rows')
  const measure = async (locator, name, min = 5) => {
    await locator.hover()
    const data = await locator.evaluate(async (el) => {
      const icon = el.querySelector('[data-icon],svg,.command-source')
      await Promise.allSettled([el, icon].flatMap((node) =>
        node.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished)
      ))
      const r = el.getBoundingClientRect()
      const g = icon.getBoundingClientRect()
      const style = getComputedStyle(icon)
      const hit = document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2)
      return {
        x: g.x + g.width / 2, y: g.y + g.height / 2,
        key: icon.dataset.icon || (icon.classList.contains('command-source') ? 'source' : icon.classList[1]),
        label: (el.getAttribute('aria-label') || el.dataset.tip || el.innerText).trim(),
        width: Math.round(r.width), height: Math.round(r.height), size: Math.round(g.width),
        inset: Math.min(g.left - r.left, r.right - g.right, g.top - r.top, r.bottom - g.bottom),
        visible: (icon.localName === 'svg' || style.maskImage !== 'none' || style.backgroundImage !== 'none') &&
          +style.opacity > 0 && style.visibility === 'visible',
        hover: el.matches(':hover') && el.contains(hit)
      }
    })
    rows.push({ name, ...data })
    assert.ok(data.visible && data.hover && data.inset >= min && data.size > 0, name + ' ' + JSON.stringify(data))
    await w.mouse.click(data.x, data.y)
    rows.at(-1).clicked = true
  }
  const groups = palette.locator('.command-groups button')
  const groupCount = await groups.count()
  for (let i = 1; i <= groupCount; i++) {
    const group = groups.nth(i % groupCount)
    await measure(group, 'category')
    assert.equal(await group.getAttribute('aria-pressed'), 'true')
  }
  assert.equal(await options.count(), count)
  await measure(palette.locator('.command-fast'), 'execute')
  const box = palette.getByRole('combobox')
  assert.equal(await box.inputValue(), ':')
  await measure(palette.locator('.command-search button').first(), 'back')
  assert.equal(await box.inputValue(), '')
  await box.fill('搜索 ')
  const sources = palette.locator('.command-options button')
  await sources.first().waitFor()
  const sourceCount = await sources.count()
  assert.ok(sourceCount > 1)
  for (let i = 1; i <= sourceCount; i++) {
    const source = sources.nth(i % sourceCount)
    await measure(source, 'source')
    assert.equal(await source.getAttribute('aria-pressed'), 'true', await box.inputValue())
  }
  await palette.screenshot({ path: join(out, 'sources.png'), animations: 'disabled' })
  await w.keyboard.press('Escape')
  await measure(palette.locator('[data-command="settings-appearance"]'), 'settings command')
  await palette.waitFor({ state: 'hidden' })
  const tabs = w.locator('.pref-side nav button[data-page]')
  await tabs.first().waitFor()
  const pages = await tabs.evaluateAll((buttons) => buttons.map((b) => b.dataset.page))
  for (const page of pages) {
    const tab = w.locator('.pref-side nav button[data-page="' + page + '"]')
    await measure(tab, 'settings')
    assert.equal(await tab.getAttribute('aria-current'), 'page')
    const content = w.locator('.pref-page[data-page="' + page + '"]')
    await content.waitFor()
    const help = content.locator('button.setting-info:visible').first()
    if (await help.count()) {
      await measure(help, page + ' help')
      assert.equal(await help.getAttribute('aria-expanded'), 'true')
      await measure(help, page + ' help')
      assert.equal(await help.getAttribute('aria-expanded'), 'false')
    }
    if (page === 'lyrics') {
      const preview = content.locator('.preview-toggle')
      await measure(preview, 'preview pause')
      await preview.locator('[data-icon="playSolid"]').waitFor()
      await preview.screenshot({ path: join(out, 'preview.png') })
      await measure(preview, 'preview play')
      await preview.locator('[data-icon="pauseSolid"]').waitFor()
    }
  }
  await w.keyboard.press('Escape')
  await tabs.first().waitFor({ state: 'hidden' })
  await measure(button('新建歌单'), 'new playlist')
  await w.getByRole('textbox', { name: '歌单名称', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await w.locator('input.name').waitFor({ state: 'hidden' })
  await measure(button('音效'), 'studio')
  const studio = w.locator('.studio-tabs button')
  await studio.first().waitFor()
  for (let i = 0; i < await studio.count(); i++) {
    const tab = studio.nth(i)
    await measure(tab, 'studio tab')
    assert.equal(await tab.getAttribute('aria-pressed'), 'true')
    if (await tab.getAttribute('data-page') === 'equalizer') {
      const spectrum = w.locator('.eq-caption button')
      const old = await spectrum.getAttribute('aria-pressed')
      await measure(spectrum, 'equalizer spectrum')
      assert.notEqual(await spectrum.getAttribute('aria-pressed'), old)
      await measure(spectrum, 'restore equalizer spectrum')
      assert.equal(await spectrum.getAttribute('aria-pressed'), old)
    }
  }
  await measure(w.locator('.studio-close'), 'studio close')
  await studio.first().waitFor({ state: 'hidden' })
  console.log('PASS', groupCount, 'groups,', sourceCount, 'sources,', pages.length, 'settings, previews and sound tabs')
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main')).setContentSize(790, 590)
  })
  await measure(button('播放历史'), 'history')
  const history = w.locator('.hist-page')
  await history.waitFor()
  const histSearch = history.locator('.hist-search input')
  await histSearch.fill('长标题')
  await measure(history.locator('.hist-search button'), 'clear history search')
  assert.equal(await histSearch.inputValue(), '')

  await measure(button('管理历史'), 'history actions')
  await w.getByRole('menuitem', { name: '仅清空最近播放' }).waitFor()
  await w.keyboard.press('Escape')
  await measure(history.locator('.hist-row button:has([data-icon=historyActions])').first(), 'row actions')
  await w.locator('.popup-menu').first().waitFor()
  await w.keyboard.press('Escape')
  const filters = history.locator('.hist-filter-button')
  await measure(filters, 'history filters')
  assert.equal(await filters.getAttribute('aria-expanded'), 'true')
  await history.locator('.hist-quick').getByRole('button', { name: '可播放' }).click()
  await measure(history.locator('.hist-chips button:has([data-icon=removeFilter])').first(), 'remove filter')
  assert.equal(await history.locator('.hist-quick').getByRole('button', { name: '可播放' }).getAttribute('aria-pressed'), 'false')
  await measure(filters, 'close history filters')
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { historyReports: false } }))
  await measure(button('恢复报告'), 'enable reports')
  await history.locator('.hist-notice').waitFor({ state: 'hidden' })
  for (const reduce of [false, true]) {
    await w.evaluate((reduce) => window.light.send({ type: 'settings', patch: { reduce } }), reduce)
    await history.locator('.hist-row input[type="checkbox"]').first().check()
    await w.keyboard.press('Delete')
    const undo = history.locator('.hist-undo button')
    await undo.hover()
    await undo.screenshot({ path: join(out, reduce ? 'undo-reduced.png' : 'undo.png') })
    await measure(undo, 'restore history')
    await history.locator('.hist-undo').waitFor({ state: 'detached' })
    await history.locator('.hist-row').first().waitFor()
  }
  await measure(button('本次启动隐私播放'), 'privacy')
  const badge = w.locator('.history-private-badge')
  await badge.hover()
  await w.locator('footer .dock-card').screenshot({ path: join(out, 'private-badge.png'), animations: 'disabled' })
  await measure(badge, 'leave privacy')
  assert.equal(rows.at(-1).width, rows.at(-1).height)
  await badge.waitFor({ state: 'hidden' })
  await measure(w.locator('footer .queue-trigger'), 'open queue')
  const queue = w.locator('.queue-panel')
  for (const name of ['已播', '接下来']) {
    const view = queue.getByRole('button', { name, exact: true })
    await measure(view, 'queue view')
    assert.equal(await view.getAttribute('aria-pressed'), 'true')
  }
  await measure(queue.getByRole('button', { name: '全部', exact: true }), 'show all queue entries')
  const filter = queue.locator('.filter input')
  await filter.fill('长标题')
  await queue.locator('.filter small:text-is("1/2")').waitFor()
  await measure(queue.locator('[data-tip*="下一个匹配项"]'), 'next match')
  assert.equal(await queue.locator('.filter small').innerText(), '2/2')
  await measure(queue.locator('[data-tip*="清除查找"]'), 'clear queue search')
  assert.equal(await filter.inputValue(), '')
  await measure(button('整理队列'), 'manage queue')
  await w.getByRole('menuitem', { name: '定位当前曲目', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await measure(button('关闭队列'), 'close queue')
  await queue.waitFor({ state: 'hidden' })
  await measure(button('静音'), 'mute')
  assert.equal(await button('取消静音').getAttribute('aria-pressed'), 'true')
  await measure(button('取消静音'), 'unmute')
  assert.equal(await button('静音').getAttribute('aria-pressed'), 'false')
  // The dock shows the current volume state. The palette describes the action it will perform.
  await button('静音').click()
  await button('取消静音').waitFor()
  await button('主菜单').click()
  await w.getByRole('menuitem', { name: '命令面板', exact: true }).click()
  const restoreSound = palette.locator('[data-command="mute"]')
  await restoreSound.locator('[data-icon="unmute"]').waitFor()
  await measure(restoreSound, 'unmute command')
  await palette.waitFor({ state: 'hidden' })
  assert.equal(await button('静音').getAttribute('aria-pressed'), 'false')
  console.log('PASS long title, privacy, history, queue matches and volume states')
} finally {
  writeFileSync(join(out, 'interactions.json'), JSON.stringify(rows, null, 2))
  await app.close()
  folder.remove()
}
