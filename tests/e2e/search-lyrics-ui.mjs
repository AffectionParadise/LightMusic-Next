import { _electron as electron } from 'playwright'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 歌词搜索 ')),
  LIGHTMUSIC_TEST_WINDOWS: 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
const target = resolve('.scratch/runs/search-lyrics')
mkdirSync(target, { recursive: true })
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(7500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  // 首批与音源的 30 条对齐，区分自动补页和切换强调时的重复请求。
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { pageSize: 30 } }))
  await app.evaluate(
    (_, images) => {
      globalThis.lyricSearchRequests = 0
      globalThis.fetch = async (input) => {
        const u = new URL(input)
        if (u.hostname === 'p1.music.126.net')
          return new Response(Buffer.from(images[Number(u.pathname.slice(1)) % images.length], 'base64'), {
            headers: { 'Content-Type': 'image/jpeg' }
          })
        if (u.pathname === '/api/v3/song/detail' && globalThis.lyricSearchRequests === 1) {
          // 搜索已提供封面，详情只返回部分项且顺序打乱。
          return Response.json({
            songs: [{ id: 101, h: { br: 320000 } }, { id: 100, sq: { br: 900000 } }]
          })
        }
        if (u.pathname !== '/eapi/cloudsearch/pc') return new Response(null, { status: 403 })
        const count = ++globalThis.lyricSearchRequests
        const lines = [
          ['[00:12.20]风铃在窗前响起', '你说<b>晚风</b>会带来消息', '沿着海岸一直走下去'],
          ['<em>晚风</em>，晚风，别吹散了灯火'],
          ['车站外的晚，风轻轻吹过', '云朵也慢了下来'],
          ['留一盏灯给晚风', '等第一颗星星路过' + '山海'.repeat(15) + '晚风'],
          ['<img src=x onerror=throw>彩色的晚风 &amp; 远方的你'],
          ['微光'.repeat(150) + '晚风' + '山海'.repeat(40)],
          []
        ]
        const songs = Array.from({ length: count === 1 ? 30 : 1 }, (_, i) => ({
          id: count * 100 + i,
          name:
            count > 1
              ? '续页歌曲'
              : ['海岸线', '街灯下', '从前的车站', '晚风留灯', '远方来信', '日落之后', '未寄出的信'][i % 7],
          ar: [
            {
              id: 90 + i,
              name: ['林川', '无声岛屿', '南山客', '一朵云', '小满', '月光列车', '飞鸟'][i % 7]
            }
          ],
          al: {
            id: 60 + i,
            name: ['潮汐手记', '回声', '沿途风景', '夏夜', '写给明天', '日落之后', '信箱'][i % 7],
            picUrl: 'https://p1.music.126.net/' + i
          },
          dt: 195000 + i * 7000,
          lyrics: count > 1 ? ['晚风还在'] : lines[i % 7]
        }))
        return Response.json({ code: 200, result: { songs, songCount: 31 } })
      }
    },
    ['deepSea', 'autumn', 'coniferousForest', 'day', 'abstractLandscape', 'brook'].map((name) =>
      readFileSync('resources/theme/images/' + name + '.jpg').toString('base64')
    )
  )
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索音源', { exact: true }).selectOption('NC')
  await w.getByLabel('搜索类型', { exact: true }).selectOption('lyricSearch')
  const input = w.getByLabel('搜索歌词', { exact: true })
  const row = w.locator('.lyric-result')
  const focus = async () => {
    await input.click()
    assert.deepEqual(
      await input.evaluate((el) => [
        el.list,
        el.autocomplete,
        getComputedStyle(el).backgroundColor,
        getComputedStyle(el).boxShadow
      ]),
      [null, 'off', 'rgba(0, 0, 0, 0)', 'none']
    )
  }
  await focus()
  await input.fill('晚风')
  await input.press('Enter')
  await row.first().waitFor()
  await focus()
  await w.waitForTimeout(400)
  await row.first().locator('[data-quality=sq]').waitFor()
  await row.nth(1).locator('[data-quality=hq]').waitFor()
  await w.screenshot({ path: join(target, 'results.png') })
  assert.equal(await row.first().locator('mark').innerText(), '晚风')
  assert.equal(await row.nth(1).locator('mark').count(), 2)
  assert.equal(await row.nth(2).locator('mark').innerText(), '晚，风')
  assert.equal(await row.nth(4).locator('.lyric-excerpt img').count(), 0)
  assert.equal(await row.nth(5).locator('mark').innerText(), '晚风')
  assert.equal(await row.nth(6).locator('mark').count(), 0)
  assert.equal(await row.first().locator('.credit').count(), 2)
  assert.equal(await w.locator('.search-field datalist').count(), 0)
  const emphasis = enabled => w.evaluate(highlightSearchResults =>
    window.light.send({ type: 'settings', patch: { highlightSearchResults } }), enabled)
  const excerpts = row.locator('.lyric-excerpt')
  const original = await excerpts.allTextContents()
  assert.equal(original.length, 30)
  assert.equal(await row.nth(3).locator('mark').count(), 3)
  await emphasis(false)
  await row.first().locator('mark').waitFor({ state: 'detached' })
  assert.equal(await row.locator('mark').count(), 0)
  assert.deepEqual(await excerpts.allTextContents(), original)
  assert.ok(await excerpts.nth(3).evaluate(el => el.hasAttribute('data-long-hit')))
  await w.screenshot({ path: join(target, 'plain.png') })
  await emphasis(true)
  await row.first().locator('mark').waitFor()
  assert.equal(await row.nth(3).locator('mark').count(), 3)
  assert.equal(await app.evaluate(() => globalThis.lyricSearchRequests), 1)
  const noOverflow = async () => {
    assert.ok(await row.evaluateAll((list) => list.every((el) => el.scrollWidth <= el.clientWidth + 1)))
  }
  await noOverflow()
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { theme: 'day', followOS: false } }))
  await w.locator('main.light').waitFor()
  const win = await app.browserWindow(w)
  await win.evaluate(b => b.setSize(750, 630))
  await w.waitForTimeout(450)
  await focus()
  await noOverflow()
  await w.screenshot({ path: join(target, 'compact.png') })
  await row.last().scrollIntoViewIfNeeded()
  await w.getByText('续页歌曲', { exact: true }).first().waitFor()
  assert.equal(await row.nth(30).locator('mark').innerText(), '晚风')
  assert.equal(await app.evaluate(() => globalThis.lyricSearchRequests), 2)
  await w.getByLabel('页内筛选', { exact: true }).click()
  const filter = w.getByLabel('筛选当前页', { exact: true })
  await filter.fill('带来消息')
  assert.equal(await row.count(), 5)
  assert.equal(await row.first().locator('mark').innerText(), '晚风')
  await filter.press('Escape')
  assert.equal(await row.count(), 31)
  await input.press('Escape')
  assert.equal(await row.count(), 31)
  await w.getByRole('button', { name: '最近搜索' }).click()
  await w.locator('.history-chips button').filter({ hasText: '晚风' }).first().waitFor()
  const clear = w.getByRole('button', { name: '清除此分类的搜索历史 · 歌词', exact: true })
  assert.ok(await clear.locator('[data-icon="clearSearches"]').isVisible())
  await focus()
  assert.deepEqual(errors, [])
  console.log('PASS lyric search focus, excerpts, markup, links, narrow layout, paging, search history')
} finally {
  await app.close()
}
