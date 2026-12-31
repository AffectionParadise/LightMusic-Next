import '../helpers/test-output.mjs'
import { checkSlide } from '../helpers/slide-mark.mjs'
import { execFileSync } from 'node:child_process'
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
async function checkCategories(en) {
  const row = dialog.locator('.command-groups')
  const buttons = row.getByRole('button')
  const arrows = dialog.locator('.command-page')
  const first = buttons.first()
  const last = buttons.last()
  const visible = async () => {
    const result = await row.evaluate(async (el) => {
      await document.fonts.ready
      await new Promise(requestAnimationFrame)
      const r = el.getBoundingClientRect()
      const entries = [...el.querySelectorAll('button')].map((item) => {
        const box = item.getBoundingClientRect()
        const content = item.querySelector('.command-choice').getBoundingClientRect()
        return {
          text: item.innerText,
          visible: box.right > r.left + 1 && box.left < r.right - 1,
          fits: box.left >= r.left - 1 && box.right <= r.right + 1 && content.width <= box.width + 1
        }
      })
      return entries.filter((item) => item.visible)
    })
    assert.ok(result.length >= 2 && result.every((item) => item.fits), JSON.stringify(result))
    return result.map((item) => item.text)
  }
  const names = await buttons.allInnerTexts()
  const pages = [await visible()]
  assert.ok(await arrows.first().isDisabled())
  for (let i = 0; i < names.length && !(await arrows.last().isDisabled()); i++) {
    await arrows.last().click()
    pages.push(await visible())
  }
  assert.deepEqual([...new Set(pages.flat())], names)
  assert.ok(await arrows.last().isDisabled())
  assert.equal(await first.getAttribute('aria-pressed'), 'true')
  assert.ok(await box.evaluate((el) => el === document.activeElement))
  for (const page of pages.slice(0, -1).reverse()) {
    await arrows.first().click()
    assert.deepEqual(await visible(), page)
  }
  assert.ok(await arrows.first().isDisabled())
  await first.press('End')
  assert.ok(await last.evaluate((el) => el === document.activeElement))
  assert.ok((await visible()).includes(names.at(-1)))
  await press('ArrowLeft')
  await press('ArrowRight')
  await press('Enter')
  assert.equal(await last.getAttribute('aria-pressed'), 'true')
  assert.ok(await box.evaluate((el) => el === document.activeElement))
  const heading = dialog.locator('.command-heading [role=status]')
  const count = await dialog.getByRole('option').count()
  assert.equal(await heading.innerText(), (en ? 'Settings pages' : '设置页面') + ' · ' + count)
  assert.ok(await heading.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.ok(
    await row.evaluate((el) => {
      const mark = el.querySelector('.slide-mark').getBoundingClientRect()
      const selected = el.querySelector('[aria-pressed=true]').getBoundingClientRect()
      return Math.abs(mark.left - selected.left) < 1 && Math.abs(mark.width - selected.width) < 1
    })
  )
  await capture(en ? 'category-narrow' : 'category')
  const initialWidth = await dialog.evaluate((el) => el.style.width)
  for (const width of ['420px', '580px', '350px', initialWidth]) {
    await dialog.evaluate(async (el, value) => {
      el.style.width = value
      await new Promise(requestAnimationFrame)
    }, width)
    assert.ok((await visible()).includes(names.at(-1)))
    assert.ok(await heading.evaluate((el) => el.scrollWidth <= el.clientWidth))
  }
  await box.fill('missing-command')
  assert.equal(await dialog.getByRole('option').count(), 0)
  assert.ok((await heading.innerText()).endsWith(' · 0'))
  assert.equal(await last.getAttribute('aria-pressed'), 'true')
  await press('Escape')
  assert.equal(await box.inputValue(), '')
  assert.equal(await first.getAttribute('aria-pressed'), 'true')
  assert.ok((await visible()).includes(names[0]))
  await row.hover()
  await w.mouse.wheel(0, 120)
  await w.waitForFunction(() => document.querySelector('.command-groups').scrollLeft > 0)
  assert.ok(!(await visible()).includes(names[0]))
  assert.equal(await first.getAttribute('aria-pressed'), 'true')
  await w.mouse.wheel(0, -120)
  await w.waitForFunction(() => document.querySelector('.command-groups').scrollLeft < 1)
  if (!en) {
    await w.emulateMedia({ reducedMotion: 'no-preference' })
    await set({ reduce: false })
    await w.locator('main:not(.reduce):not(.still-feedback)').waitFor()
    await checkSlide(row, 'button:nth-of-type(2)', { stable: true })
    await checkSlide(row, 'button:first-of-type', { stable: true })
    // 连点和逐页翻动应到达同一终点。
    for (const [arrow, page] of [
      [arrows.last(), pages.at(-1)],
      [arrows.first(), pages[0]]
    ]) {
      await arrow.evaluate((el, n) => {
        for (let i = 0; i < n; i++) el.click()
      }, pages.length - 1)
      await w.waitForFunction((el) => el.disabled, await arrow.elementHandle())
      assert.deepEqual(await visible(), page)
    }
    await set({ reduce: true })
    await w.locator('main.reduce').waitFor()
    await checkSlide(row, 'button:nth-of-type(2)', { animated: false, stable: true })
    await press('Escape')
  }
  console.log('PASS whole categories, paging, wheel, keyboard, count and focus', {
    en,
    count: names.length
  })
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
  if (shots) await dialog.locator('.command-rail').screenshot({ path: join(shots, 'navigation.png') })
  assert(await box.evaluate((node) => document.activeElement === node))
  await checkCategories(false)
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
  await dialog.locator('.parameter-control [data-icon="decrease"]').waitFor()
  await dialog.locator('.parameter-control [data-icon="increase"]').waitFor()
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
  await run('volume down')
  await until((s) => s.prefs.volume === 0.35, 'volume down rounds to slider precision')
  await run('volume up')
  await until((s) => s.prefs.volume === 0.4, 'volume up restores the original level')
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
  await checkCategories(true)
  assert.equal(await box.getAttribute('aria-label'), 'Command palette')
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert(
    await dialog
      .locator('.command-label')
      .evaluateAll((labels) => labels.every((el) => el.scrollWidth <= el.clientWidth))
  )
  await box.fill('volume 101')
  const reason = option('volume').locator('.command-detail')
  await reason.waitFor()
  assert.ok(await reason.evaluate(el => {
    const row = el.closest('[role=option]')
    return row.ariaDisabled === 'true' && el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollHeight <= el.clientHeight + 1 && row.scrollWidth <= row.clientWidth + 1
  }), 'Disabled reason clipped in the narrow palette')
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
  await run('volume up')
  await until((s) => s.prefs.volume === 0.49, 'multiword volume up')
  await run('set volume 44')
  await until((s) => s.prefs.volume === 0.44, 'set volume')
  await run('sound bass')
  await until((s) => s.prefs.soundScene === 'deep', 'Folia sound alias')
  await run('eq-rock')
  await until((s) => s.prefs.eq.join() === '1,2,3,1,-2,-1,1,4,3,0', 'EQ preset')
  await run('replaygain album')
  await until((s) => s.prefs.replay && s.prefs.albumGain && !s.prefs.smartGain, 'album gain')
  await run('replaygain auto')
  await until((s) => s.prefs.replay && s.prefs.smartGain, 'smart balance')
  await run('replaygain off')
  await until((s) => !s.prefs.replay, 'gain off')
  await run('gapless')
  await until((s) => s.prefs.transition === 'gapless', 'gapless')
  await run('normal-transition')
  await until((s) => s.prefs.transition === 'normal', 'normal transition')
  await run('sleep --tracks 3')
  await until((s) => s.tools?.remainingTracks === 3, 'track count timer')
  await run('sleep --at 23:19')
  await until((s) => s.tools?.timer && !s.tools?.remainingTracks, 'wall clock timer')
  await run('sleep --finish 10')
  await until((s) => s.tools?.finishTrack, 'finish current track')
  await run('sleep --off')
  await run('queue keep open')
  await until((s) => s.prefs.queueKeepOpen, 'keep queue palette open')
  await show()
  await box.fill('q #1')
  await press('Enter')
  await until((s) => s.current === 'entry', 'pick first occurrence')
  assert(await box.isVisible())
  assert.equal(await box.inputValue(), 'q #1')
  await box.fill('queue #2')
  await press('Enter')
  await until((s) => s.current === 'repeat', 'pick second occurrence')
  await press('Escape')
  await press('Escape')
  await run('queue-keep-open')
  await until((s) => !s.prefs.queueKeepOpen, 'restore automatic close')
  await run('pause')
  await until((s) => !s.playing, 'pause before marking')
  await run('bookmark Intro')
  await until((s) => s.tools?.notes.marks.some((m) => m.label === 'Intro'), 'named bookmark')
  await show()
  await box.fill('bookmarks Intro')
  assert.equal(await dialog.getByRole('option').count(), 1)
  await press('Enter')
  await dialog.waitFor({ state: 'detached' })
  console.log(
    'PASS English commands, ReplayGain, scenes, EQ, sleep modes, queue keep-open and bookmark picker'
  )
  const original = await state()
  await run('save for later')
  const savedTracks = (s) => s.lists.find((l) => l.id === 'scratchpad')?.ids
  await until((s) => savedTracks(s)?.length === 1, 'added to scratchpad')
  await send({ type: 'jot', ids: [id, id] })
  assert.deepEqual(savedTracks(await state()), [id])
  assert.deepEqual((await state()).queue, original.queue)
  await show()
  await box.fill('play playlist next ' + (await state()).lists.find((l) => l.id === 'scratchpad').title)
  assert.equal(await dialog.getByRole('option').count(), 1)
  await press('Escape')
  await press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await run('spectrum twin wave')
  await until((s) => s.prefs.spectrumType === 'mirrorWave', 'spectrum by name')
  await run('spectrum-ground')
  await until((s) => s.prefs.spectrumType === 'ground', 'restore spectrum')
  await run('visualizer sonnet')
  await until((s) => s.prefs.style === 'sonnet', 'choose visualizer')
  await run('visualizer-previous')
  await until((s) => s.prefs.style === 'tune', 'previous visualizer')
  await run('visualizer-normal')
  await until((s) => s.prefs.style === 'normal', 'visualizer by name')
  await run('theme night')
  await until((s) => s.prefs.theme === 'night', 'pick theme')
  await run('theme-default')
  await until((s) => s.prefs.theme === 'default', 'restore theme')
  await run('seek 0:03')
  await until((s) => Math.abs(s.time - 3) < 0.2, 'move away from bookmark')
  await run('add note First verse')
  await until((s) => s.tools?.notes.marks.some((m) => m.label === 'First verse'), 'timestamped song note')
  const existing = await state()
  await send({
    type: 'playbackTools',
    session: existing.session,
    action: 'note',
    value: 3,
    label: 'Replacement'
  })
  assert.deepEqual((await state()).tools.notes.marks, existing.tools.notes.marks)
  await run('notes First verse')
  await run('unjot')
  await until((s) => savedTracks(s)?.length === 0, 'remove from scratchpad only')
  assert.deepEqual((await state()).queue, original.queue)
  console.log('PASS scratchpad, playlist selector, song notes, visualizers and themes')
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
  if (process.platform==='win32') {
    const blocked = () => app.evaluate(({BrowserWindow}) => {
      const main = BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().endsWith('#main'))
      let value = false
      main.emit('system-context-menu',{preventDefault(){value=true}},{x:0,y:0})
      return value
    })
    await field('pitch').focus()
    await field('pitch').press('Alt+Space')
    await until(s=>s.prefs.commandKeys.pitch?.key==='Alt+Space','Alt+Space')
    assert.equal(await blocked(),true)
    await field('pitch').press('Backspace')
    await until(s=>!s.prefs.commandKeys.pitch?.key,'Clear capture')
    await field('pitch').dispatchEvent('keyup',{key:' ',code:'Space',altKey:true})
    await until(s=>s.prefs.commandKeys.pitch?.key==='Alt+Space','Alt+Space release')
    await editor.locator('[data-binding=pitch] button.btn').click()
    await until(s=>s.prefs.commandKeys.pitch===undefined,'Restore default after release')
    await field('pitch').blur()
    assert.equal(await blocked(),false)
  }
  await field('mute').press('Control+i')
  await editor.getByRole('alert').waitFor()
  assert.equal((await state()).prefs.keyMute, 'Ctrl+M')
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
  // 渐隐期间浮层仍挂载，只有活动副本可拦截按键。
  await mainButton.focus()
  await w.evaluate(() => {
    const shell = document.createElement('div')
    shell.id = 'shortcut-overlay'
    shell.innerHTML = '<div class="backdrop"></div>'
    document.body.append(shell)
  })
  await press('Control+Shift+p')
  assert.equal(await dialog.count(), 0)
  await w.evaluate(() => {
    document.getElementById('shortcut-overlay').inert = true
  })
  await press('Control+Shift+p')
  await box.waitFor()
  await press('Escape')
  await w.evaluate(() => document.getElementById('shortcut-overlay').remove())
  const oldMute = (await state()).prefs.mute
  const beforeEdit = (await state()).prefs.translation
  await w.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'editor-guards'
    fixture.innerHTML =
      '<textarea></textarea><input type="range"><div contenteditable="plaintext-only"><span>text</span></div><div role="textbox" tabindex="0"></div>'
    document.body.append(fixture)
  })
  for (const selector of ['textarea', '[contenteditable]', '[role=textbox]', 'input']) {
    const target = w.locator('#editor-guards ' + selector)
    await target.focus()
    await press('Control+m')
    await press('Control+Shift+p')
    await press('Alt+Shift+t')
    assert(!(await dialog.isVisible()), 'mistaken palette activation on ' + selector)
    assert.equal((await state()).prefs.mute, oldMute)
    assert.equal((await state()).prefs.translation, beforeEdit)
  }
  await w.evaluate(() => document.getElementById('editor-guards').remove())
  await mainButton.focus()
  await mainButton.dispatchEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true, repeat: true })
  await mainButton.dispatchEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true, isComposing: true })
  assert.equal((await state()).prefs.mute, oldMute)
  console.log('PASS editors, IME, key repeat and legacy shortcut reservations')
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
  await run('sort by file name')
  await until((s) => s.prefs.sort === 'filename', 'sort by file name')
  await run('sort descending')
  await until((s) => s.prefs.desc, 'sort descending')
  await run('sort ascending')
  await run('sort-default')
  await until((s) => !s.prefs.desc && !s.prefs.sort, 'reset sort')
  await run('listAll')
  await run('jot selection')
  await until((s) => savedTracks(s)?.length === 1, 'save selected tracks for later')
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
  // 恢复后的文本框接管编辑快捷键。移至页头验证非输入态播放器绑定。
  await input.focus()
  await press(shortcut)
  assert.equal(await dialog.count(), 0)
  assert.equal((await state()).prefs.mute, false)
  await w.getByRole('button', { name: 'Main menu', exact: true }).focus()
  await press(shortcut)
  await until((s) => s.prefs.mute, 'custom binding takes priority')
  assert.equal(await dialog.count(), 0)
  if (process.platform === 'win32' && process.env.LIGHTMUSIC_NATIVE_KEYS === '1') {
    const p = (await state()).prefs
    await set({
      keyMute: 'Ctrl+F8',
      commandKeys: { ...p.commandKeys, mute: { key: 'Ctrl+F8', global: true } }
    })
    await until((s) => s.prefs.keyMute === 'Ctrl+F8', 'native binding')
    assert(await app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Ctrl+F8')))
    execFileSync(
      process.env.LIGHTMUSIC_PWSH || 'pwsh.exe',
      ['-NoProfile', '-NonInteractive', '-File', 'tests/helpers/press-shortcut.ps1'],
      { windowsHide: true }
    )
    await until((s) => s.prefs.mute !== p.mute, 'native shortcut reached player through IPC')
    assert.deepEqual((await state()).shortcutReceived, ['mute'])
    await set({ keyMute: 'Ctrl+M', commandKeys: p.commandKeys })
    await until((s) => s.prefs.keyMute === 'Ctrl+M', 'remove native binding')
    assert(!(await app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Ctrl+F8'))))
    assert.deepEqual((await state()).shortcutReceived, [])
    console.log('PASS Windows native hotkey through the background player, IPC, mute state and cleanup')
  }
  await set({ shortcutsOn: false, keyMute: 'Ctrl+M' })
  await w.waitForTimeout(100)
  await press(shortcut)
  assert.equal(await dialog.count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS online search hand-off, modal isolation, English, narrow panel and disabled shortcuts')
} finally {
  await app.close()
}
