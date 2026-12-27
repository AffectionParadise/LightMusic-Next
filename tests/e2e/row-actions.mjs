import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-row-actions-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const fileName = 'sample.wav'
const path = join(profile.path, fileName)
const audio = guideWave(5)
writeFileSync(path, audio)
const secondPath = join(profile.path, 'other.wav')
writeFileSync(secondPath, audio)
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    folder: profile.path,
    data: {
      t: { id: 't', title: '晚风', path, duration: 5, format: 'WAV' },
      u: { id: 'u', title: '晚风', path: secondPath, duration: 5, format: 'WAV' }
    },
    lists: [{ id: 'local', title: '本地音乐', kind: 'local', ids: ['t', 'u'] }],
    queue: [{ key: 'q', id: 't' }, { key: 'q2', id: 't' }],
    jobs: [{
      id: '1'.repeat(64), state: '已完成', kind: 'music', title: fileName, fileName,
      bytes: audio.length, total: audio.length
    }],
    prefs: { language: 'zh', autoResume: false, reduce: true, onlineLyrics: false }
  })
)
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  await w.waitForSelector('main')
  // Count commands before playback can coalesce two requests into one session.
  await app.evaluate(({ ipcMain }) => {
    globalThis.rowCommands = []
    ipcMain.removeHandler('command')
    ipcMain.handle('command', (_, { type }) => {
      if (['play', 'select', 'playDownload', 'like'].includes(type)) globalThis.rowCommands.push(type)
      return ''
    })
  })
  const go = (name) => w.locator('aside').getByRole('button', { name, exact: true }).first().click()
  const doubleClick = async (target, expected) => {
    await target.dblclick()
    assert.deepEqual(await app.evaluate(() => globalThis.rowCommands.splice(0)), expected, String(target))
  }
  for (const [page, selector, play] of [
    ['本地音乐', '.track.item[data-row]', 'play'],
    ['播放队列', '.queue-entry', 'select']
  ]) {
    await go(page)
    const row = w.locator(selector).first()
    await doubleClick(row.locator('.favorite'), ['like', 'like'])
    await doubleClick(row.locator('.number'), [play])
    await doubleClick(row.locator('.track-name strong'), [play])
    // The OS can count two presses while a new row moves under the pointer.
    // Send the actual second press to a different item, including a repeat.
    await row.locator('.track-name strong').click()
    const other = w.locator(selector).nth(1).locator('.track-name strong')
    const rect = await other.boundingBox()
    assert.ok(rect)
    await w.mouse.move(rect.x + 3, rect.y + rect.height / 2)
    await w.mouse.down({ clickCount: 2 })
    await w.mouse.up({ clickCount: 2 })
    assert.deepEqual(await app.evaluate(() => globalThis.rowCommands.splice(0)), [], page + ' cross-row')
    await doubleClick(other, [play])
  }
  await go('下载管理')
  const job = w.locator('.job').first()
  await doubleClick(job.locator('input[type=checkbox]'), [])
  await doubleClick(job.locator('button.dl-art'), ['playDownload'])
  await doubleClick(job.locator('.job-status'), ['playDownload'])
  console.log('PASS nested list controls and single playback per double-click')
} finally {
  await app.close()
  profile.remove()
}
