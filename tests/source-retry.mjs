import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 来源重试 ')) }
delete env.ELECTRON_RUN_AS_NODE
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
  await app.evaluate(() => {
    let albumLoads = 0
    let searchFailed = true,
      rankFailed = true
    const song = (id) => ({ id, name: '歌曲 ' + id, artists: [{ name: '演唱者' }], duration: 180000 })
    const denied = () => new Response(null, { status: 503 })
    globalThis.fetch = async (input) => {
      const u = new URL(input)
      if (u.hostname === 'www.bilibili.com') {
        if (u.pathname.endsWith('song/of-menu')) return new Response(null, { status: 404 })
        if (u.pathname.endsWith('song/info'))
          return Response.json({ code: 0, data: { id: 444, title: '测试音频', author: '演唱者' } })
        return Response.json({
          code: 0,
          data: { data: [{ menuId: 71, title: '公开歌单', audios: [{ id: 444 }] }] }
        })
      }
      if (u.hostname === 'www.duitang.com') {
        if (u.pathname.includes('by_album')) {
          const next = u.searchParams.get('after_id') === '[909]'
          return Response.json({
            status: 1,
            data: {
              after: '[909]',
              more: next ? 0 : 1,
              object_list: [1, 2].map((i) => ({
                msg: '图 ' + (next ? i + 2 : i),
                photo: { path: 'https://a-ho-img.dtstatic.com/' + (next ? i + 2 : i) + '.png' }
              }))
            }
          })
        }
        return Response.json({
          data: { object_list: [{ album: { id: 812, name: '图册 ' + ++albumLoads } }] }
        })
      }
      if (
        u.hostname === 'a-ho-img.dtstatic.com' ||
        (u.hostname === 'p1.music.126.net' && u.searchParams.get('param') === '320y320')
      ) {
        const image = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          'base64'
        )
        return new Response(image, { headers: { 'content-type': 'image/png' } })
      }
      if (u.hostname === 'songsearch.kugou.com') {
        if (searchFailed) {
          searchFailed = false
          return denied()
        }
        return Response.json({
          data: {
            lists: [
              { ID: 77, SongName: '恢复的结果', SingerName: '测试', FileHash: 'a'.repeat(32), Duration: 60 }
            ]
          }
        })
      }
      if (u.hostname === 'mobiles.kugou.com' && u.pathname.endsWith('/rank/list')) {
        if (rankFailed) {
          rankFailed = false
          return denied()
        }
        return Response.json({ status: 1, data: { info: [{ rankid: 9, rankname: '恢复的榜单' }] } })
      }
      if (u.hostname !== 'music.163.com') return denied()
      if (u.pathname === '/api/search/get')
        return Response.json({ code: 200, result: { songs: [song(1), song(2)] } })
      if (u.pathname.includes('discovery/new/songs')) {
        const area = u.searchParams.get('areaId')
        return Response.json({ code: 200, data: [{ ...song(99), name: '推荐分类 ' + area }] })
      }
      if (u.pathname.includes('toplist'))
        return Response.json({ code: 200, list: [{ id: 3, name: '测试榜单' }] })
      if (u.pathname.includes('playlist/detail'))
        return Response.json({
          code: 200,
          playlist: { tracks: [song(1)], trackIds: Array.from({ length: 31 }, (_, i) => ({ id: i + 1 })) }
        })
      if (u.pathname.includes('song/detail'))
        return Response.json({
          code: 200,
          songs: JSON.parse(u.searchParams.get('c'))
            .reverse()
            .map((t) => ({
              ...song(t.id),
              al: { name: '专辑', picUrl: 'https://p1.music.126.net/' + t.id + '.jpg' }
            }))
        })
      return denied()
    }
  })
  const read = () => w.evaluate(() => window.light.initial())
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { rememberSources: true } }))
  const nav = (t) => w.locator('aside .nav').filter({ hasText: t }).click()
  await nav('搜索')
  const picker = w.getByLabel('搜索音源', { exact: true })
  await picker.selectOption('ALL')
  const query = w.getByLabel('搜索在线歌曲', { exact: true })
  await query.fill('测试')
  await query.press('Enter')
  await w.getByText('歌曲 1', { exact: true }).first().waitFor()
  await w.waitForFunction(
    () =>
      [...document.querySelectorAll('.trackTitle > img')].filter(
        (img) => img.src.startsWith('light://art/') && img.naturalWidth === 1
      ).length === 2
  )
  await w.locator('select.partial-retry').selectOption('KG')
  await w.getByText('恢复的结果', { exact: true }).first().waitFor()
  assert.equal(await picker.inputValue(), 'ALL')
  assert.equal((await read()).sourceMemory.music, 'ALL')
  assert.deepEqual((await read()).searches, ['测试'])
  assert(!(await read()).partial.includes('KG'))
  assert.equal(await w.locator('.track.item').count(), 3)
  console.log('PASS single-site search retry, prior hits, history and aggregate selection')
  await nav('推荐')
  const source = w.getByLabel('推荐音源', { exact: true })
  await source.selectOption('ALL')
  await w.getByText('测试榜单', { exact: true }).first().waitFor()
  const before = await w.locator('.tile').allInnerTexts()
  await w.locator('select.partial').selectOption('KG')
  await w.getByText('恢复的榜单', { exact: true }).first().waitFor()
  assert.equal(await source.inputValue(), 'ALL')
  assert.equal(await w.locator('.tile').count(), before.length + 1)
  assert.deepEqual((await w.locator('.tile').allInnerTexts()).slice(0, before.length), before)
  await w.locator('.tile>button').first().click()
  const tracks = w.locator('.resource-song')
  await tracks.nth(29).waitFor()
  assert((await tracks.first().innerText()).includes('歌曲 1'))
  const subtitle = await tracks.first().locator('.song > span').innerText()
  assert.match(subtitle, /演唱者/)
  assert.doesNotMatch(subtitle, /网易云|^\s*·|·\s*$/)
  assert.equal(await tracks.first().locator('.track-mark[aria-label="网易云"]').count(), 1)
  assert((await tracks.nth(29).innerText()).includes('歌曲 30'))
  await w.getByRole('button', { name: 'Next', exact: true }).click()
  await w.getByText('歌曲 31', { exact: true }).first().waitFor()
  assert.equal(await tracks.count(), 1)
  assert(await w.getByRole('button', { name: 'Next', exact: true }).isDisabled())
  await source.selectOption('NC')
  await w.locator('.browse-nav').getByText('新歌', { exact: true }).click()
  await w.getByText('推荐分类 0', { exact: true }).first().waitFor()
  const category = w.getByLabel('筛选推荐分类', { exact: true })
  await category.selectOption('欧美')
  await w.getByText('推荐分类 96', { exact: true }).first().waitFor()
  assert.equal(await category.inputValue(), '欧美')
  assert(await w.getByRole('button', { name: 'Next', exact: true }).isDisabled())
  console.log('PASS Electron region selector and first-page reset')
  await source.selectOption('DT')
  await w.getByText('图册 1', { exact: true }).first().waitFor()
  await w.getByTitle('刷新推荐', { exact: true }).click()
  await w.getByText('图册 2', { exact: true }).first().waitFor()
  await w.locator('.tile>button').first().click()
  await w.waitForFunction(() => document.querySelector('.photo-grid img')?.naturalWidth === 1)
  assert(
    (await w.locator('.photo-grid img').first().getAttribute('src')).startsWith('light://art/gallery-')
  )
  await w.locator('.photo-grid button').first().click()
  const dialog = w.getByRole('dialog', { name: '查看图片' })
  await dialog.getByText('1 / 2').waitFor()
  await w.keyboard.press('ArrowRight')
  await dialog.getByText('2 / 2').waitFor()
  await dialog.getByRole('button', { name: '放大图片' }).click()
  await dialog.getByText('125%').waitFor()
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await w.getByRole('button', { name: 'Next', exact: true }).click()
  await w.locator('.photo-grid img[alt="图 3"]').waitFor()
  assert(await w.getByRole('button', { name: 'Next', exact: true }).isDisabled())
  await w.getByRole('button', { name: 'Back', exact: true }).click()
  await w.getByText('图册 2', { exact: true }).first().waitFor()
  console.log('PASS explicit refresh bypasses cache, gallery proxy, zoom, keyboard, cursor and back')
  await source.selectOption('BI')
  await w.getByText('公开歌单', { exact: true }).first().waitFor()
  await w.locator('.tile>button').first().click()
  await w.locator('.resource-song').first().getByText('榜单节选', { exact: true }).waitFor()
  await w.locator('.resource-song').first().getByRole('img', { name: '哔哩哔哩', exact: true }).waitFor()
  console.log('PASS chart excerpt label and original source on playlist rows')
  assert.deepEqual(errors, [])
  console.log('PASS station-only chart retry, 31-item playlist, order and final page')
} catch (e) {
  const w = app.windows()[0]
  if (w)
    console.log(
      (
        await w
          .locator('main')
          .innerText({ timeout: 2000 })
          .catch(() => '')
      ).slice(0, 250)
    )
  throw e
} finally {
  await app.close()
}
