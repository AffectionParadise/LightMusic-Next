import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { regularDefaults, spaciousDefaults } from '../../src/shared/regularAppearance.ts'

// 仅用本地测试信号、内置主题图和自拟排版样本。切歌时每个封面走实际的缓存读取和绘制路径。
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-lyric-flow-'))
const cache = join(profile.path, 'media-cache')
mkdirSync(cache)
const tracks = ['autumn', 'deepSea', 'luming', 'abstractLandscape'].map((name, index) => {
  const id = createHash('sha256').update(name).digest('hex')
  const path = join(profile.path, id + '.wav')
  writeFileSync(path, guideWave(36 + index))
  const image = readFileSync('resources/theme/images/' + name + '.jpg')
  const file = createHash('sha256').update(image).digest('hex') + '.jpeg'
  writeFileSync(join(cache, file), image)
  return { id, path, title: name, artist: '排版样本', format: 'WAV', duration: 36 + index,
    cover: 'light://cover/' + file, coverChecked: true, qualityChecked: true }
})
const ids = tracks.map(track => track.id)
const fixture = join(profile.path, 'reading.lrc')
const lyrics = ['远处的灯光', '台阶上的脚印', '路边的长椅', '海面折出一线光', '窗外的风慢了',
  '穿过安静的街区', '沿着小路走过最后一个街角看见熟悉的灯塔', '下个路口见']
writeFileSync(fixture, lyrics.flatMap((line, i) => {
  const time = '[00:' + String(i * 4).padStart(2, '0') + '.000]'
  return [time + Array.from(line, (word, j) => '<' + (j * 210) + ',210>' + word).join(''),
    time + '[tr:zh]' + (i === 6 ? 'Past the last corner, the familiar lighthouse comes into view' : 'The wind settles')]
}).join('\n'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
  data: Object.fromEntries(tracks.map(track => [track.id, track])), current: ids[0],
  queue: ids.map(id => ({ id, key: id })),
  prefs: { autoCheckUpdates: false, autoResume: false, onlineLyrics: false, hotSearch: false,
    style: 'normal', translation: true, romaji: false, output: 'browser', followOS: false,
    followSystemMotion: false, theme: 'default', appearanceMode: 'dark', readable: true }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', error => errors.push(error.message))
  const send = c => w.evaluate(c => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  const settings = patch => send({ type: 'settings', patch })
  const background = 'canvas.ambient[data-scene=player]'
  const list = w.locator('.playpage .lyric-scroll')
  await w.locator('main > header').waitFor()
  await send({ type: 'play', ids: [ids[0]] })
  await w.getByRole('button', { name: '打开播放页' }).click()
  await w.locator(background).waitFor()
  for (const index of [1, 2, 0, 3, 1, 3, 0]) {
    await send({ type: 'play', ids: [ids[index]] })
    await w.waitForTimeout(105)
  }
  await w.waitForFunction(cover => document.querySelector('canvas.ambient[data-scene=player]')?.dataset.art?.includes(cover), tracks[0].cover)
  await w.waitForTimeout(1100)
  assert.ok((await w.locator(background).getAttribute('data-art')).includes(tracks[0].cover))
  const selected = await read()
  assert.equal(selected.queue.find(item => item.key === selected.current)?.id, ids[0])
  if ((await read()).playing) await send({ type: 'toggle' })
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ filePaths: [path], canceled: false })
  }, fixture)
  await send({ type: 'openLyrics' })
  await list.getByText('窗外的风慢了').first().waitFor()
  const session = (await read()).session
  async function seek(time) {
    await send({ type: 'seek', time, session })
    await w.waitForFunction(t => Math.abs(Number(document.querySelector('#audio-system').dataset.clock) - t) < 0.18, time)
  }
  for (const [width, height, zoom, light, reduce, wide] of [
    [1366, 768, 1, false, false, false], [1366, 768, 1, true, false, false],
    [1920, 1080, 1.5, false, false, true], [900, 640, 1.25, true, false, false],
    [760, 560, 2, false, true, false], [820, 640, 1, true, true, true]
  ]) {
    await app.evaluate(({ BrowserWindow }, { width, height, zoom }) => {
      const win = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main'))
      win.setContentSize(width, height)
      win.webContents.setZoomFactor(zoom)
    }, { width, height, zoom })
    await settings({ theme: light ? 'day' : 'default', appearanceMode: light ? 'light' : 'dark',
      fontSize: width === 900 ? 40 : 28, regularLook: wide ? spaciousDefaults : regularDefaults, reduce })
    await seek(12.95)
    const expected = light ? 0.68 : wide ? 0.6 : 0.56
    await w.waitForFunction(alpha => {
      const next = document.querySelector('.playpage .line[data-index="4"][data-ahead] [data-voice=lead]')
      return next && getComputedStyle(next).filter === 'none' && Number(getComputedStyle(next).opacity) === alpha
    }, expected)
    assert.equal(await list.locator('[data-ahead] .word').count(), 0)
    assert.equal(await list.locator('.line.now').getAttribute('data-index'), '3')
    await seek(24.95)
    await list.locator('.line[data-index="6"].now p').waitFor()
    await w.waitForTimeout(480)
    const bounds = await list.evaluate(el => {
      const view = el.getBoundingClientRect()
      const body = el.querySelector('.now [data-voice=lead]').getBoundingClientRect()
      const css = getComputedStyle(el)
      const top = parseFloat(css.getPropertyValue('--safe-top')) || 0
      const bottom = parseFloat(css.getPropertyValue('--safe-bottom')) || 0
      return { fits: body.height <= view.height - 16, top: body.top - view.top - top,
        bottom: view.bottom - body.bottom - bottom, overflow: el.scrollWidth - el.clientWidth }
    })
    if (bounds.fits) assert.ok(bounds.top >= -1 && bounds.bottom >= -1, JSON.stringify(bounds))
    else {
      const positions = []
      for (const time of [24.15, 25.95, 27.7, 24.15]) {
        await seek(time)
        const point = await list.evaluate(async el => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          const clip = el.getBoundingClientRect()
          const word = el.querySelector('.now [data-voice=lead] .word[data-front]').getBoundingClientRect()
          return { top: word.top - clip.top, bottom: clip.bottom - word.bottom, scroll: el.scrollTop }
        })
        assert.ok(point.top >= -1 && point.bottom >= -1, JSON.stringify(point))
        positions.push(point.scroll)
      }
      assert.ok(positions[0] < positions[2] && positions[0] === positions[3], JSON.stringify(positions))
    }
    assert.ok(bounds.overflow <= 1)
    await seek(11.2)
    await send({ type: 'toggle' })
    await list.locator('.line[data-index="3"].now .word').first().waitFor()
    await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) >= 12.65)
    await send({ type: 'toggle' })
    if (reduce) assert.equal(await list.evaluate(el => el.getAnimations({ subtree: true }).length), 0)
    console.log('PASS', width, height, zoom, light, reduce, wide, bounds)
  }
  for (const time of [13, 4, 18, 12.95]) await seek(time)
  await list.locator('.line[data-index="3"].now').waitFor()
  assert.equal(await list.evaluate(el => el.getAnimations({ subtree: true }).filter(a =>
    a.effect.getKeyframes().some(f => f.translate)).length), 0)
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
