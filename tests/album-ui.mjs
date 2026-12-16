import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 专辑链接 ')) }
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
    globalThis.fetch = async (input) => {
      const url = new URL(input.url || input)
      const unavailable = () => new Response('', { status: 503 })
      if (url.host !== 'music.163.com') return unavailable()
      const artist = { id: 99, name: '风行乐队' }
      if (url.pathname.endsWith('/artist/songs') && url.searchParams.get('id') === '99')
        return Response.json({
          code: 200,
          songs: [{ id: 900, name: '海风里的歌', ar: [artist], al: { name: '另一张专辑' }, dt: 210000 }]
        })
      if (!url.pathname.endsWith('/album/123')) return unavailable()
      const album = {
        id: 123,
        name: '山海之间',
        artist,
        artists: [artist],
        publishTime: Date.UTC(2022, 4, 6),
        company: '海边唱片',
        tags: ['民谣', '旅行', '民谣'],
        description:
          '<p>黄昏的时候，海边的灯塔亮了。</p><p>把这些歌送给在路上的人。</p><script>bad()</script>',
        size: 32
      }
      return Response.json({
        code: 200,
        album,
        songs: Array.from({ length: 32 }, (_, i) => ({
          id: i === 31 ? 1 : i + 1,
          name: '潮汐 ' + (i === 31 ? 1 : i + 1),
          ar: [artist],
          al: { id: 123, name: album.name },
          dt: 180000
        }))
      })
    }
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('albumId')
  const picker = w.getByLabel('搜索音源', { exact: true })
  await picker.selectOption('QQ')
  const q = w.getByLabel('输入专辑 ID', { exact: true })
  const search = async (value) => {
    await q.fill(value)
    await q.press('Enter')
  }
  const btn = (name) => w.getByRole('button', { name, exact: true })
  const see = (t) => w.getByText(t, { exact: true }).first().waitFor()
  await search('https://music.163.com.invalid/album?id=123')
  assert(await q.evaluate((input) => input.validity.customError))
  await search('https://music.163.com/#/album?id=123&share=private')
  await see('潮汐 1')
  assert.equal(await picker.inputValue(), 'NC')
  assert.equal(await q.inputValue(), '123')
  assert.equal(await q.isVisible(), false)
  await w.locator('.entity-detail').waitFor()
  await see('山海之间')
  await see('32 首')
  await see('2022-05-06')
  await see('海边唱片')
  assert.equal(await w.locator('.playlist-tags span').count(), 2)
  assert(!(await w.locator('.playlist-description').innerText()).includes('bad'))
  const art = w.locator('.playlist-cover')
  const start = await art.boundingBox()
  await btn('展开简介').click()
  await btn('收起简介').waitFor()
  await art.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const end = await art.boundingBox()
  assert.ok(end.width > start.width && end.y > start.y)
  await btn('收起简介').click()
  await art.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  assert.ok(Math.abs((await art.boundingBox()).width - start.width) < 1)
  await btn('收藏专辑').click()
  await w.locator('.playlist-save[aria-pressed=true]').waitFor()
  const state = await w.evaluate(() => window.light.initial())
  assert(state.favorites.some((t) => t.name === '山海之间' && t.id === '123' && t.source === 'NC'))
  assert(!JSON.stringify(state.catalogSearches).includes('private'))
  if (process.argv.includes('--screenshot'))
    await w.screenshot({ path: resolve('docs/screenshots/album-info.png') })
  const scroll = w.locator('.catalogue-scroll')
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await see('潮汐 31')
  await scroll.locator('.lazy-tail').waitFor({ state: 'detached' })
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  assert.equal(await scroll.locator('.resource-song .credit').filter({ hasText: '山海之间' }).count(), 0)
  assert.equal(await scroll.locator('.resource-song .credit').filter({ hasText: '风行乐队' }).count(), 32)
  assert.equal(await w.getByText('潮汐 1', { exact: true }).count(), 2)
  await w.getByTitle('查看歌手', { exact: true }).click()
  await see('海风里的歌')
  await btn('Back').click()
  await see('潮汐 31')
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  await w.locator('.playlist-save[aria-pressed=true]').click()
  await btn('收藏专辑').waitFor()
  assert.deepEqual(errors, [])
  console.log('album URLs, release metadata, favorites, artist links, duplicate tracks and history OK')
} catch (error) {
  console.error((await w.locator('body').innerText()).slice(0, 470), errors)
  throw error
} finally {
  await app.close()
}
