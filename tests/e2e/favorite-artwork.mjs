import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// Exercise the real catalogue IPC, library file, light://art and two favorite
// layouts. Only the upstream metadata and PNG responses are synthetic.
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-favorite-art-'))
const library = join(profile.path, 'library.json')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const cover = id => 'https://p1.music.126.net/sample/' + id + '.png'
const favorites = ['playlist', 'playlist', 'album', 'rank', 'artist', 'radio', 'user'].map((kind, i) => ({
  kind, id: String(101 + i), name: '样本 ' + (101 + i), by: 'Demo', source: 'NC',
  image: i === 0 ? undefined : i === 1 ? cover('expired') : cover(101 + i)
}))
const errors = []
let app
async function launch() {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const page = await app.firstWindow()
  page.setDefaultTimeout(9000)
  page.on('pageerror', error => errors.push(error.message))
  await page.waitForSelector('main')
  await app.evaluate(({ nativeImage }) => {
    const png = nativeImage.createFromBitmap(Buffer.alloc(96 * 96 * 4, 255), { width: 96, height: 96 }).toPNG()
    globalThis.details = []
    globalThis.fetch = async input => {
      const url = new URL(String(input))
      const id = url.searchParams.get('id')
      if (url.hostname === 'music.163.com' && url.pathname === '/api/v6/playlist/detail') {
        globalThis.details.push(id)
        return Response.json({ code: 200, playlist: {
          id, name: '样本 ' + id, trackCount: 3, coverImgUrl: 'https://p1.music.126.net/sample/' + id + '.png'
        } })
      }
      if (url.hostname === 'music.163.com' && url.pathname === '/api/playlist/detail/dynamic')
        return Response.json({ code: 200, id, playCount: 203 })
      if (url.hostname === 'p1.music.126.net' && /^\/sample\/\d+\.png$/.test(url.pathname))
        return new Response(png, { headers: { 'content-type': 'image/png' } })
      return new Response(null, { status: 404 })
    }
  })
  return page
}
async function view(page) {
  await page.locator('aside .nav').filter({ hasText: '我的收藏' }).first().click()
  const search = page.getByPlaceholder('搜索全部收藏')
  await search.fill('样本 101')
  await page.waitForFunction(() => {
    const image = document.querySelector('.fav-result[data-favorite-key="e:playlist-101"] img')
    return image?.src.startsWith('light://art/tile-playlist-101') && image.naturalWidth === 96
  })
  await search.fill('')
  const nav = page.locator('.favorite-tabs')
  for (const [index, name] of ['歌单', '专辑', '榜单', '歌手', '电台', '用户'].entries()) {
    const button = nav.getByRole('button', { name, exact: true })
    if (await button.isVisible()) await button.click()
    else {
      await nav.getByRole('button', { name: '更多分类', exact: true }).click()
      await page.getByRole('menuitem', { name: new RegExp('^' + name + ' · ') }).click()
    }
    const ids = index ? [String(index + 102)] : ['101', '102', '108']
    for (const id of ids) {
      const selector = '.tile[data-favorite-key$="-' + id + '"] img'
      await page.waitForFunction(selector => {
        const image = document.querySelector(selector)
        return image?.src.startsWith('light://art/tile-') && image.naturalWidth === 96
      }, selector)
    }
  }
}
try {
  writeFileSync(library, JSON.stringify({
    version: 1, data: {}, favorites, multiSourceFavorites: true,
    lists: [{ id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }],
    prefs: { language: 'zh', followOS: false, autoCheckUpdates: false, reduce: true }
  }))
  const page = await launch()
  assert.deepEqual(await app.evaluate(() => globalThis.details), [])
  const info = await page.evaluate(() => window.light.playlistInfo('NC', '108'))
  assert.equal(info?.item.image, cover(108))
  await page.evaluate(() => window.light.send({ type: 'favorite', key: 'playlist-108', value: true }))
  await view(page)
  assert.deepEqual((await app.evaluate(() => globalThis.details)).sort(), ['101', '102', '108'])
  await app.close()
  app = undefined
  const saved = JSON.parse(readFileSync(library, 'utf8')).favorites
  assert.equal(saved.length, 8)
  for (const item of saved) assert.equal(item.image, cover(item.id))
  await view(await launch())
  assert.deepEqual(await app.evaluate(() => globalThis.details), [])
  assert.deepEqual(errors, [])
  console.log('PASS six favorite categories, new save, missing and expired image repair, restart without detail reads')
} finally {
  await app?.close()
  profile.remove()
}
