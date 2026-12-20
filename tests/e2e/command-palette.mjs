import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const root = mkdtempSync(join(tmpdir(), 'next-commands-'))
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const id = 'a'.repeat(64)
const path = join(root, id + '.wav')
const wav = Buffer.alloc(48000 * 2 * 90 + 44)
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
for (let i = 44; i < wav.length; i += 2)
  wav.writeInt16LE(Math.round(3500 * Math.sin((Math.PI * 125 * (i - 44)) / 48000)), i)
writeFileSync(path, wav)
writeFileSync(
  join(root, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        filename: id + '.wav',
        format: 'WAV',
        title: '125 Hz',
        artist: 'Synthetic',
        duration: 90,
        qualityChecked: true
      }
    },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
    ],
    queue: [
      { id, key: 'entry' },
      { id, key: 'repeat' }
    ],
    current: 'entry',
    prefs: {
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
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const app = await launch()
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const send = (c) => w.evaluate((c) => window.light.send(c), c)
const set = (patch) => send({ type: 'settings', patch })
const state = () => w.evaluate(() => window.light.initial())
const until = async (check, label) => {
  for (let i = 0; i < 70; i++) {
    if (check(await state())) return
    await w.waitForTimeout(50)
  }
  assert.fail(label)
}
const dialog = w.locator('dialog.command-palette')
const box = dialog.getByRole('combobox')
const option = (id) => dialog.locator('[data-command="' + id + '"]')
const press = (value) => w.keyboard.press(value)
const shortcut = process.platform === 'darwin' ? 'Meta+k' : 'Control+k'
const show = async () => {
  await press(shortcut)
  await box.waitFor()
  assert(await box.evaluate((node) => document.activeElement === node))
}
const run = async (value) => {
  await show()
  await box.fill(value)
  await press('Enter')
  await dialog.waitFor({ state: 'detached' })
}
const capture = async (file) => {
  if (shots) await dialog.screenshot({ path: join(shots, file + '.png') })
}
try {
  await w.waitForSelector('main')
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('lookup')
    ipcMain.handle('lookup', (_event, _id, request) => {
      globalThis.lastLookup = request
      return {
        songs: [],
        items: [],
        responded: 1,
        ended: [request.source],
        more: false,
        failed: [],
        issues: {}
      }
    })
  })
  const menu = w.getByRole('button', { name: '主菜单', exact: true })
  await menu.click()
  await w.getByRole('menuitem', { name: '命令面板', exact: true }).click()
  await box.waitFor()
  await capture('palette')
  assert(await box.evaluate((node) => document.activeElement === node))
  await press('ArrowDown')
  assert.equal(await option('next').getAttribute('aria-selected'), 'true')
  await press('Escape')
  assert(await menu.evaluate((node) => document.activeElement === node))
  await show()
  await box.fill('yl')
  await press('Enter')
  assert.equal(await box.inputValue(), '音量 ')
  await dialog.getByRole('button', { name: '返回命令列表' }).click()
  assert.equal(await box.inputValue(), 'yl')
  assert.equal(await option('volume').getAttribute('aria-selected'), 'true')
  await press('Tab')
  assert.equal(await box.inputValue(), '音量 ')
  await press('Escape')
  assert.equal(await box.inputValue(), 'yl')
  await press('Enter')
  assert.equal(await box.inputValue(), '音量 ')
  await box.fill('音量 101')
  await press('Enter')
  assert.equal(await option('volume').getAttribute('aria-disabled'), 'true')
  await box.fill('音量 35')
  await box.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
  assert(await dialog.isVisible())
  await press('Enter')
  await until((s) => s.prefs.volume === 0.35 && !s.prefs.mute, 'volume')
  await run('vol +5')
  await until((s) => s.prefs.volume === 0.4, 'relative volume')
  await run('倍速 1.25')
  await until((s) => s.prefs.speed === 1.25, 'speed')
  await run('sjbf')
  await until((s) => s.prefs.mode === 104, 'shuffle')
  console.log('PASS main menu, keyboard focus restore, IME, volume validation, speed and mode')
  await show()
  await box.fill('history')
  await press(process.platform === 'darwin' ? 'Meta+d' : 'Control+d')
  await press('Escape')
  await show()
  assert.equal(await option('history').getAttribute('aria-selected'), 'true')
  await box.fill('missing-command')
  assert.equal(await dialog.getByRole('option').count(), 0)
  await press('Enter')
  assert(await dialog.isVisible())
  await box.fill('队列')
  await press('Enter')
  assert.equal(await option('track').count(), 2)
  await box.fill('队列 Synthetic')
  assert.equal(await option('track').count(), 2)
  await box.fill('queue #2')
  assert.equal(await option('track').count(), 1)
  await press('Enter')
  await until((s) => s.current === 'repeat' && s.playing && s.duration > 0, 'play second duplicate')
  await run('暂停')
  await until((s) => !s.playing, 'pause')
  await run('seek 0:18')
  await until((s) => Math.abs(s.time - 18) < 0.4, 'seek')
  await run('快进 5')
  await until((s) => Math.abs(s.time - 23) < 0.4, 'forward')
  await run('定时 20')
  await until((s) => s.tools?.timer > Date.now() + 19 * 60000, 'sleep')
  await run('sleep off')
  await until((s) => !s.tools?.timer, 'cancel timer')
  await show()
  await box.fill('收藏')
  assert.equal(await option('like').getAttribute('aria-selected'), 'true')
  await press('Enter')
  await until((s) => s.lists.find((l) => l.id === 'liked')?.ids.includes(id), 'favorite')
  console.log('PASS pinning, empty state, queue duplicates, pause, seek, timer and favorite')
  await run('搜索 测试曲目')
  await w.locator('.lookup-term').getByText('测试曲目', { exact: true }).waitFor()
  assert.equal(await app.evaluate(() => globalThis.lastLookup.kind), 'music')
  const input = w.locator('.lookup-field input')
  await input.focus()
  await show()
  await box.fill('快进 10')
  await press('Escape')
  await press('Escape')
  assert.ok(await input.evaluate((node) => node === document.activeElement))
  assert.equal(await input.inputValue(), '测试曲目')
  assert.ok(!(await w.evaluate(() => localStorage.getItem('lightmusic.commands.v1'))).includes('测试曲目'))
  await run('设置 音源')
  await w.locator('.pref-results').waitFor()
  assert.equal(await w.locator('.pref-search input').inputValue(), '音源')
  await press('Escape')
  if (await w.locator('.backdrop').first().isVisible()) await press('Escape')
  await w.locator('.backdrop').first().waitFor({ state: 'hidden' })
  await show()
  await dialog.getByRole('button', { name: '自定义快捷键' }).click()
  await w.locator('[data-binding=palette]').waitFor()
  if (shots)
    await w
      .locator('.settings')
      .first()
      .screenshot({ path: join(shots, 'command-shortcuts-zh.png') })
  await press('Escape')
  await w.locator('.backdrop').first().waitFor({ state: 'hidden' })
  await run('设置')
  await w.locator('.backdrop').first().waitFor()
  await press(shortcut)
  assert.equal(await dialog.count(), 0)
  await press('Escape')
  await w.locator('.backdrop').first().waitFor({ state: 'hidden' })
  await set({ language: 'en', theme: 'day' })
  await w.locator('main.light').waitFor()
  await show()
  await dialog.evaluate((el) => {
    el.style.width = '350px'
  })
  await capture('palette-narrow')
  assert.equal(await box.getAttribute('aria-label'), 'Command palette')
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert(
    await dialog
      .locator('.command-label')
      .evaluateAll((labels) => labels.every((el) => el.scrollWidth <= el.clientWidth))
  )
  await box.fill('volume 62')
  await option('volume').click()
  await until((s) => s.prefs.volume === 0.62, 'click command')
  await show()
  await box.fill('bofangsudu')
  await option('speed').waitFor()
  await box.fill('')
  const ids = await dialog
    .locator('[data-command]')
    .evaluateAll((rows) => rows.map((row) => row.dataset.command))
  assert.equal(new Set(ids).size, ids.length)
  await box.fill(':')
  await press('v')
  await dialog.locator('.parameter-control input').waitFor()
  await dialog.locator('.parameter-control input').fill('44')
  await press('Enter')
  await until((s) => s.prefs.volume === 0.44, 'single key volume slider')
  await run('变调 -2')
  await until((s) => s.prefs.pitch === -2, 'pitch')
  await run('offset 0.3')
  await until((s) => s.prefs.offset === 0.3, 'lyric offset')
  await run('sleep --on 25')
  await until((s) => s.tools?.timer > Date.now() + 24 * 60000, 'timer flag')
  await run('sleep --off')
  await until((s) => !s.tools?.timer, 'timer cancelled')
  const before = (await state()).queue.map((row) => row.key)
  await run('队列 --end #1')
  await until((s) => s.queue[1].key === before[0], 'move batch')
  await run('undo')
  await until((s) => s.queue[0].key === before[0], 'undo batch')
  await show()
  await box.fill('queue @artist:"Synthetic"')
  assert.equal(await option('track').count(), 2)
  await box.fill('queue --bad')
  assert.equal(await option('track').count(), 0)
  await press('Escape')
  await dialog.getByRole('button', { name: 'Customize shortcuts' }).click()
  const editor = w.locator('.shortcut-editor')
  await editor.waitFor()
  const field = (id) => editor.locator('[data-binding="' + id + '"] input.hotkey')
  const bindings = await editor
    .locator('[data-binding]')
    .evaluateAll((rows) => rows.map((row) => row.dataset.binding))
  assert.deepEqual(bindings.sort(), [...ids, 'palette'].sort())
  if (shots) await w.screenshot({ path: join(shots, 'palette-shortcuts.png') })
  await field('palette').press('Control+Shift+p')
  await until((s) => s.prefs.commandKeys.palette?.key === 'Ctrl+Shift+P', 'palette key')
  await field('pitch').press('Control+Shift+p')
  await editor.getByRole('alert').waitFor()
  assert.equal((await state()).prefs.commandKeys.pitch, undefined)
  await field('pitch').press('Control+Shift+y')
  await until((s) => s.prefs.commandKeys.pitch?.key === 'Ctrl+Shift+Y', 'pitch key')
  await field('toggle').press('Control+Shift+y')
  await editor.getByRole('alert').waitFor()
  assert.equal((await state()).prefs.keyToggle, 'Ctrl+F5')
  await field('translation').press('Alt+Shift+t')
  await until((s) => s.prefs.commandKeys.translation?.key === 'Alt+Shift+T', 'translation key')
  await editor.getByRole('searchbox').fill('pitch')
  assert(await field('pitch').isVisible())
  await press('Escape')
  assert.equal(await editor.getByRole('searchbox').inputValue(), '')
  assert(await editor.isVisible())
  await press('Escape')
  await editor.waitFor({ state: 'hidden' })
  const mainButton = w.getByRole('button', { name: 'Main menu', exact: true })
  await mainButton.focus()
  await press('Control+Shift+p')
  await box.waitFor()
  await press('Control+Shift+p')
  await box.waitFor({ state: 'hidden' })
  const oldTranslation = (await state()).prefs.translation
  await press('Alt+Shift+t')
  await until((s) => s.prefs.translation !== oldTranslation, 'command direct dispatch')
  await press('Control+Shift+y')
  await box.waitFor()
  assert.equal(await box.inputValue(), 'pitch ')
  await press('Escape')
  await press('Escape')
  await press('Control+Shift+p')
  await box.fill('settings-shortcuts')
  await press('Enter')
  await editor.waitFor()
  await field('pitch').press('Backspace')
  await until((s) => s.prefs.commandKeys.pitch?.key === '', 'clear binding')
  await editor.getByRole('button', { name: 'Reset · Open command palette', exact: true }).click()
  await until((s) => !s.prefs.commandKeys.palette, 'restore default key')
  await press('Escape')
  await editor.waitFor({ state: 'hidden' })
  console.log(
    'PASS ' +
      ids.length +
      ' commands and matching shortcut fields, execute mode, queue flags, timer, conflict, direct execution, clear and reset'
  )
  await run('搜索 @NC 晴天')
  await w.locator('.lookup-term').getByText('晴天', { exact: true }).waitFor()
  assert.equal(await app.evaluate(() => globalThis.lastLookup.source), 'NC')
  await run('local')
  await w.locator('.track.item').first().waitFor()
  await run('listAll')
  await w.locator('.toolbar .primary').filter({ hasText: 'Play' }).first().waitFor()
  await run('listClear')
  await run('filter nonexistent-song')
  await w.locator('.track.item').first().waitFor({ state: 'hidden' })
  await run('filter ')
  await w.locator('.track.item').first().waitFor()
  console.log('PASS pinyin, source scoping, list selection and filtering')
  await run('search')
  await input.waitFor()
  const binding = process.platform === 'darwin' ? 'Meta+K' : 'Ctrl+K'
  await set({ keyMute: binding })
  await until((s) => s.prefs.keyMute === binding, 'custom binding registered')
  // A restored text field owns text-editing shortcuts. Move to the header
  // to exercise the existing player binding outside text entry.
  await input.focus()
  await press(shortcut)
  assert.equal(await dialog.count(), 0)
  assert.equal((await state()).prefs.mute, false)
  await w.getByRole('button', { name: 'Main menu', exact: true }).focus()
  await press(shortcut)
  await until((s) => s.prefs.mute, 'custom binding takes priority')
  assert.equal(await dialog.count(), 0)
  await set({ shortcutsOn: false, keyMute: 'Ctrl+M' })
  await w.waitForTimeout(100)
  await press(shortcut)
  assert.equal(await dialog.count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS online search hand-off, modal isolation, English, narrow panel and disabled shortcuts')
} finally {
  await app.close()
}
