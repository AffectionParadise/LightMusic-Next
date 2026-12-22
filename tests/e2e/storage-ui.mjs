import { _electron as electron } from 'playwright'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  truncateSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { answerPrompt } from '../helpers/decision.mjs'

const profile = mkdtempSync(join(tmpdir(), 'lightmusic-storage-'))
const shots = resolve('.scratch/runs/storage')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({ env, args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'] })
const id = 'a'.repeat(64)
const library = {
  version: 1,
  data: {
    [id]: {
      id,
      title: 'Test track',
      album: '',
      artist: '',
      duration: 56,
      format: 'FLAC',
      playbackNotes: { marks: [{ label: 'cue', time: 1 }], measurement: { wave: [1], lufs: -12, peak: 1 } }
    }
  },
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
    { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
  ],
  prefs: {
    autoCheckUpdates: false,
    autoResume: false,
    followOS: false,
    cachePolicy: 'manual',
    theme: 'default',
    reduce: true
  }
}
writeFileSync(join(profile, 'library.json'), JSON.stringify(library))
const before = join(profile, 'library.json.before-import')
writeFileSync(before, JSON.stringify(library))
const cache = join(profile, 'media-cache')
const MiB = 1024 * 1024
function fixture(name, size, old = false) {
  const path = join(cache, name)
  writeFileSync(path, '')
  truncateSync(path, size)
  if (old) utimesSync(path, 100, 100)
  return path
}
let app
try {
  app = await launch()
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const report = async () => JSON.parse(await send({ type: 'storageReport' }))
  const button = (name) => w.getByRole('button', { name, exact: true })
  const page = w.locator('.pref-page[data-page="storage"]')
  const settled = async () => page.locator('.cache-summary button.pill:enabled').waitFor()
  await button('设置').first().click()
  const pcm = fixture('b'.repeat(64) + '.wav', 8 * MiB)
  const stream = fixture('stream-12345678-aaaa-aaaa-aaaa-123456789acd.tmp', 4 * MiB)
  const image = fixture('c'.repeat(64) + '.png', MiB, true)
  const fresh = fixture('d'.repeat(64) + '.webp', MiB)
  const unknown = fixture('user-file.wav', 64)
  const initial = await report()
  assert.equal(initial.analysis.removable, 1)
  assert.equal(initial.media.images.available, MiB)
  assert.equal(initial.media.other.removable, 0)
  assert.equal(initial.copies.latest.bytes, readFileSync(before).length)
  await w.locator('.pref-grid nav [data-page="storage"]').click()
  await settled()
  assert.match(await page.locator('.storage-head').innerText(), /14.0 MiB[\s\S]*可释放 13.0 MiB/)
  const snap = async (name) => {
    await w.mouse.move(5, 5)
    await w
      .locator('.settings .dialog')
      .screenshot({ path: join(shots, name + '.png'), animations: 'disabled' })
  }
  await snap('usage')
  const pcmButton = button('清理转码音频')
  await pcmButton.click()
  await answerPrompt(w, 'settings', 'cancel')
  await settled()
  assert(existsSync(pcm))
  assert(await pcmButton.evaluate((el) => el === document.activeElement))
  assert.equal(await page.locator('.storage-feedback').count(), 0)
  await pcmButton.click()
  await answerPrompt(w, 'settings')
  await page.locator('.storage-feedback').waitFor()
  await settled()
  assert(!existsSync(pcm))
  assert(existsSync(stream) && existsSync(image))
  assert.match(await page.locator('.storage-feedback').innerText(), /8.0 MiB/)
  assert(await pcmButton.isDisabled())
  assert(await page.locator('.storage-feedback').evaluate((el) => el === document.activeElement))
  await button('清理缓存').click()
  await answerPrompt(w, 'settings')
  await page.locator('.storage-actions + .storage-feedback').waitFor()
  await settled()
  assert(!existsSync(stream) && !existsSync(image))
  assert(existsSync(fresh) && existsSync(unknown) && existsSync(before))
  assert.equal((await report()).analysis.removable, 1)
  await button('清理音频分析').click()
  await answerPrompt(w, 'settings')
  await page.locator('[data-kind="analysis"] .storage-feedback').waitFor()
  await settled()
  assert.equal((await report()).analysis.tracks, 0)
  const checkbox = (key) => page.locator('[data-pref="' + key + '"] input[type="checkbox"]')
  const replay = checkbox('memoryReplay')
  assert(await replay.isChecked())
  await replay.click()
  await w.waitForFunction(async () => !(await window.light.initial()).prefs.memoryReplay)
  await replay.click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.memoryReplay)
  await checkbox('diskCache').click()
  await w.waitForFunction(() => document.querySelector('[data-pref="memoryReplay"] input')?.disabled)
  await checkbox('streamCacheLimit').click()
  const limit = page.locator('[data-pref="streamCacheLimit"] input[type="number"]')
  await limit.fill('144')
  await limit.press('Enter')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.streamCacheLimit === 144)
  await settled()
  await send({ type: 'settings', patch: { language: 'en', theme: 'day' } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await page.getByText('Converted audio', { exact: true }).waitFor()
  await page.evaluate((el) => {
    el.scrollTop = 0
  })
  await snap('usage-en')
  assert.deepEqual(
    await page
      .locator('.pref-card,.storage-item,.storage-path,.storage-copies')
      .evaluateAll((nodes) =>
        nodes.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className)
      ),
    []
  )
  await w.locator('.pref-anchors button').last().click()
  await snap('backup-en')
  const save = join(profile, 'playlist.json')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ filePath, canceled: false })
  }, save)
  await page.locator('[data-pref="backup"] .import-action').click()
  await page.getByText('Playlist backup saved.', { exact: true }).waitFor()
  assert(Array.isArray(JSON.parse(readFileSync(save, 'utf8')).localPlaylists))
  const display = join(profile, 'display.json')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ filePath, canceled: false })
    dialog.showOpenDialog = async () => ({ filePaths: [filePath], canceled: false })
  }, display)
  const prefs = async () => w.evaluate(async () => (await window.light.initial()).prefs)
  const original = (await prefs()).fontSize
  await button('Export').click()
  await page.getByText('Display preferences saved.', { exact: true }).waitFor()
  assert.equal(JSON.parse(readFileSync(display, 'utf8')).settings.fontSize, original)
  await send({ type: 'settings', patch: { fontSize: original + 1 } })
  await button('Import').click()
  const prompt = await answerPrompt(w, 'settings', 'cancel')
  assert.match(prompt.detail, /lyrics · 1/)
  assert.equal((await prefs()).fontSize, original + 1)
  assert(await button('Import').evaluate((el) => el === document.activeElement))
  await button('Import').click()
  await answerPrompt(w, 'settings')
  await page.getByText('Display preferences applied.', { exact: true }).waitFor()
  assert.equal((await prefs()).fontSize, original)
  assert.equal((await prefs()).streamCacheLimit, 144)
  assert.deepEqual(errors, [])
  await app.close()
  app = await launch()
  const next = await app.firstWindow()
  await next.waitForFunction(() => !!window.light)
  const state = await next.evaluate(() => window.light.initial())
  assert.equal(state.prefs.streamCacheLimit, 144)
  const saved = JSON.parse(readFileSync(join(profile, 'library.json'), 'utf8'))
  assert.deepEqual(saved.data[id].playbackNotes.marks, [{ time: 1, label: 'cue' }])
  assert.equal(saved.data[id].playbackNotes.measurement, undefined)
  assert(existsSync(fresh) && existsSync(unknown) && existsSync(before))
  console.log(
    'PASS storage inventory, cancellation, scoped and bulk cleanup, protected files, analysis, export, narrow layout and persistence'
  )
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true })
}
