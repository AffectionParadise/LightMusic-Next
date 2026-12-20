import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { guideWave } from '../helpers/guide-wave.mjs'
import { clickGlyph } from '../helpers/icon-target.mjs'

const folder = mkdtempDisposableSync(join(tmpdir(), 'lm-icon-outcomes-'))
const profile = folder.path
const art = readFileSync(resolve('resources/theme/images/default.png'))
const name = createHash('sha256').update(art).digest('hex') + '.png'
const src = 'light://cover/' + name
const file = join(profile, 'export.png')
const first = 'a'.repeat(64)
const second = 'b'.repeat(64)
mkdirSync(join(profile, 'media-cache'))
writeFileSync(join(profile, 'media-cache', name), art)
function sample(id, title, cover) {
  const path = join(profile, title + '.wav')
  writeFileSync(path, guideWave(15))
  return { id, title, path, cover, coverChecked: true, duration: 15, format: 'WAV' }
}
writeFileSync(join(profile, 'library.json'), JSON.stringify({
  version: 1,
  data: {
    [first]: sample(first, '封面样本', src),
    [second]: sample(second, '预览样本', 'data:image/png;base64,' + art.toString('base64'))
  },
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [first, second] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  queue: [{ id: first, key: 'one' }, { id: second, key: 'two' }],
  current: 'one',
  prefs: { onlineLyrics: false, autoResume: false, hotSearch: false, autoCheckUpdates: false, reduce: true }
}))
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=1'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(6500)
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const palette = w.locator('dialog.command-palette')
  const option = (key) => palette.locator('[data-command="' + key + '"]')
  const show = async () => {
    await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
    await palette.waitFor()
  }
  const run = async (key) => {
    await show()
    const row = option(key)
    assert.equal(await row.getAttribute('aria-disabled'), 'false', key)
    await clickGlyph(w, row)
    await palette.waitFor({ state: 'hidden' })
  }
  const checked = w.locator('.track[data-track].selected')
  await run('listAll')
  await checked.first().waitFor({ state: 'attached' })
  assert.equal(await checked.count(), 2)
  await run('listInvert')
  await checked.first().waitFor({ state: 'detached' })
  await run('listAll')
  await run('listClear')
  await checked.first().waitFor({ state: 'detached' })
  const mute = (await read()).prefs.mute
  await run('mute')
  assert.equal((await read()).prefs.mute, !mute)
  await run('mute')
  assert.equal((await read()).prefs.mute, mute)
  await show()
  await clickGlyph(w, option('volume'))
  const input = palette.getByRole('combobox')
  assert.ok(await input.inputValue())
  assert(await input.evaluate((el) => document.activeElement === el))
  await input.fill('volume 35')
  await clickGlyph(w, option('volume'))
  await palette.waitFor({ state: 'hidden' })
  assert.equal((await read()).prefs.volume, 0.35)
  console.log('PASS selection, inversion, clear, mute and parameter entry')

  // Keep the first native save request pending. No system dialog or user file is involved.
  await app.evaluate(({ dialog }, file) => {
    globalThis.saves = 0
    dialog.showSaveDialog = () => {
      globalThis.saves++
      if (globalThis.saves === 1) {
        return new Promise(resolve => { globalThis.cancelSave = () => resolve({ canceled: true }) })
      }
      return Promise.resolve({ canceled: false, filePath: file })
    }
  }, file)
  async function expectSaveCount(n) {
    await app.evaluate(async (_, expected) => {
      for (let i = 0; i < 100 && globalThis.saves < expected; i++) {
        await new Promise(resolve => setTimeout(resolve, 25))
      }
    }, n)
    assert.equal(await app.evaluate(() => globalThis.saves), n)
  }
  assert.equal((await read()).tracks[first].cover, src)
  await w.evaluate(src => window.dispatchEvent(new CustomEvent('lightmusic-artwork', {
    detail: { src, title: '封面样本' }
  })), src)
  const save = w.getByRole('button', { name: '导出图片', exact: true })
  await save.waitFor()
  const point = await clickGlyph(w, save, 'svg, [data-icon]')
  await expectSaveCount(1)
  assert.equal(await save.getAttribute('aria-busy'), 'true')
  assert(await save.isDisabled())
  await w.mouse.click(point.x, point.y)
  await app.evaluate(() => globalThis.cancelSave())
  await w.waitForFunction(() => document.querySelector('.resource-action')?.getAttribute('aria-busy') === 'false')
  assert(!existsSync(file))
  await clickGlyph(w, save)
  await w.locator('.resource-action [aria-live]').filter({ hasText: '图片已保存' }).waitFor()
  await expectSaveCount(2)
  assert.equal(readFileSync(file).subarray(1, 4).toString(), 'PNG')
  assert(await save.evaluate(el => document.activeElement === el))
  await w.keyboard.press('Escape')
  await save.waitFor({ state: 'hidden' })
  console.log('PASS one native request on repeated click, cancel, retry and PNG output')

  await run('saveCover')
  await w.getByText('图片已保存', { exact: true }).first().waitFor()
  await expectSaveCount(3)
  await w.evaluate(() => window.light.send({ type: 'next' }))
  await w.waitForFunction(async () => (await window.light.initial()).current === 'two')
  assert.match((await read()).tracks[second].cover, /^data:/)
  await show()
  const unavailable = option('saveCover')
  assert.equal(await unavailable.getAttribute('aria-disabled'), 'true')
  await clickGlyph(w, unavailable)
  assert(await palette.isVisible())
  await expectSaveCount(3)
  assert.equal(await w.getByText('参数不正确').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS save-cover command and unavailable image feedback')
} finally {
  await app.close()
  folder.remove()
}
