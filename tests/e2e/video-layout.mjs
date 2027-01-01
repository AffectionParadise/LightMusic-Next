import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { sample } from '../helpers/hls-sample.mjs'
import { mediaTracks } from './settings-effects.mjs'

const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1.25)
const folder = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/video-layout-' + scale)
mkdirSync(folder, { recursive: true })
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-mv-ui-'))
sample(profile.path)
const local = 'c'.repeat(64)
const id = 'NC-film'
const film = join(profile.path, 'sample.mp4')
const title = '测试长标题 · LightMusic compact fullscreen playback '.repeat(5)
const artist = '演出者与制作团队 · Guest performer and conductor '.repeat(4)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  data: {
    [id]: { ...mediaTracks[id], title, artist },
    [local]: { id: local, path: film, filename: 'sample.mp4', format: 'MP4', title, artist, duration: 6, video: true, qualityChecked: true }
  },
  lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [local] }],
  queue: [{ id: local, key: 'test' }], current: 'test',
  prefs: {
    language: 'zh', autoSwitch: false, skipFailed: false, autoUpgrade: false, javaResolvers: false,
    onlineLyrics: false, crossLyrics: 'off', lyricMemory: true, diskCache: false, memoryReplay: false,
    autoDetectChorus: false, mode: 103, autoCheckUpdates: false, hotSearch: false, suggest: false,
    autoResume: false, reduce: true, showSeekButtons: true, mvQuality: 480, uiZoomEnabled: false,
    coverAccent: false, blendCover: false, videoFocus: false, videoOnly: false, videoHideMs: 0
  }
}))
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale], env })
const errors = []
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  w.on('pageerror', e => errors.push(e.message))
  await w.locator('main').waitFor()
  const win = await app.browserWindow(w)
  const send = command => w.evaluate(c => window.light.send(c), command)
  const read = () => w.evaluate(() => window.light.initial())
  const calls = () => app.evaluate(() => globalThis.mvCalls)
  // 七个档位只改变请求路径。每个可用档位都返回同一份 320 × 192 无声测试片，不能据此判断真实画质。
  await app.evaluate((_, encoded) => {
    const calls = globalThis.mvCalls = []
    globalThis.fetch = async input => {
      const path = new URL(input.url || input).pathname
      calls.push(path)
      if (path.includes('play/mv/url')) return Response.json({ code: 200, data: null })
      if (path.includes('mv/detail')) return Response.json({ code: 200, data: {
        id: 15,
        brs: Object.fromEntries([240, 480, 720].map(n => [n, 'https://a.vod.126.net/' + n + '.mp4']))
      } })
      if (path.endsWith('.mp4')) {
        const buf = Buffer.from(encoded, 'base64')
        return new Response(buf, { headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(buf.length) } })
      }
      return new Response(null, { status: 404 })
    }
  }, readFileSync(film, 'base64'))
  async function playAndPause(track) {
    await send({ type: 'play', ids: [track] })
    await w.waitForFunction(async id => {
      const v = document.querySelector('.video video')
      const s = await window.light.initial()
      return s.playing && s.queue.find(x => x.key === s.current)?.id === id &&
        v?.videoWidth === 320 && !v.paused && v.currentTime > 0.16
    }, track)
    await send({ type: 'toggle' })
    await w.waitForFunction(() => document.querySelector('.video video')?.paused)
  }
  // 应用对最小窗口的缩放有保护。只在隔离窗口里附加页面缩放，模拟更小的工作区。
  async function resize(size, zoom) {
    await win.evaluate((b, { size, zoom }) => {
      b.setContentSize(...size)
      b.webContents.setZoomFactor(zoom)
    }, { size, zoom })
    await w.waitForFunction(d => Math.abs(devicePixelRatio - d) < 0.03, scale * zoom)
  }
  const video = w.locator('.cinema .video')
  const button = name => video.getByRole('button', { name, exact: true })
  const options = video.locator('.video-track-options > button')
  const panel = video.locator('.video-fields')
  const quality = video.locator('.movie-quality')
  const shot = async name => {
    const png = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(join(folder, name + '.png'), Buffer.from(png, 'base64'))
  }
  const settle = async () => {
    await w.evaluate(async () => {
      await document.fonts.ready
      for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
    })
  }
  async function checkFrame() {
    await settle()
    const failures = await video.evaluate(el => {
      const box = node => node.getBoundingClientRect()
      const frame = box(el)
      const errors = []
      const top = box(el.querySelector('.video-top'))
      const rail = box(el.querySelector('.progress'))
      if (top.bottom > rail.top || box(el.querySelector('.seek-rail')).width < frame.width * 0.45)
        errors.push('timeline')
      const interactive = '.video-chrome :is(button, input, select, [role=slider])'
      for (const item of el.querySelectorAll(interactive)) {
        if (!item.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
            item.closest('[inert]') || getComputedStyle(item).pointerEvents === 'none') continue
        const r = box(item)
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        if (r.left < frame.left - 1 || r.right > frame.right + 1 ||
            r.top < frame.top - 1 || r.bottom > frame.bottom + 1 || !item.contains(hit))
          errors.push(item.getAttribute('aria-label') || item.className)
      }
      return errors
    })
    assert.deepEqual(failures, [])
  }

  const smallest = [690, 490]
  await playAndPause(id)
  assert((await calls()).includes('/480.mp4'))
  const levels = ['240p', '360p', '480p', '720p', '1080p', '2K', '4K']
  await resize(smallest, 1)
  await checkFrame()
  assert.deepEqual(await quality.getByRole('button').allTextContents(), levels)
  await send({ type: 'settings', patch: {
    language: 'en', theme: 'day', followOS: false, appearanceMode: 'light', cardMaterial: 'liquid'
  } })
  await w.locator('main.light[data-card-material="liquid"]').waitFor()
  await w.mouse.move(2, 2)
  for (const zoom of [1.25, 1.5, 1.75, 2]) {
    await resize(smallest, zoom)
    await checkFrame()
  }
  await shot('compact')
  const heading = video.locator('.video-title strong')
  await heading.hover()
  await w.getByRole('tooltip').filter({ hasText: 'LightMusic compact' }).waitFor()
  assert.equal(await heading.evaluate(el => el.tabIndex), 0)
  await options.press('Enter')
  await panel.waitFor()
  await checkFrame()
  assert.deepEqual(await quality.getByRole('button').allTextContents(), levels)
  assert(await quality.getByRole('button').evaluateAll(items => items.every(el => {
    const r = el.getBoundingClientRect()
    return el.scrollWidth <= el.clientWidth + 1 &&
      el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })))
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  assert(await options.evaluate(el => el === document.activeElement))
  // 播放中真实点击上限 1080p，验证请求回落到可用的最高档 720p，用户选择仍然保留。
  const previous = (await read()).session
  await send({ type: 'toggle' })
  await w.waitForFunction(() => !document.querySelector('.video video')?.paused)
  await options.click()
  const limit = quality.getByRole('button', { name: '1080p', exact: true })
  await limit.click()
  await w.waitForFunction(async prev => {
    const s = await window.light.initial()
    const v = document.querySelector('.video video')
    return s.session !== prev && s.prefs.mvQuality === 1080 && s.playing && v?.videoWidth === 320 && v.currentTime > 0.2
  }, previous)
  assert((await calls()).includes('/720.mp4'))
  assert.equal(await limit.getAttribute('aria-pressed'), 'true')
  await send({ type: 'toggle' })
  await w.waitForFunction(() => document.querySelector('.video video')?.paused)
  if (await options.getAttribute('aria-expanded') === 'true') await w.keyboard.press('Escape')
  await w.locator('.video-fields').waitFor({state:'detached'})
  assert.equal(await options.innerText(), '1080p')
  await playAndPause(local)
  assert.equal(await quality.count(), 0)

  const captions = join(profile.path, 'multiline.srt')
  const copy = '光在移动，帆船越过河流，灯光照进夜晚。\nThe boat glides across the river as lights come on along the shore.\n'
  writeFileSync(captions, '1\n00:00:00,000 --> 00:00:06,000\n' + copy.repeat(3))
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, captions)
  await button('Load subtitles').click()
  const cue = video.locator('.subtitle[tabindex="0"]')
  await cue.waitFor()
  await settle()
  await checkFrame()
  assert(await cue.evaluate(el => {
    const r = el.getBoundingClientRect()
    const line = parseFloat(getComputedStyle(el).lineHeight)
    return r.height >= line - 1 && Math.abs(r.height - Math.round(r.height / line) * line) <= 1 &&
      r.top >= document.querySelector('.video-top').getBoundingClientRect().bottom - 1 &&
      r.bottom <= document.querySelector('.videoActions').getBoundingClientRect().top + 1
  }))
  const volume = (await read()).prefs.videoVolume
  await cue.press('End')
  await w.waitForFunction(() => {
    const el = document.querySelector('.subtitle')
    return el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1
  })
  await cue.press('ArrowUp')
  assert.equal((await read()).prefs.videoVolume, volume)
  await shot('subtitles')
  const stats = video.locator('.video-stats')
  const trigger = video.locator('.video-stats-trigger')
  await trigger.click()
  const details = stats.locator('dl')
  await details.waitFor()
  await w.keyboard.press('Tab')
  assert(await details.evaluate(el => document.activeElement === el))
  await details.press('End')
  await w.waitForFunction(() => {
    const el = document.querySelector('.video-stats dl')
    return el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1
  })
  await button('Stop').click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.videoMode === 'stop')
  await w.keyboard.press('Escape')
  await stats.waitFor({ state: 'hidden' })
  assert(await trigger.evaluate(el => document.activeElement === el))

  const windowSurfaces = new Map()
  async function checkTools(fullscreen) {
    await button('Playback tools').click()
    const tools = w.getByRole('dialog', { name: 'Playback tools' })
    await tools.waitFor()
    assert.equal(await tools.evaluate(el => !!el.closest(':fullscreen')), fullscreen)
    const tabs = tools.locator('nav')
    await tabs.getByRole('button', { name: 'Subtitles' }).focus()
    for (const name of ['Subtitles', 'Edit', 'Practice', 'Chapters', 'Playback']) {
      const tab = tabs.getByRole('button', { name, exact: true })
      if (name !== 'Subtitles') await w.keyboard.press('ArrowRight')
      if (name === 'Edit') await tools.locator('.caption-edit textarea').first().waitFor()
      if (name === 'Playback') await tools.locator('.sleep-preview').waitFor()
      await settle()
      assert.equal(await tab.getAttribute('aria-pressed'), 'true')
      assert(await tab.evaluate(el => {
        const r = el.getBoundingClientRect(), view = el.closest('nav').getBoundingClientRect()
        return r.left >= view.left - 1 && r.right <= view.right + 1
      }), name)
      assert(await tools.locator('.tool-body').evaluate(el =>
        el.clientHeight > 40 && el.scrollWidth <= el.clientWidth + 1), name)
      // 全屏弹窗挂在深色视频容器内，文字、分组和预览仍须沿用窗口模式下的应用主题。
      const surfaces = await tools.evaluate(el => {
        const surface = node => {
          const s = getComputedStyle(node)
          return [s.color, s.backgroundColor, s.borderTopColor, s.backdropFilter, s.boxShadow]
        }
        return [el, ...el.querySelectorAll('.tool-section, .caption-edit, .sleep-card, .sleep-preview')].map(surface)
      })
      assert.ok(surfaces.length > 1, name + ' cards')
      if (fullscreen) assert.deepEqual(surfaces, windowSurfaces.get(name), name + ' fullscreen palette')
      else windowSurfaces.set(name, surfaces)
      if (name === 'Subtitles') await shot(fullscreen ? 'tools-fullscreen' : 'tools-window')
    }
    await tools.getByRole('button', { name: 'Close', exact: true }).click()
    await tools.waitFor({ state: 'detached' })
  }
  await checkTools(false)
  await button('Focus on video').click()
  await w.locator('.video-focus').waitFor()
  await checkFrame()
  await button('Focus on video').click()
  await button('Fullscreen').click()
  await w.waitForFunction(() => document.fullscreenElement?.matches('.video'))
  await checkFrame()
  await checkTools(true)
  await button('Exit fullscreen').click()
  await w.waitForFunction(() => !document.fullscreenElement)
  await checkFrame()

  // 轨道可能在首帧后出现，切换紧凑布局时应保留选择和全文提示。
  await resize(smallest, 2)
  const name = 'Extended subtitle translation · English'
  await video.locator('video').evaluate((el, label) => {
    el.addTextTrack('subtitles', label, 'en')
  }, name)
  await options.click()
  const embedded = video.getByRole('combobox', { name: 'Embedded subtitles' })
  await embedded.selectOption({ label: name })
  await checkFrame()
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  assert(await options.evaluate(el => el === document.activeElement))
  await resize(smallest, 1)
  await embedded.waitFor()
  assert.equal(await embedded.evaluate(el => el.selectedOptions[0].textContent), name)
  assert((await embedded.getAttribute('data-tip')).includes(name))
  await checkFrame()
  assert.deepEqual(errors, [])
  console.log('PASS video and MV layout, quality fallback, captions, statistics, tools and fullscreen')
} finally {
  await app.close()
}
