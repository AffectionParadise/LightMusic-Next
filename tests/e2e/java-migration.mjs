import { _electron as electron } from 'playwright'
import { answerPrompt } from '../helpers/decision.mjs'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import assert from 'node:assert/strict'
const base = mkdtempSync(join(tmpdir(), 'lm-java-import-'))
const file = join(base, 'config.lmd')
const shots = resolve('.scratch/runs/java-migration')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: join(base, 'profile'), LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const a = join(base, 'A.wav'),
  b = join(base, 'B.wav')
for (const path of [a, b]) {
  const wave = Buffer.alloc(44 + 44100 * 2 * 16)
  wave.write('RIFF')
  wave.writeUInt32LE(wave.length - 8, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(44100, 24)
  wave.writeUInt32LE(88200, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(wave.length - 44, 40)
  writeFileSync(path, wave)
}
const data = deflateSync(
  JSON.stringify({
    tabIndex: 0,
    personalTabIndex: 0,
    localPlaylistIndex: 1,
    localPlaylists: [
      { localPlaylistIsDefault: true },
      { localPlaylistName: '海风', localPlaylistMusicList: [a, b, a] }
    ],
    playQueue: [a, 'bad', b, a],
    currSong: 2,
    playbackPosition: 12,
    videoOnly: true,
    catalogs: [base],
    desktopLyricView: { x: 10000, y: 10000, width: 560 },
    volume: 25,
    playbackPreferences: { rememberPosition: true },
    audioEffects: {
      preset: 'user:Morning',
      presets: { Morning: { gains: Array(10).fill(1) } },
      fir: [0, 1],
      firLatency: 1
    },
    customThemes: [{ name: '云杉', themeId: 'custom-1', bgColor: '1d302a', selectedColor: '96ccb8' }],
    currentThemeId: 'custom-1'
  })
)
writeFileSync(file, data)
let app, w
const read = () => w.evaluate(() => window.light.initial())
const send = (c) => w.evaluate((c) => window.light.send(c), c)
async function launch() {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  await w.waitForSelector('main')
  await app.evaluate(({ dialog, app }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    // Test owns the relaunch to keep Electron confined to its temporary profile.
    app.relaunch = () => {}
  }, file)
}
async function load(answer) {
  const task = send({ type: 'legacy' })
  const modal = w.locator('dialog.decision[open]')
  await modal.waitFor()
  assert.match(await modal.innerText(), /跳过 1 项/)
  if (answer === 'skipDesigns') {
    await modal.getByRole('checkbox').uncheck()
    await modal.locator('[data-answer="confirm"]').click()
    return task
  }
  if (answer === 'confirm') {
    await w.waitForTimeout(250)
    await modal.screenshot({ path: join(shots, 'preview.png') })
  }
  await answerPrompt(w, 'backup', answer)
  return task
}
async function rollback(answer) {
  const closed = app.waitForEvent('close', { timeout: 12000 })
  const result = send({ type: 'restore' }).catch(() => {})
  await answerPrompt(w, 'backup', answer)
  await closed
  await result
  await launch()
}
try {
  await launch()
  await send({ type: 'settings', patch: { volume: 0.7 } })
  assert.equal(await load('cancel'), '')
  assert.equal((await read()).lists.length, 2)
  assert.match(await load('alternate'), /已导入/)
  const merged = await read()
  assert.equal(merged.lists[2].ids.length, 3)
  assert.equal(merged.queue.length, 0)
  assert.equal(merged.prefs.volume, 0.7)
  assert.match(await load('confirm'), /已导入/)
  await w.getByRole('button', { name: '海风', exact: true }).waitFor()
  async function verify() {
    const s = await read()
    assert.equal(s.current, s.queue[1].key)
    assert.equal(s.tracks[s.queue[1].id].title, 'B')
    assert.equal(s.time, 12)
    assert.equal(s.playing, false)
    assert.equal(s.lists[2].ids.length, 3)
    assert.equal(s.prefs.volume, 0.25)
    assert.equal(s.prefs.firLatency, 1)
    assert.equal(s.prefs.videoFocus, true)
    assert.equal(s.prefs.videoOnly, false)
    assert.equal(s.presets[0].name, 'Morning')
    assert.equal(s.prefs.theme, s.themes[0].id)
    assert.equal(s.catalogRoots.length, 1)
    assert.equal(s.navigation.page, s.lists[2].id)
  }
  await verify()
  await app.close()
  await launch()
  await verify()
  console.log(
    'PASS full and selective import, repeated titles, Java theme and preset, intended B at 12s after restart'
  )
  const opening = app.waitForEvent('window')
  await send({ type: 'desktop' })
  const desk = await opening
  await desk.locator('.desk-view').waitFor()
  const window = await app.browserWindow(desk)
  const rect = await window.evaluate((w) => w.getBounds())
  const area = await app.evaluate(({ screen }, rect) => screen.getDisplayMatching(rect).workArea, rect)
  assert.ok(Math.abs(rect.width - 560) <= 1)
  assert.ok(Math.abs(area.x + area.width - rect.x - rect.width - 16) <= 1)
  assert.ok(Math.abs(area.y + area.height - rect.y - rect.height - 16) <= 1)
  await send({ type: 'desktop' })
  console.log('PASS nested Java desktop lyric position after restart', rect)
  await rollback('confirm')
  assert.equal((await read()).lists.length, 3)
  assert.equal((await read()).prefs.volume, 0.7)
  await rollback('alternate')
  assert.equal((await read()).lists.length, 2)
  assert.deepEqual(readFileSync(file), data)
  await load('skipDesigns')
  const noDesigns = await read()
  assert.equal(noDesigns.presets.length, 0)
  assert.equal(noDesigns.themes.length, 0)
  assert.equal(noDesigns.time, 12)
  console.log('PASS both rollback targets via real dialogs and isolated restarts. Source bytes unchanged.')
} finally {
  await app?.close().catch(() => {})
}
