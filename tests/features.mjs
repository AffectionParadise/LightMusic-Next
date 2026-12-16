import { sample } from './hls-sample.mjs'
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { deflateSync } from 'node:zlib'
import assert from 'node:assert/strict'
const temp = mkdtempSync(join(tmpdir(), '轻音 数据 '))
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: temp }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  const choose = (path) =>
    app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
      dialog.showMessageBox = async () => ({ response: 1 })
    }, path)
  assert.match(await send({ type: 'restore' }), /尚无导入前备份/)
  const file = join(temp, '主题.lmt')
  await choose(file)
  assert.equal(await send({ type: 'exportTheme' }), '')
  assert.equal(await send({ type: 'importTheme' }), '')
  assert.equal((await read()).themes.length, 1)
  await choose(temp)
  await send({ type: 'exportFolder' })
  assert.match(await send({ type: 'themeFolder' }), /导入 1 个主题/)
  assert.equal((await read()).themes.length, 2)
  console.log('LMT + custom folder roundtrip OK')
  const button = (name) => w.getByRole('button', { name, exact: true }).first().click()
  await button('主题与配色')
  await button('复制并编辑')
  await w.getByLabel('主题名称').fill('沿岸测试')
  await w.locator('[data-color="accent"]').fill('#c8b9f8')
  await w.waitForFunction(
    () => document.querySelector('main').style.getPropertyValue('--accent') === '#c8b9f8'
  )
  await button('保存并应用')
  await w.waitForFunction(async () => (await window.light.initial()).themes.length === 3)
  const copied = (await read()).prefs.theme
  assert.equal((await read()).themes.find((t) => t.id === copied).zh, '沿岸测试')
  await send({ type: 'starTheme', id: copied })
  await send({ type: 'archiveTheme', id: copied })
  assert.equal((await read()).prefs.theme, 'default')
  await send({ type: 'archiveTheme', id: copied })
  assert.deepEqual((await read()).themeArchive, [])
  assert.ok((await read()).themeStars.includes(copied))
  console.log('Theme preview, editing, favorites and restore OK')
  const config = join(temp, 'config.lmd')
  const fixture = {
    playMode: 104,
    volume: 34,
    localPlaylists: [
      {
        localPlaylistIsDefault: true,
        localPlaylistName: '本地',
        localPlaylistMusicList: [
          join(temp, 'missing.flac'),
          { source: 0, id: '10000000000000000', name: '示例' }
        ]
      }
    ]
  }
  writeFileSync(config, Buffer.from('damaged'))
  writeFileSync(config + '.bak', deflateSync(JSON.stringify(fixture)))
  await choose(config)
  for (let i = 0; i < 2; i++) assert.match(await send({ type: 'legacy' }), /已导入/)
  assert.equal((await read()).lists[0].ids.length, 2)
  assert.equal((await read()).prefs.mode, 104)
  assert.equal(await send({ type: 'checkFiles' }), '')
  const audited = await read()
  assert.equal(audited.lists[0].ids.length, 2)
  const missing = audited.lists[0].ids[0]
  assert.ok(audited.tracks[missing].missing)
  const shots = resolve(process.env.LIGHTMUSIC_SHOTS || 'docs/screenshots')
  mkdirSync(shots, { recursive: true })
  await send({ type: 'play', ids: [missing, missing] })
  await w.waitForFunction(
    (session) =>
      Number(document.querySelector('#audio-system').dataset.session) >= session + 2 &&
      document.querySelector('.popup-layer:not([inert]) .toast[data-kind="playback"]'),
    audited.session
  )
  const toast = w.locator('.toast[data-kind="playback"]')
  await toast.locator('.toast-icon svg').waitFor()
  // The first timer would have elapsed by now. The second identical error gets its own timer.
  await w.waitForTimeout(2100)
  const stopped = await read()
  assert.equal(stopped.playing, false)
  assert.equal(stopped.current, stopped.queue[1].key)
  assert.ok(stopped.error)
  assert.ok(await toast.isVisible())
  assert.equal(await toast.textContent(), stopped.error)
  assert.ok(
    await toast.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <
        document.querySelector('.playback-bar').getBoundingClientRect().top
    )
  )
  await w.screenshot({ path: join(shots, 'playback-error.png') })
  await toast.waitFor({ state: 'detached', timeout: 3000 })
  assert.equal((await read()).session, stopped.session)
  assert.equal((await read()).error, stopped.error)
  await send({ type: 'settings', patch: { skipFailed: false } })
  await w.waitForTimeout(300)
  assert.equal(await w.locator('.toast').count(), 0)
  await send({ type: 'toggle' })
  await toast.waitFor()
  assert.ok((await read()).session > stopped.session)
  await send({ type: 'clear' })
  await send({ type: 'undo' })
  await send({ type: 'settings', patch: { skipFailed: stopped.prefs.skipFailed } })
  await toast.waitFor({ state: 'detached', timeout: 1500 })
  assert.equal((await read()).playing, false)
  console.log('Missing backup, file audit, bounded failure, toast expiry, retry and undo OK')
  const lists = join(temp, 'lists.json')
  await choose(lists)
  await send({ type: 'backup' })
  assert.equal(
    JSON.parse(readFileSync(lists, 'utf8')).localPlaylists[0].localPlaylistMusicList[1].id,
    '10000000000000000'
  )
  assert.equal(readFileSync(config, 'utf8'), 'damaged')
  console.log('Damaged config backup, repeat import and export OK')
  const video = await w.evaluate(async (src) => {
    const cover = new Image()
    cover.src = 'data:image/jpeg;base64,' + src
    await cover.decode()
    const c = document.createElement('canvas')
    c.width = 960
    c.height = 540
    const g = c.getContext('2d')
    const stream = c.captureStream(20)
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const pieces = []
    rec.ondataavailable = (e) => pieces.push(e.data)
    const end = new Promise((resolve) => (rec.onstop = resolve))
    rec.start()
    for (let i = 0; i < 42; i++) {
      g.drawImage(cover, 0, 0, c.width, c.height)
      for (let point = 0; point < 35; point++) {
        g.fillStyle = 'rgba(255,255,255,' + (0.45 + 0.4 * Math.sin(i / 6 + point)) + ')'
        g.beginPath()
        g.arc((point * 251) % 960, (point * 41) % 175, 1.5, 0, Math.PI * 2)
        g.fill()
      }
      await new Promise((r) => setTimeout(r, 60))
    }
    rec.stop()
    await end
    stream.getTracks().forEach((x) => x.stop())
    return Array.from(new Uint8Array(await new Blob(pieces).arrayBuffer()))
  }, readFileSync('resources/theme/images/night.jpg').toString('base64'))
  const film = join(temp, '星河入梦.webm')
  writeFileSync(film, Buffer.from(video))
  await choose(film)
  assert.match(await send({ type: 'files' }), /已添加/)
  const captions = join(temp, 'captions.srt')
  writeFileSync(captions, '1\n00:00:00,000 --> 00:00:08,000\n我们在同一片星空下\n')
  await choose(captions)
  await w.locator('[data-track="星河入梦"]').dblclick()
  await w.waitForFunction(() => document.querySelector('video')?.currentTime > 0.12)
  await w.getByTitle('加载字幕').click()
  await w.waitForSelector('.subtitle')
  await w.getByTitle('暂停', { exact: true }).click()
  await w.waitForFunction(() => document.querySelector('video').paused)
  await w.mouse.move(20, 20)
  await w.waitForTimeout(320)
  await w.screenshot({ path: join(shots, 'video.png') })
  assert.equal(await w.locator('footer.playback-bar').count(), 0)
  await button('裁剪填满')
  assert.equal(await w.locator('video').evaluate((el) => getComputedStyle(el).objectFit), 'cover')
  await button('完整显示')
  await button('全屏')
  await w.waitForFunction(() => document.fullscreenElement?.matches('.video'))
  await button('播放速度')
  await w.locator('.video .popup-menu').getByText('1.25×').click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.videoSpeed === 1.25)
  await button('退出全屏')
  await w.waitForFunction(() => !document.fullscreenElement)
  await send({ type: 'settings', patch: { videoSpeed: 1 } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await w.waitForTimeout(360)
  await w.screenshot({ path: join(shots, 'video-small.png') })
  assert.ok(
    await w
      .locator('.video')
      .evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.querySelector('.subtitle').getBoundingClientRect().bottom <
            el.querySelector('.progress').getBoundingClientRect().top
      )
  )
  console.log('WebM playback & subtitles OK')
  await w.getByTitle('关闭视频').click()
  const bad = join(temp, 'invalid.webm')
  writeFileSync(bad, 'invalid')
  await choose(bad)
  await send({ type: 'files' })
  const former = await read()
  await w.locator('[data-track="invalid"]').dblclick()
  await w.getByText('视频不可用，原播放状态已保留').waitFor()
  assert.equal((await read()).session, former.session)
  console.log('Invalid video kept prior session')
  await choose(sample(temp))
  await send({ type: 'files' })
  w.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 160))
  })
  await send({ type: 'settings', patch: { videoHideMs: 350 } })
  await w.locator('[data-track="stream"]').dblclick()
  await w.waitForFunction(
    () =>
      document.querySelector('video')?.videoWidth === 320 &&
      document.querySelector('video')?.currentTime > 0.12
  )
  await w.locator('video').hover()
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.videoActions')).opacity === '0')
  await w.mouse.move(200, 150)
  await w.getByTitle('暂停', { exact: true }).click()
  await w.waitForFunction(() => document.querySelector('video').paused)
  await w.waitForTimeout(520)
  assert.equal(await w.locator('.videoActions').evaluate((el) => getComputedStyle(el).opacity), '1')
  await w.screenshot({ path: join(shots, 'hls.png') })
  await send({ type: 'settings', patch: { videoOnly: true } })
  await w.locator('.video-title').waitFor({ state: 'hidden' })
  await w.locator('.movie-transport').waitFor()
  console.log('Local HLS fMP4 video played')
  await send({ type: 'closeVideo' })
  await send({ type: 'settings', patch: { language: 'en' } })
  await w.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await w.locator('.pref-grid nav button').last().click()
  await w.getByText('Reset shortcuts', { exact: true }).waitFor()
  await send({ type: 'settings', patch: { language: 'zh' } })
  await w.getByText('恢复默认快捷键', { exact: true }).waitFor()
  console.log('Chinese and English switch without restart')
} finally {
  await app.close()
}
