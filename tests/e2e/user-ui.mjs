import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 用户资料 ')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
  executablePath: packaged
    ? resolve(process.env.PACKAGED_EXE || 'dist/win-unpacked/LightMusic.exe')
    : undefined
})
const w = await app.firstWindow()
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
w.setDefaultTimeout(10000)
try {
  await w.waitForSelector('main')
  await app.evaluate(() => {
    const hits = (globalThis.profileCounters = { user: 0, lists: 0, chart: 0 })
    globalThis.fetch = async (input) => {
      const url = new URL(input.url || input)
      if (url.hostname !== 'music.163.com') return new Response(null, { status: 503 })
      if (url.pathname.endsWith('/detail/123')) {
        if (++hits.user === 1) return new Response(null, { status: 503 })
        return Response.json({
          code: 200,
          level: 7,
          profile: {
            userId: 123,
            nickname: '晚风与唱片',
            signature: '收集爵士与独立音乐。每周末更新一份歌单。',
            follows: 16,
            followeds: 372,
            playlistCount: 2
          }
        })
      }
      if (url.pathname.endsWith('/user/playlist')) {
        hits.lists++
        return Response.json({
          code: 200,
          more: false,
          playlist: [
            { id: 21, name: '海边独奏', creator: { nickname: '晚风与唱片', userId: 123 }, trackCount: 34 },
            { id: 22, name: '周末放映室', trackCount: 18 }
          ]
        })
      }
      if (url.pathname.endsWith('/play/record')) {
        hits.chart++
        if (hits.chart === 4) return Response.json({ code: -2, message: '无权限访问' })
        const allData = Array.from({ length: 32 }, (_, i) => ({
          song: {
            id: i + 1,
            name:
              [
                '黎明的海岸',
                '低空飞行',
                '午夜放映',
                '橘子汽水',
                '小城故事',
                '云上散步',
                '蓝色车站',
                '风经过的地方'
              ][i] || '第 ' + (i + 1) + ' 首',
            ar: [{ id: 99, name: '城市乐团' }],
            al: { id: 20, name: '慢速旅行' },
            dt: 185000
          }
        }))
        return Response.json({
          code: 200,
          allData,
          weekData: [{ song: { ...allData[2].song, name: '本周精选曲目' } }]
        })
      }
      if (url.pathname.endsWith('/get/byuser'))
        return Response.json({ code: 200, djRadios: [{ id: 7, name: '夜航电台' }] })
      return new Response(null, { status: 503 })
    }
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('userId')
  const picker = w.getByLabel('搜索音源', { exact: true })
  await picker.selectOption('QQ')
  const q = w.getByLabel('输入用户 ID', { exact: true })
  const search = async (value) => {
    await q.fill(value)
    await q.press('Enter')
  }
  const btn = (name) => w.getByRole('button', { name, exact: true })
  const see = (t) => w.getByText(t, { exact: true }).first().waitFor()

  const info = w.getByRole('region', { name: '用户资料' })
  await search('https://music.163.com.evil.test/user/home?id=123')
  assert(await q.evaluate((input) => input.validity.customError))
  await search('https://music.163.com/#/user/home?id=123&share=private')
  await see('海边独奏')
  await info.locator('.playlist-retry').click()
  await info.getByText('372 粉丝').waitFor()
  assert.equal(await picker.inputValue(), 'NC')
  assert.equal(await q.inputValue(), '123')
  await btn('收藏用户').click()
  await info.locator('.playlist-save[aria-pressed=true]').waitFor()
  const state = await w.evaluate(() => window.light.initial())
  assert(state.favorites.some((x) => x.id === '123' && x.kind === 'user' && x.name === '晚风与唱片'))
  assert(!JSON.stringify(state.catalogSearches).includes('private'))
  await btn('最近一周').click()
  await see('本周精选曲目')
  await btn('所有时间').click()
  await see('黎明的海岸')
  assert.equal(await w.locator('.profile-tabs .selected').innerText(), '所有时间')
  if (process.argv.includes('--screenshot'))
    await w.screenshot({ path: resolve('.scratch/runs/screenshots/user-info.png'), animations: 'disabled' })
  const scroll = w.locator('.catalogue-scroll')
  await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await see('第 32 首')
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  await btn('电台').last().click()
  await see('夜航电台')
  assert.deepEqual(await app.evaluate(() => globalThis.profileCounters), { user: 2, lists: 1, chart: 3 })
  const rejection = await w.evaluate(async () => {
    try {
      await window.light.discover('userWeekId', '456', 1, 'NC', true)
      return ''
    } catch (error) {
      return String(error)
    }
  })
  assert.match(rejection, /catalog-restricted/)
  console.log('PASS private week chart reported as restricted')
  assert.deepEqual(errors, [])
  console.log(
    'PASS profile link, independent retries, favorite, public playlists, week, all, page 2 and stations'
  )
} catch (error) {
  console.error((await w.locator('body').innerText()).slice(0, 470), errors)
  throw error
} finally {
  await app.close()
}
