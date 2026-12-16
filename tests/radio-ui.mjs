import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 电台资料 ')) }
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
w.setDefaultTimeout(6000)
try {
  await w.waitForSelector('main')
  await app.evaluate(() => {
    const counters = (globalThis.radioTests = { profiles: 0, episodes: 0 })
    globalThis.fetch = async (input) => {
      const u = new URL(input.url || input)
      const fail = () => new Response(null, { status: 503 })
      if (u.hostname === 'www.ximalaya.com') {
        if (u.pathname.endsWith('/simple'))
          return Response.json({
            ret: 200,
            data: {
              albumId: 998,
              albumPageMainInfo: { albumTitle: '街角收音机', shortIntro: '城市声音档案' }
            }
          })
        if (u.pathname.endsWith('albumInfo'))
          return Response.json({ ret: 200, data: { albumId: 998, trackCount: 82 } })
        return Response.json({ ret: 407 })
      }
      if (u.hostname === 'www.missevan.com') {
        return Response.json({
          success: true,
          info: {
            drama: {
              id: 789,
              name: '四季邮局',
              catalog_name: '中文广播剧',
              author: '微风',
              abstract: '一封寄往春天的信。'
            },
            episodes: {
              music: [{ sound_id: 923, name: '主题曲' }],
              ft: [{ sound_id: 922, name: '幕后访谈' }],
              episode: [{ sound_id: 921, name: '第一封信' }]
            },
            recommend: [{ id: 1234, name: '深海信箱' }]
          }
        })
      }
      if (u.host !== 'music.163.com') return fail()
      if (u.pathname.endsWith('/djradio/v2/get')) {
        if (++counters.profiles === 1) return fail()
        return Response.json({
          code: 200,
          data: {
            id: 123,
            name: '声游记 · 沿海公路',
            dj: { userId: 55, nickname: '林屿' },
            playCount: 28732,
            programCount: 32,
            desc: '<p>沿着海岸线，从清晨到日落，听船笛、风声和每一座小城的故事。</p><p>本季收录沿海采风的三十二段声音。每周六晚，与你分享旅途中遇到的音乐。</p>',
            category: '音乐故事',
            secondCategory: '旅行'
          }
        })
      }
      if (u.pathname.endsWith('/dj/program/byradio')) {
        const p = ++counters.episodes
        const names = [
          '海鸟与清晨的第一班渡船',
          '从旧车站到海边',
          '穿过木麻黄的风',
          '灯塔下的明信片',
          '无人小巷里的吉他声',
          '公路尽头的海',
          '月光落在潮汐上',
          '礁石间的晚安曲',
          '返航的汽笛',
          '窗外的浪花'
        ]
        return Response.json({
          code: 200,
          count: 32,
          more: p === 1,
          programs: Array.from({ length: p === 1 ? 30 : 2 }, (_, i) => {
            const n = (p - 1) * 30 + i
            return {
              id: 1200 + n,
              name: '第 ' + (n + 1) + ' 期 · ' + names[n % names.length],
              mainSong: { id: 600 + n, duration: (960 + n * 12) * 1000 },
              dj: { nickname: '林屿', userId: 55 },
              radio: { id: 123, name: '声游记 · 沿海公路' }
            }
          })
        })
      }
      return fail()
    }
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('radioId')
  const picker = w.getByLabel('搜索音源', { exact: true })
  await picker.selectOption('QQ')
  const q = w.getByLabel('输入电台 ID', { exact: true })
  const search = async (value) => {
    await q.fill(value)
    await q.press('Enter')
  }
  const btn = (name) => w.getByRole('button', { name, exact: true })
  const see = (t) => w.getByText(t, { exact: true }).first().waitFor()
  const info = w.getByRole('region', { name: '电台资料' })
  await search('https://music.163.com.invalid/djradio?id=123')
  assert(await q.evaluate((input) => input.validity.customError))
  await search('https://music.163.com/#/djradio?id=123&share=private')
  await see('第 1 期 · 海鸟与清晨的第一班渡船')
  await info.locator('.playlist-retry').click()
  await info.getByText('32 期').waitFor()
  assert.equal(await picker.inputValue(), 'NC')
  assert.equal(await q.inputValue(), '123')
  assert.equal(await q.isVisible(), false)
  await w.locator('.entity-detail').waitFor()
  assert.equal(await app.evaluate(() => globalThis.radioTests.episodes), 1)
  await btn('展开简介').click()
  await btn('收藏电台').click()
  await info.locator('.playlist-save[aria-pressed=true]').waitFor()
  const state = await w.evaluate(() => window.light.initial())
  assert(
    state.favorites.some(
      (t) => t.kind === 'radio' && t.source === 'NC' && t.id === '123' && t.name === '声游记 · 沿海公路'
    )
  )
  assert(!JSON.stringify(state.catalogSearches).includes('private'))
  if (process.argv.includes('--screenshot'))
    await w.screenshot({ path: resolve('docs/screenshots/radio-info.png') })
  const scroll = w.locator('.catalogue-scroll')
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await see('第 32 期 · 从旧车站到海边')
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  await btn('Back').click()
  await q.waitFor()
  await search('https://www.missevan.com/mdrama/789')
  await see('第一封信')
  await see('幕后访谈')
  await see('主题曲')
  await btn('相似广播剧').click()
  await see('深海信箱')
  await btn('Back').click()
  await see('主题曲')
  await btn('Back').click()
  await q.waitFor()
  await search('https://www.ximalaya.com/album/998')
  await info.getByText('街角收音机').waitFor()
  await w
    .getByText(/来源限制访问/)
    .first()
    .waitFor()
  await info.getByText('82 期').waitFor()
  assert.equal(await scroll.locator('.resource-song').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'radio links, independent retries, favorites, drama order, paging, related and verified access state OK'
  )
} catch (error) {
  console.error((await w.locator('body').innerText()).slice(0, 470), errors)
  throw error
} finally {
  await app.close()
}
