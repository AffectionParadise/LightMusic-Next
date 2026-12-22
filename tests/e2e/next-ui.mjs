import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'next-reading-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/next-ui')
mkdirSync(shots, { recursive: true })
const id = '9'.repeat(64)
const path = join(dir, id + '.wav')
const wav = Buffer.alloc(44100 * 2 * 10 + 44)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(44100, 24)
wav.writeUInt32LE(88200, 28)
wav.writeUInt16LE(2, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(wav.length - 44, 40)
writeFileSync(path, wav)
writeFileSync(
  join(dir, id + '.qrc'),
  '[kana:2さ(0,250)だ(250,300)め(550,450)]\n[0,1800]運命(0,1000)を(1000,800)'
)
writeFileSync(join(dir, id + '.roma.lrc'), '[00:00]unmei o')
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        filename: id + '.wav',
        format: 'WAV',
        title: 'ひかり',
        artist: 'Test',
        duration: 10,
        qualityChecked: true
      }
    },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    queue: [{ key: 'entry', id }],
    current: 'entry',
    time: 0.2,
    prefs: {
      hotSearch: false,
      suggest: false,
      autoResume: false,
      furigana: true,
      romaji: false,
      onlineLyrics: false
    }
  })
)
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const state = () => w.evaluate(() => window.light.initial())
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  await w.waitForFunction(() => window.light.initial().then((s) => s.lines.length > 0))
  const icons = await app.evaluate(({ nativeImage, app }) => {
    const fs = process.getBuiltinModule('node:fs'),
      path = process.getBuiltinModule('node:path')
    const asset = (name) => fs.readFileSync(path.join(app.getAppPath(), 'resources', 'logo.' + name))
    const windows = asset('ico'),
      mac = asset('icns'),
      pngs = [asset('png')]
    for (let i = 6; i < 6 + 16 * windows.readUInt16LE(4); i += 16) {
      const start = windows.readUInt32LE(i + 12)
      pngs.push(windows.subarray(start, start + windows.readUInt32LE(i + 8)))
    }
    for (let i = 8; i < mac.length;) {
      const length = mac.readUInt32BE(i + 4)
      if (length < 8) throw Error('Invalid icns entry')
      pngs.push(mac.subarray(i + 8, i + length))
      i += length
    }
    return pngs.map((buf) => {
      const img = nativeImage.createFromBuffer(buf)
      const n = img.getSize().width,
        pixels = img.toBitmap()
      const alpha = (x, y) => pixels[4 * (y * n + x) + 3]
      return [n, alpha(0, 0), alpha(0, n - 1), alpha(n - 1, 0), alpha(n - 1, n - 1), alpha(n / 2, n / 2)]
    })
  })
  assert.ok(icons.length >= 12)
  for (const [width, ...values] of icons)
    assert.deepEqual(values, [0, 0, 0, 0, 255], 'Rounded corners at ' + width)
  assert.equal(await w.locator('header .brand b').innerText(), 'LightMusic')
  console.log('PASS LightMusic, rounded PNG and all ICO / ICNS entries', icons.length)
  const original = (await state()).lines[0]
  assert.equal(original.furigana[0].reading, 'さだめ')
  assert.equal(original.roman, undefined)
  await set({ romaji: true })
  assert.equal((await state()).lines[0].roman, 'unmei o')
  await set({ furigana: false })
  assert.equal((await state()).lines[0].furigana, undefined)
  await set({ romaji: false, furigana: true })
  assert.equal((await state()).lines[0].furigana[0].reading, 'さだめ')
  console.log('PASS local QRC overrides romanization, independent toggles')
  const menu = w.locator('.popup-menu.main-menu')
  for (const [lang, width, height] of [
    ['zh', 1120, 720],
    ['en', 690, 490]
  ]) {
    if (lang === 'en') await set({ language: 'en' })
    await app.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .setContentSize(...size),
      [width, height]
    )
    await w.getByRole('button', { name: lang === 'en' ? 'Main menu' : '主菜单', exact: true }).click()
    await menu.waitFor()
    await w.waitForTimeout(275)
    assert.equal(await menu.locator('.menu-heading').count(), 3)
    const items = menu.locator('button')
    assert.deepEqual(await items.evaluateAll((buttons) => buttons.map((b) => b.querySelector('[data-icon]')?.dataset.icon)), [
      'commandPalette', 'file', 'addFolder', 'homeLibrary', 'podcast', 'musicIsland', 'findIsland', 'desktop',
      'mini', 'spectrum', 'palette', 'settings', 'users', 'updateApp', 'donate', 'settingsGuide'
    ])
    assert.equal(
      await menu.evaluate(
        (el) =>
          (el.scrollHeight <= el.clientHeight + 1 ||
            (el.scrollHeight > innerHeight - 70 && getComputedStyle(el).overflowY === 'auto')) &&
          el.scrollWidth <= el.clientWidth + 1 &&
          el.getBoundingClientRect().bottom < innerHeight
      ),
      true
    )
    // The full menu scrolls in short windows. Each focused item must still fit.
    for (let i = 0; i < await items.count(); i++) {
      await w.keyboard.press(i === 0 ? 'Home' : 'ArrowDown')
      assert.ok(await items.nth(i).evaluate((button) => {
        const frame = button.closest('.main-menu').getBoundingClientRect()
        const rect = button.getBoundingClientRect()
        return button === document.activeElement && rect.top >= frame.top - 1 && rect.bottom <= frame.bottom + 1
      }))
    }
    await menu.screenshot({ path: join(shots, 'main-menu-' + lang + '.png') })
    await w.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
  }
  console.log('PASS main menu, small window, both languages, Escape')
  const packet = (cmd, data) => {
    const b = Buffer.alloc(24)
    b.set([9, cmd, 0, 0, ...data])
    return b
  }
  const cdg = join(dir, 'graphic.cdg')
  writeFileSync(cdg, Buffer.concat([packet(30, [0, 0, 60, 0]), packet(6, [0, 1, 1, 1, 32])]))
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, cdg)
  await w.evaluate(() => window.light.send({ type: 'openLyrics' }))
  await w.getByRole('button', { name: 'Now playing', exact: true }).first().click()
  await w.waitForFunction(
    () =>
      document.querySelector('canvas[aria-label="CD+G"]')?.getContext('2d').getImageData(0, 0, 1, 1)
        .data[0] === 255
  )
  await set({ onlineLyrics: true })
  assert.equal((await state()).lyricFormat, 'cdg')
  assert.deepEqual(errors, [])
  console.log('PASS manual CD+G, real pixel colour, no network override')
} finally {
  await app.close()
}
