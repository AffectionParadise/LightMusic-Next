import { _electron as electron } from 'playwright'
import { completedDownload } from './completed-download.mjs'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { sample } from '../helpers/hls-sample.mjs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 相关视频 ')) }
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
        if (u.host === 'music.163.com' && u.pathname.endsWith('/playlist/detail'))
          return json({
            playlist: {
              id: 123,
              name: '乐队现场',
              creator: { nickname: '听众' },
              trackCount: 1,
              tracks: [{ id: 77, name: '晚风', ar: [{ id: 5, name: '夜航乐队' }], dt: 180000 }]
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
        if (u.host === 'music.163.com' && u.pathname.endsWith('/mlog/video/convert/id'))
          return json({ data: 'VID42' })
        if (u.host === 'music.163.com' && u.pathname.endsWith('/cloudvideo/v1/allvideo/rcmd'))
          return json({
            data: [
              { vid: 'VID42', title: '重复项' },
              {
                vid: 'VID2',
                title: '城市巡演',
                durationms: 6000,
                creator: [{ userId: 87, userName: '演出团队' }]
              }
            ]
          })
        if (u.host === 'music.163.com' && u.pathname.endsWith('/cloudvideo/playurl'))
          return json({ urls: [{ id: 'VID42', url: 'https://vod.126.net/scene.mp4', needPay: false, canDownload: true }] })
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
  await w.getByLabel('搜索类型', { exact: true }).selectOption('playlistId')
  const q = w.getByLabel('输入歌单 ID', { exact: true })
  await q.fill('https://music.163.com/#/playlist?id=123')
  await q.press('Enter')
  await see('晚风')
  await tab('收藏者')
  await see('收听者小云')
  await w.getByRole('button', { name: '相似歌单', exact: true }).click()
  await see('回声与海')
  await back()
  await see('收听者小云')
  await tab('歌曲')
  await see('晚风')
  const action = async (name) => {
    const row = w.locator('.resource-song').first()
    await row.hover()
    await row.locator('.resource-more').click()
    await w.getByRole('menuitem', { name, exact: true }).click()
  }
  await action('相关视频')
  await see('晚风 · 首演')
  assert.equal(await w.locator('.video-card').count(), 3)
  await w.locator('[data-tip="查看作者 · 夜航现场"]').first().waitFor()
  await action('相关推荐')
  await see('城市巡演')
  assert.equal(await w.locator('.video-card').count(), 1)
  await back()
  await see('晚风 · 首演')
  await action('下载视频')
  const job = await completedDownload(w)
  assert.equal(job.kind, 'video')
  assert.equal(job.title, '晚风 · 首演')
  assert(readFileSync(join(folder, job.fileName)).equals(clip))
  await app.evaluate(() => {
    globalThis.fetch = async () => {
      throw Error('offline')
    }
  })
  await w.evaluate((id) => window.light.send({ type: 'playDownload', id }), job.id)
  await w.waitForFunction(
    () => {
      const v = document.querySelector('video')
      return v?.videoWidth === 320 && v.videoHeight === 192 && v.currentTime > 0.35
    },
    null,
    { timeout: 12000 }
  )
  assert.deepEqual(errors, [])
  console.log(
    'PASS subscribers, similar playlists, song videos, Mlog related clips, exact download and offline decode'
  )
} catch (e) {
  console.error((await app.windows()[0]?.locator('body').innerText())?.slice(-460))
  throw e
} finally {
  await app.close()
}
