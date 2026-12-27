import '../helpers/test-output.mjs'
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
        if (u.pathname === '/album/997.xml') {
          const items = Array.from(
            { length: 65 },
            (_, i) =>
              '<item><title>旅途第' +
              (i + 1) +
              '集</title><link>https://www.ximalaya.com/sound/' +
              (2001 + i) +
              '</link><itunes:duration>08:00</itunes:duration><enclosure url="https://jt.ximalaya.com/file.m4a?secret=example"/></item>'
          )
          return new Response(
            '<rss><channel><title>行旅</title><link>https://www.ximalaya.com/album/997</link><itunes:author>测试台</itunes:author>' +
              items.join('') +
              '</channel></rss>'
          )
        }
        if (u.pathname === '/revision/track/simple')
          return Response.json({
            ret: 200,
            data: {
              trackInfo: { trackId: 2001, title: '旅途直达', duration: 480, isPaid: false },
              albumInfo: { albumId: 997, title: '行旅' }
            }
          })
        if (u.pathname.endsWith('/simple') && u.searchParams.get('albumId') === '997')
          return Response.json({
            ret: 200,
            data: { albumId: 997, albumPageMainInfo: { albumTitle: '行旅' } }
          })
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
        if (u.pathname === '/sound/getsound')
          return Response.json({
            success: true,
            info: { sound: { id: 921, soundstr: '来自猫耳', username: '测试频道', duration: 182000 } }
          })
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
    await w.screenshot({ path: resolve('.scratch/runs/screenshots/radio-info.png') })
  const scroll = w.locator('.catalogue-scroll')
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await see('第 32 期 · 从旧车站到海边')
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  await btn('返回').click()
  await q.waitFor()
  await search('https://www.missevan.com/mdrama/789')
  await see('第一封信')
  await see('幕后访谈')
  await see('主题曲')
  await w.getByRole('region', { name: '广播剧资料' }).getByText('广播剧', { exact: true }).waitFor()
  await btn('收藏广播剧').waitFor()
  await btn('相似广播剧').click()
  await see('深海信箱')
  await btn('返回').click()
  await see('主题曲')
  await btn('返回').click()
  await q.waitFor()
  await search('https://www.ximalaya.com/album/998')
  const album = w.getByRole('region', { name: '专辑资料' })
  await album.getByText('街角收音机').waitFor()
  await w.getByText('喜马拉雅限制了此专辑的节目列表', { exact: true }).waitFor()
  await album.getByText('82 期').waitFor()
  assert.equal(await scroll.locator('.resource-song').count(), 0)
  await btn('返回').click()
  await q.waitFor()
  await search('https://www.ximalaya.com/album/997.xml?secret=example')
  const episodeRow = n => scroll.locator('.resource-song').getByText('旅途第' + n + '集', { exact: true })
  await episodeRow(1).waitFor()
  assert.equal(await w.locator('.catalogue-pager, input[name="page"]').count(), 0)
  for (const n of [31, 65]) {
    await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight))
    await episodeRow(n).waitFor()
  }
  await scroll.locator('.lazy-tail').waitFor({ state: 'detached' })
  assert.equal(await scroll.locator('.resource-song').count(), 65)
  await episodeRow(1).waitFor()
  await btn('返回').click()
  await q.waitFor()
  await w.locator('.lookup-return').click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('programSearch')
  const episode = w.getByLabel('搜索节目', { exact: true })
  await episode.fill('https://www.ximalaya.com.invalid/sound/2001')
  await episode.press('Enter')
  assert(await episode.evaluate((el) => el.validity.customError))
  for (const [link, source, title] of [
    ['https://www.ximalaya.com/sound/2001?secret=example', 'XM', '旅途直达'],
    ['https://www.missevan.com/sound/player?id=921&secret=example', 'ME', '来自猫耳']
  ]) {
    await episode.fill(link)
    await episode.press('Enter')
    await see(title)
    assert.equal(await picker.inputValue(), source)
  }
  assert(
    !JSON.stringify((await w.evaluate(() => window.light.initial())).catalogSearches).includes('secret')
  )
  const history = (await w.evaluate(() => window.light.initial())).catalogSearches.programSearch
  assert.ok(history.includes('https://www.ximalaya.com/sound/2001'))
  assert.ok(history.includes('https://www.missevan.com/sound/player?id=921'))
  assert.deepEqual(errors, [])
  console.log(
    'radio links, independent retries, favorites, drama order, paging, related and verified access, RSS paging and direct episode links OK'
  )
} catch (error) {
  console.error((await w.locator('body').innerText()).slice(0, 470), errors)
  throw error
} finally {
  await app.close()
}
