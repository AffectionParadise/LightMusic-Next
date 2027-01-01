import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { listeningLibrary } from '../helpers/listening-library.mjs'

// 仅检查回顾的主动暂停、手动切页与预设，不依赖前台时钟，不输出音视频。
const root = resolve('.scratch/runs')
mkdirSync(root, { recursive: true })
const dir = mkdtempSync(join(root, 'visual-options-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const { tracks, lists, ids } = listeningLibrary(dir)
const date = new Date()
const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
writeFileSync(join(dir, '0.lrc'), '[00:00]样本一\n[00:03]样本二\n[00:06]样本三\n[00:09]样本四\n[00:12]样本五\n')
writeFileSync(join(dir, 'library.json'), JSON.stringify({
  version: 1, lists, history: ids,
  listening: tracks.map(({ id, title, artist }, i) => ({ id, title, artist, slots: { [day * 4 + 1]: 60000 + i * 1000 } })),
  data: Object.fromEntries(tracks.map(t => [t.id, { ...t, qualityChecked: true }])),
  queue: [{ id: ids[0], key: 'sample' }], current: 'sample',
  prefs: {
    language: 'zh', autoResume: false, autoCheckUpdates: false, onlineLyrics: false,
    hotSearch: false, output: 'browser', annualTabEnabled: true, reduce: false, followSystemMotion: false
  }
}))

const errors = []
let app
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
async function launch() {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const w = await app.firstWindow()
  w.on('pageerror', error => errors.push(error.message))
  w.setDefaultTimeout(12000)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const win = await app.browserWindow(w)
  await win.evaluate(b => b.setContentSize(1150, 900))
  await w.waitForFunction(async () => (await window.light.initial()).lines.length >= 5)
  return w
}
const prefs = w => w.evaluate(async () => {
  const state = await window.light.initial()
  const { annualAutoAdvance, movieDefaultCodec, movieDefaultFps, movieDefaultSize,
    movieDefaultPortrait, movieDefaultPlacement } = state.prefs
  return { annualAutoAdvance, movieDefaultCodec, movieDefaultFps, movieDefaultSize,
    movieDefaultPortrait, movieDefaultPlacement, playing: state.playing }
})

async function story(w, reopened) {
  await button(w, '听歌报告').click()
  await w.locator('.annual-begin').click()
  const dialog = w.locator('.year-story[open]')
  const advance = dialog.getByRole('switch', { name: '下次自动翻页' })
  await advance.waitFor()
  assert.equal(await advance.getAttribute('aria-checked'), String(!reopened))
  assert.equal(await dialog.getAttribute('data-paused'), String(reopened))
  if (!reopened) {
    await button(dialog, '暂停回顾').click()
    assert.equal((await prefs(w)).annualAutoAdvance, true)
    await button(dialog, '继续回顾').click()
    await dialog.locator('.story-advance[aria-checked=true]').click()
    await dialog.locator('.story-advance[aria-checked=false]').waitFor()
    assert.equal(await dialog.getAttribute('data-paused'), 'false')
  } else {
    await w.keyboard.press('ArrowRight')
    await w.locator('.year-story[data-page="1"][data-paused="true"]').waitFor()
    await w.keyboard.press('ArrowLeft')
    await w.locator('.year-story[data-page="0"][data-paused="true"]').waitFor()
    await button(dialog, '继续回顾').click()
    await w.locator('.year-story[data-paused="false"]').waitFor()
  }
  assert.equal((await prefs(w)).annualAutoAdvance, false)
  await dialog.locator('.story-close').click()
  await dialog.waitFor({ state: 'detached' })
}

async function movie(w, saved) {
  await button(w, '设置').first().click()
  await w.locator('.pref-grid nav [data-page=lyrics]').click()
  const panel = w.locator('.lyric-movie')
  await panel.locator('canvas').waitFor()
  await panel.locator('canvas').scrollIntoViewIfNeeded()
  const select = label => button(panel, label).click()
  const active = async label => assert.equal(await button(panel, label).getAttribute('aria-pressed'), 'true', label)
  const save = panel.locator('.movie-defaults button')
  await panel.getByText('正在检测透明通道…', { exact: false }).waitFor({ state: 'hidden' })
  await active('无声')
  await active('整首歌曲')
  const codecLabels = { prores: 'ProRes 4444', vp9: 'VP9', qtrle: 'QTRLE' }
  if (saved) {
    assert.deepEqual(await prefs(w), saved)
    await active(codecLabels[saved.movieDefaultCodec])
    for (const label of ['竖屏 9∶16', '1080p', '60 FPS', '居中']) await active(label)
    assert.ok(await save.isDisabled())
    return
  }
  for (const label of ['QTRLE', '横屏 16∶9', '720p', '24 FPS', '下方']) await active(label)
  const codec = await button(panel, 'ProRes 4444').isEnabled() ? 'prores'
    : await button(panel, 'VP9').isEnabled() ? 'vp9' : 'qtrle'
  const before = await prefs(w)
  for (const label of [codecLabels[codec], '自选片段', '选择文件', '竖屏 9∶16', '1080p', '60 FPS', '居中']) {
    await select(label)
    await active(label)
  }
  assert.deepEqual(await prefs(w), before, '编辑草稿不改偏好')
  await save.click()
  await panel.locator('.movie-defaults button:disabled').waitFor()
  const expected = { playing: false, annualAutoAdvance: false, movieDefaultCodec: codec, movieDefaultFps: 60,
    movieDefaultPortrait: true, movieDefaultSize: 1080, movieDefaultPlacement: 'center' }
  assert.deepEqual(await prefs(w), expected)
  await select('30 FPS')
  assert.deepEqual(await prefs(w), expected, '离开未保存的帧率不写入预设')
  return expected
}

let passed = false
try {
  const first = await launch()
  await story(first, false)
  const expected = await movie(first)
  await app.close()
  app = undefined
  const again = await launch()
  await story(again, true)
  await movie(again, expected)
  assert.deepEqual(errors, [])
  passed = true
  console.log('PASS 沉浸回顾翻页、临时暂停和键盘切换，歌词视频预设、选段与音轨隔离，重启回显', expected)
} finally {
  await app?.close()
  if (passed) rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  else console.error('保留本次隔离资料用于排查', dir)
}
