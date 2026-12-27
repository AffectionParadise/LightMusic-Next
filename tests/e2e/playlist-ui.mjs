import { watchHover } from '../helpers/hover-return.mjs'
import { clickGlyph } from '../helpers/icon-target.mjs'
import '../helpers/test-output.mjs'
import { checkDisclosure } from '../helpers/disclosure.mjs'
import { dragAndCopy } from '../helpers/select-text.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 歌单链接 ')) }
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
    const calls = (globalThis.playlistCalls = { details: 0, songs: 0, owners: 0 })
    globalThis.fetch = async (input) => {
      const url = new URL(input.url || input)
      const unavailable = () => new Response('', { status: 503 })
      if (url.host !== 'music.163.com') return unavailable()
      if (url.pathname === '/weapi/user/playlist') {
        calls.owners++
        return Response.json({ code: 200, playlist: [{ id: 889, name: '作者的另一个歌单' }] })
      }
      if (!url.pathname.endsWith('/playlist/detail')) return unavailable()
      const id = Number(url.searchParams.get('id'))
      if (url.searchParams.get('n') === '1') {
        if (++calls.details === 1) return unavailable()
      } else if (++calls.songs === 3) return unavailable()
      return Response.json({
        code: 200,
        playlist: {
          id,
          name: id === 123 ? '海边来信' : '第二张歌单',
          creator: { nickname: '听海的人', userId: 99 },
          description:
            '<p>黄昏的时候，海边的灯塔亮了。</p><p>把这些歌送给在路上的人。</p><script>bad()</script>',
          tags: ['民谣', '旅行', '民谣'],
          trackCount: 32,
          playCount: 10203,
          tracks: Array.from({ length: 32 }, (_, i) => ({
            id: i === 31 ? 1 : i + 1,
            name: '潮汐 ' + (i === 31 ? 1 : i + 1),
            ar: [{ id: 4, name: '歌手' }],
            al: { id: 1, name: '唱片' },
            dt: 180000
          }))
        }
      })
    }
  })
  const calls = () => app.evaluate(() => globalThis.playlistCalls)
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('playlistId')
  const picker = w.getByLabel('搜索音源', { exact: true })
  await picker.selectOption('QQ')
  const q = w.getByLabel('输入歌单 ID', { exact: true })
  const search = async (value) => {
    await q.fill(value)
    await q.press('Enter')
  }
  const btn = (name) => w.getByRole('button', { name, exact: true })
  const see = (t) => w.getByText(t, { exact: true }).first().waitFor()
  await search('https://music.163.com.invalid/playlist?id=123')
  assert(await q.evaluate((input) => input.validity.customError))
  await search('https://music.163.com/#/playlist?id=123&share=private')
  await see('潮汐 1')
  assert.equal(await picker.inputValue(), 'NC')
  assert.equal(await q.inputValue(), '123')
  assert.equal(await q.isVisible(), false)
  await w.locator('.entity-detail').waitFor()
  await w.locator('.playlist-retry').click()
  await see('海边来信')
  await see('32 首')
  await see('10,203 次播放')
  assert.equal((await calls()).songs, 1)
  assert.equal(await w.locator('.playlist-tags span').count(), 2)
  assert(!(await w.locator('.playlist-description').innerText()).includes('bad'))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const expand = w.locator('.playlist-description button[aria-expanded]')
  const descriptionExit = await watchHover(expand)
  await expand.click()
  await expand.press('Enter')
  await descriptionExit()
  await checkDisclosure(w.locator('.playlist-description'), 'button[aria-expanded]', 'p')
  await clickGlyph(w, btn('展开简介'), 'svg')
  await btn('收起简介').waitFor()
  assert.equal(await w.getByRole('button', { name: /^复制/ }).count(), 0)
  await dragAndCopy(w, w.locator('.playlist-tags span').first(), '民谣')
  await dragAndCopy(w, w.locator('.playlist-description p'), '黄昏的时候')
  await dragAndCopy(w, w.locator('.playlist-owner button').first(), '听海的人')
  await dragAndCopy(w, w.locator('.resource-song .credit').first(), '歌手')
  assert.equal((await calls()).owners, 0)
  console.log('PASS native text selection and Ctrl+C on tags, description and credit links')
  await btn('收藏歌单').click()
  await w.locator('.playlist-save[aria-pressed=true]').waitFor()
  const state = await w.evaluate(() => window.light.initial())
  assert(state.favorites.some((t) => t.name === '海边来信' && t.id === '123' && t.source === 'NC'))
  assert(!JSON.stringify(state.catalogSearches).includes('private'))
  if (process.argv.includes('--screenshot'))
    await w.screenshot({ path: resolve('.scratch/runs/screenshots/playlist-info.png'), animations: 'disabled' })
  const scroll = w.locator('.catalogue-scroll')
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await see('潮汐 31')
  await scroll.locator('.lazy-tail').waitFor({ state: 'detached' })
  await scroll.locator('.list-end').waitFor()
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  assert.equal(await w.getByText('潮汐 1', { exact: true }).count(), 2)
  await w.locator('[data-tip="查看创建者"]').click()
  await see('作者的另一个歌单')
  await btn('返回').click()
  await see('潮汐 31')
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  await w.locator('.playlist-save[aria-pressed=true]').click()
  await btn('收藏歌单').waitFor()
  await btn('返回').click()
  await q.waitFor()
  await search('456')
  await see('第二张歌单')
  await btn('重试').click()
  await see('潮汐 1')
  assert.deepEqual(await calls(), { details: 3, songs: 4, owners: 1 })
  assert.equal(await w.locator('.catalogue-pager, input[name="page"]').count(), 0)
  await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await see('潮汐 31')
  await scroll.locator('.lazy-tail').waitFor({ state: 'detached' })
  await scroll.locator('.list-end').waitFor()
  assert.equal(await scroll.locator('.resource-song').count(), 32)
  assert.equal(await w.getByText('潮汐 1', { exact: true }).count(), 2)
  console.log('PASS continuous results with known total and repeated track at boundary')
  assert.deepEqual(errors, [])
  console.log('playlist URL, isolated retries, creator, favorite, second page and history OK')
} catch (error) {
  console.error((await w.locator('body').innerText()).slice(0, 470), errors)
  throw error
} finally {
  await app.close()
}
