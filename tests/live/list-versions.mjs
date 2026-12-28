import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { listChecks } from '../helpers/list-return.mjs'

// 复用联网搜索实际入队的元数据，在暂停状态重启，保持音频探测关闭。
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-versions-'))
const file = join(profile.path, 'library.json')
writeFileSync(file, JSON.stringify({ version: 1, prefs: { autoResume: false, autoCheckUpdates: false,
  onlineLyrics: false, hotSearch: false, suggest: false, language: 'zh', languageSystem: false, preload: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
const search = await launch()
try {
  const w = await search.firstWindow()
  await w.locator('main').waitFor()
  await w.evaluate(async () => {
    const songs = await window.light.search('海阔天空', 'KG', 1)
    const item = songs.find(song => /Beyond/i.test(song.artist))
    if (!item) throw Error('没有找到可供匹配的歌曲')
    await window.light.send({ type: 'append', ids: [item.id] })
  })
} finally {
  await search.close()
}
const saved = JSON.parse(readFileSync(file, 'utf8'))
assert.ok(saved.queue.length)
saved.current = saved.queue[0].key
writeFileSync(file, JSON.stringify(saved))
const app = await launch()
try {
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  const win = await app.browserWindow(w)
  const { check } = listChecks(w, win)
  assert.equal(await w.evaluate(async () => (await window.light.initial()).playing), false)
  // 仅阻止版本列表之后的音频试读。候选仍由各音源实际匹配，未替换任何搜索结果。
  await app.evaluate(({ ipcMain }) => ipcMain.removeHandler('inspect-source'))
  await win.evaluate(b => {
    b.setContentSize(1032, 640)
    b.webContents.send('track-tool', 'sourceChoice')
  })
  await w.locator('.source-version').first().waitFor()
  console.log('matches', await w.locator('.source-version').count())
  await check('.source-versions')
  assert.equal(await w.evaluate(async () => (await window.light.initial()).playing), false)
} finally {
  await app.close()
}
