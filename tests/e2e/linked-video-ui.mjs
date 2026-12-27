import { watchHover, dismissMenu } from '../helpers/hover-return.mjs'
import { _electron as electron } from 'playwright'
import { completedDownload } from './completed-download.mjs'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { flacFixture } from '../helpers/flac-fixture.mjs'
import { sample } from '../helpers/hls-sample.mjs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 歌曲MV ')) }
delete env.ELECTRON_RUN_AS_NODE
const folder = join(env.LIGHTMUSIC_PROFILE, '测试视频')
mkdirSync(folder)
sample(env.LIGHTMUSIC_PROFILE)
const clip = readFileSync(join(env.LIGHTMUSIC_PROFILE, 'sample.mp4'))
const app = await electron.launch({
  env,
  args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
  executablePath: packaged
    ? resolve(process.env.PACKAGED_EXE || 'dist/win-unpacked/LightMusic.exe')
    : undefined
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await app.evaluate(
    ({ dialog }, [folder, encoded]) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
      globalThis.fetch = async (input) => {
        const u = new URL(input.url || input)
        const json = (data) => Response.json({ code: 200, ...data })
        if (u.pathname.includes('cloudsearch/pc'))
          return json({
            result: {
              songs: [
                { id: 77, name: '晚风', mv: 8765, ar: [{ id: 5, name: '夜航乐队' }], dt: 180000 },
                { id: 78, name: '清晨', mv: 0, ar: [{ id: 5, name: '夜航乐队' }], dt: 120000 }
              ]
            }
          })
        if (u.host === 'music.163.com' && u.pathname === '/api/mv/detail') {
          if (u.searchParams.get('id') !== '8765') return new Response(null, { status: 400 })
          if (globalThis.deferMv) {
            globalThis.deferMv = false
            await new Promise((resolve) => {
              globalThis.releaseMv = resolve
            })
          }
          return json({
            data: {
              id: 8765,
              name: '晚风演唱版',
              artistName: '夜航乐队',
              duration: 6000,
              publishTime: '2024-01-31',
              playCount: 456
            }
          })
        }
        if (u.host === 'music.163.com' && u.pathname.endsWith('/song/enhance/play/mv/url'))
          return json({ data: { id: 8765, canDownload: true, url: 'https://vod.126.net/scene.mp4' } })
        if (u.host === 'music.163.com' && u.pathname.endsWith('/playlist/detail'))
          return json({
            playlist: {
              id: 123,
              name: '乐队现场',
              creator: { nickname: '听众' },
              trackCount: 1,
              tracks: [{ id: 77, mv: 8765, name: '晚风', ar: [{ id: 5, name: '夜航乐队' }], dt: 180000 }]
            }
          })
        if (u.host === 'music.163.com' && u.pathname.endsWith('/playlist/subscribers'))
          return json({ total: 1, more: false, subscribers: [{ userId: 88, nickname: '收听者小云' }] })
        if (u.host === 'music.163.com' && u.pathname === '/playlist')
          return new Response(
            '<ul class="m-rctlist"><li><div class="f-thide"><a href="/playlist?id=800">回声与海</a></div></li></ul>'
          )
        if (u.host === 'interface.music.163.com' && u.pathname.endsWith('/mlog/rcmd/feed/list'))
          return json({
            data: {
              feeds: ['晚风 · 首演', '排练花絮', '音乐节返场'].map((title, n) => ({
                resource: {
                  mlogBaseData: { id: 'MLOG' + n, originalTitle: title, duration: 6000 },
                  userProfile: { nickname: '夜航现场', userId: 78 }
                }
              }))
            }
          })
        if (u.host === 'vod.126.net' && u.pathname === '/scene.mp4') {
          const bytes = Buffer.from(encoded, 'base64')
          return new Response(bytes, {
            headers: { 'content-type': 'video/mp4', 'content-length': String(bytes.length) }
          })
        }
        return new Response(null, { status: 503 })
      }
    },
    [folder, clip.toString('base64')]
  )
  await w.evaluate(() => window.light.send({ type: 'chooseVideoFolder' }))
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { autoSwitch: false, skipFailed: false, javaResolvers: false }
    })
  )
  const see = (name) => w.getByText(name, { exact: true }).first().waitFor()
  const tab = (name) => w.locator('.profile-tabs').getByText(name, { exact: true }).click()
  const back = () => w.getByRole('button', { name: '返回', exact: true }).click()
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索音源', { exact: true }).selectOption('NC')
  const query = w.getByLabel('搜索在线歌曲', { exact: true })
  await query.fill('夜航')
  await query.press('Enter')
  await see('晚风')
  await see('清晨')
  assert.equal(await w.locator('.track.item .bound-mv').count(), 1)
  const row = w.locator('.track.item').filter({ hasText: '晚风' }).first()
  const mv = w.getByRole('button', { name: '播放歌曲 MV · 晚风', exact: true })
  const menu = w.getByRole('menu', { name: 'MV · 晚风', exact: true })
  assert.equal(await row.locator('.track-name .bound-mv').count(), 1)
  await row.locator('.bound-mv [data-icon=mvLink]').waitFor()
  const hit = await mv.boundingBox()
  assert.ok(hit.width >= 40 && hit.height >= 23.9)
  const mvExit = await watchHover(mv, { part: '.mv-badge', properties: ['backgroundColor', 'boxShadow'] })
  await mv.press('Tab')
  await mvExit({ stationary: true })
  await mv.click({ button: 'right' })
  await dismissMenu(w)
  await mvExit()
  const number = row.locator('.number')
  const numberExit = await watchHover(number, { part: '.hoverPlay', properties: ['opacity', 'scale'] })
  await number.click({ button: 'right' })
  await dismissMenu(w)
  await numberExit()
  const tools = row.locator('.track-actions .favorite')
  const toolsExit = await watchHover(tools)
  await tools.click({ button: 'right' })
  await dismissMenu(w)
  await toolsExit()
  for (const key of ['ArrowDown', 'Shift+F10']) {
    await mv.press(key)
    await menu.waitFor()
    assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['播放歌曲 MV', '下载歌曲 MV'])
    await w.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    assert.ok(await mv.evaluate((b) => b === document.activeElement))
  }
  await row.click({ button: 'right' })
  await w.getByRole('menuitem', { name: '播放歌曲 MV', exact: true }).waitFor()
  await w.getByRole('menuitem', { name: '下载歌曲 MV', exact: true }).waitFor()
  await w.getByRole('menuitem', { name: '查找 MV', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await query.fill('')
  await w.getByLabel('搜索类型', { exact: true }).selectOption('playlistId')
  const q = w.getByLabel('输入歌单 ID', { exact: true })
  await q.fill('https://music.163.com/#/playlist?id=123')
  await q.press('Enter')
  await see('晚风')
  await w.locator('.profile-tabs [data-icon=playlistListeners]').first().waitFor()
  const listeners = w.locator('.profile-tabs button').filter({ hasText: '收藏者' }).first()
  const listenersExit = await watchHover(listeners)
  await listeners.press('Tab')
  await listenersExit({ stationary: true })
  await tab('收藏者')
  await see('收听者小云')
  await w.getByRole('button', { name: '相似歌单', exact: true }).click()
  await see('回声与海')
  await back()
  await see('收听者小云')
  await tab('歌曲')
  await see('晚风')
  await listenersExit()
  await w.locator('.resource-song').first().hover()
  const more = w.locator('.resource-song').first().locator('.resource-more')
  const moreExit = await watchHover(more)
  await more.click()
  await dismissMenu(w)
  await moreExit()
  await more.click()
  await w.getByRole('menuitem', { name: '下载歌曲 MV', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  const read = () => w.evaluate(() => window.light.initial())
  const audio = Object.values((await read()).tracks).find((t) => t.resourceId === '77')
  assert.equal(audio.mvId, '8765')
  await mv.click({ button: 'right' })
  await menu.getByRole('menuitem', { name: '下载歌曲 MV', exact: true }).click()
  const job = await completedDownload(w)
  assert.equal(job.kind, 'video')
  assert.equal(job.title, '晚风演唱版')
  assert.notEqual(job.id, audio.id)
  assert(readFileSync(join(folder, job.fileName)).equals(clip))
  const video = (await read()).tracks[job.id]
  assert.equal(video.resourceId, '8765')
  assert.equal(video.duration, 6)
  assert.equal(video.videoPlays, 456)
  assert.equal(video.videoPublished, '2024-01-31')
  assert.equal(video.mvId, undefined)
  await app.evaluate(() => {
    globalThis.deferMv = true
  })
  const late = w.evaluate((id) => window.light.send({ type: 'playMv', id }), audio.id)
  for (let step = 0; step < 80 && !(await app.evaluate(() => !!globalThis.releaseMv)); step++)
    await w.waitForTimeout(30)
  assert(await app.evaluate(() => !!globalThis.releaseMv))
  await mv.click()
  await w.waitForFunction(async (id) => {
    const s = await window.light.initial()
    const v = document.querySelector('video')
    return (
      s.playing &&
      s.queue.find((x) => x.key === s.current)?.id === id &&
      v?.videoWidth === 320 &&
      v.currentTime > 0.35
    )
  }, job.id)
  assert.equal((await read()).tracks[audio.id].duration, 180)
  const session = (await read()).session
  await app.evaluate(() => globalThis.releaseMv())
  assert.equal(await late, '')
  assert.equal((await read()).session, session)
  assert(await w.evaluate(() => window.light.send({ type: 'playMv', id: 'unlisted-video' })))
  assert.equal((await read()).session, session)
  const quality = w.getByRole('group', { name: 'MV 画质' })
  assert.deepEqual(await quality.getByRole('button').allTextContents(),
    ['240p', '360p', '480p', '720p', '1080p', '2K', '4K'])
  assert.equal(await quality.locator('[aria-pressed=true]').count(), 1)
  await w.evaluate(() => {
    window.collapsedVideo = document.querySelector('video')
  })
  await back()
  const play = w.locator('.playback-bar .play')
  const playing = async () => {
    await play.locator('[data-icon=pauseSolid]').waitFor()
    const time = await w.evaluate(() => window.collapsedVideo.currentTime)
    await w.waitForFunction((start) => {
      const v = window.collapsedVideo
      return !v.paused && v.currentTime > start + 0.15
    }, time)
  }
  await playing()
  await play.click()
  await play.locator('[data-icon=playSolid]').waitFor()
  await w.waitForFunction(() => window.collapsedVideo.paused)
  assert.equal((await read()).playing, false)
  await play.click()
  await playing()
  assert.equal((await read()).session, session)
  console.log('PASS collapsed MV retains playback and the transport shows the actual play state')
  await w.evaluate(() => window.light.send({ type: 'closeVideo' }))
  await app.evaluate(() => {
    globalThis.fetch = async () => {
      throw Error('offline')
    }
  })
  await w.evaluate((id) => window.light.send({ type: 'playDownload', id }), job.id)
  await w.waitForFunction(async (session) => {
    const s = await window.light.initial(),
      v = document.querySelector('video')
    const t = s.tracks[s.queue.find((x) => x.key === s.current)?.id]
    return s.session !== session && t?.video && !t.source && v?.videoWidth === 320 && v.currentTime > 0.35
  }, session)
  const before = await read()
  assert(await w.evaluate((id) => window.light.send({ type: 'playMv', id }), audio.id))
  assert.equal((await read()).session, before.session)
  // Switching while the previous video is being unmounted can silently
  // pause the shared element after play() but before the new file is ready.
  await w.evaluate(() => window.light.send({ type: 'toggle' }))
  await app.evaluate((_, encoded) => {
    globalThis.fetch = async (input) => {
      const url = new URL(input.url || input)
      if (url.pathname.endsWith('/song/enhance/player/url/v1'))
        return Response.json({
          code: 200,
          data: { id: 77, code: '200', url: 'https://demo.music.126.net/next.flac', type: 'FLAC' }
        })
      if (url.hostname === 'demo.music.126.net') {
        const bytes = Buffer.from(encoded, 'base64')
        return new Response(bytes, {
          headers: { 'content-type': 'audio/flac', 'content-length': String(bytes.length) }
        })
      }
      throw Error('offline')
    }
  }, flacFixture(env.LIGHTMUSIC_PROFILE).toString('base64'))
  await w.evaluate((id) => window.light.send({ type: 'play', ids: [id] }), audio.id)
  await w.waitForFunction(async (id) => {
    const s = await window.light.initial(),
      meter = document.querySelector('#audio-system')?.dataset
    return (
      s.playing &&
      s.queue.find((x) => x.key === s.current)?.id === id &&
      Number(meter?.session) === s.session &&
      Number(meter?.clock) > 0.4 &&
      Math.abs(Number(meter?.peak) - 440) < 40
    )
  }, audio.id)
  assert.deepEqual(errors, [])
  console.log(
    'PASS bound MV details, menu download, exact MP4, online and offline decode, failed launch preserves session and MV to audio resumes'
  )
} finally {
  await app.close()
}
