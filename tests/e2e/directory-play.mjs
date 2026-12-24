import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-directory-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
let app
try {
  app = await electron.launch({
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'],
    env
  })
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (error) => errors.push(error.message))
  w.setDefaultTimeout(7000)
  await w.locator('main').waitFor()
  // Exercise the actual catalogue, command validation, page reader and queue.
  // No media endpoints or real account are needed.
  await app.evaluate((_, image) => {
    const tracks = Array.from({ length: 63 }, (_, i) => ({
      id: i + 1,
      name: '样本 ' + (i + 1),
      ar: [{ name: '演示' }],
      dt: 180000
    }))
    globalThis.fetch = async (input) => {
      const u = new URL(input.url || input)
      const ok = (data) => Response.json({ code: 200, ...data })
      if (u.hostname === 'p1.music.126.net')
        return new Response(Buffer.from(image, 'base64'), { headers: { 'content-type': 'image/jpeg' } })
      if (u.pathname === '/api/toplist/detail')
        return ok({
          list: Array.from({ length: 9 }, (_, index) => ({
            id: index + 1,
            name: ['飙升榜', '新歌榜', '原创榜'][index] || '长标题'.repeat(12) + index,
            tracks: tracks.slice(0, 3).map((t) => ({ first: t.name })),
            coverImgUrl: 'https://p1.music.126.net/chart.jpg',
            trackCount: 63,
            updateFrequency: '刚刚更新',
            playCount: 6543211234
          }))
        })
      if (u.pathname === '/api/toplist/detail/v2')
        return ok({ data: [{ name: '官方榜', list: [{ id: 1 }] }] })
      if (u.pathname === '/api/v3/song/detail') return ok({ songs: tracks })
      if (u.pathname === '/api/v6/playlist/detail') {
        const id = u.searchParams.get('id')
        if (id === '3')
          await new Promise((resolve) => {
            globalThis.releaseChart = resolve
          })
        if (id === '5') throw Error('offline')
        if (id === '6') return ok({ playlist: { id, tracks: [] } })
        if (id === '7')
          return ok({ playlist: { id, trackIds: [...Array.from({ length: 60 }, () => ({})), { id: 63 }], tracks } })
        if (id === '8') return ok({ playlist: { id, trackIds: [{}] } })
        if (id === '9') return ok({ playlist: { id, trackIds: [{}, { id: 1 }], tracks } })
        return ok({
          playlist: { id, tracks: ['2', '3'].includes(id) ? tracks.slice(0, Number(id)) : tracks }
        })
      }
      return new Response('', { status: 404 })
    }
  }, readFileSync('resources/theme/images/abstractLandscape.jpg').toString('base64'))
  const resize = async (width) => {
    await app.evaluate(
      ({ BrowserWindow }, width) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .setContentSize(width, 780),
      width
    )
    await w.waitForFunction((width) => Math.abs(innerWidth - width) < 3, width)
  }
  const snapshot = async (name) => {
    if (!shots) return
    const png = await app.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
      return (await win.capturePage()).toPNG().toString('base64')
    })
    writeFileSync(join(shots, name + '.png'), Buffer.from(png, 'base64'))
  }
  const cards = w.locator('.discover-page .tile')
  const queue = () =>
    w.evaluate(async () => {
      const s = await window.light.initial()
      return s.queue.map((entry) => s.tracks[entry.id].title)
    })
  const waitQueue = (n) =>
    w.waitForFunction(async (n) => (await window.light.initial()).queue.length === n, n)
  await resize(1340)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  await cards.nth(8).waitFor()
  const first = cards.first()
  await w.mouse.move(30, 35)
  assert.equal(await first.locator('small').textContent(), '63 首 · 官方榜 · 刚刚更新')
  assert.equal(await first.locator('.tile-play').evaluate((el) => getComputedStyle(el).opacity), '0')
  for (const width of [1340, 960, 690]) {
    await resize(width)
    for (const i of [0, 1, 2, 3, 6]) {
      const card = cards.nth(i)
      await checkDirectoryPlay(card)
      if (i === 0 || i === 3) await snapshot('directory-' + width + '-' + i)
    }
  }
  console.log('PASS featured, standard and narrow cards, count clearance and hit targets')
  for (const zoom of [1.5, 2, 1]) {
    await app.evaluate(
      ({ BrowserWindow }, zoom) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .webContents.setZoomFactor(zoom),
      zoom
    )
    await w.waitForFunction((zoom) => Math.abs(innerWidth * zoom - 690) < 3, zoom)
    await checkDirectoryPlay(first)
    await snapshot('directory-zoom-' + zoom)
  }
  await resize(1340)
  await first.locator('button').first().focus()
  await w.keyboard.press('Tab')
  assert.ok(await first.locator('.tile-play').evaluate((el) => el === document.activeElement))
  await w.keyboard.press('Enter')
  await waitQueue(63)
  assert.deepEqual(
    await queue(),
    Array.from({ length: 63 }, (_, i) => '样本 ' + (i + 1))
  )
  assert.equal(await cards.count(), 9)
  await cards.nth(1).click({ button: 'right' })
  await w.getByRole('menuitem', { name: '播放全部歌曲', exact: true }).click()
  await waitQueue(2)
  console.log('PASS keyboard and menu, 63 positions across 3 pages without opening details')
  await (await checkDirectoryPlay(cards.nth(2))).click()
  await w.getByText('正在读取目录歌曲…', { exact: true }).waitFor()
  await (await checkDirectoryPlay(first)).click()
  await waitQueue(63)
  await app.evaluate(() => globalThis.releaseChart())
  await (await checkDirectoryPlay(cards.nth(4))).click()
  await w.getByText('未能完整读取目录，请稍后重试', { exact: true }).waitFor()
  await (await checkDirectoryPlay(cards.nth(5))).click()
  await w.getByText('这个目录没有可播放的歌曲', { exact: true }).waitFor()
  assert.equal((await queue()).length, 63)
  assert.deepEqual(errors, [])
  console.log('PASS out-of-order replies, empty and rejected directories keep the newer queue')
  await (await checkDirectoryPlay(cards.nth(6))).click()
  await waitQueue(1)
  await w.getByText('已跳过 60 首不可用歌曲', { exact: true }).waitFor()
  assert.deepEqual(await queue(), ['样本 63'])
  await (await checkDirectoryPlay(cards.nth(7))).click()
  await w.getByText('这个目录没有可播放的歌曲', { exact: true }).waitFor()
  assert.deepEqual(await queue(), ['样本 63'])
  assert.deepEqual(errors, [])
  console.log('PASS two unavailable pages, visible skip count and fully unavailable directory')
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en' } }))
  await (await checkDirectoryPlay(cards.nth(8))).click()
  await w.getByText('Skipped 1 unavailable track', { exact: true }).waitFor()
  assert.deepEqual(await queue(), ['样本 1'])
  await (await checkDirectoryPlay(cards.nth(7))).click()
  await w.getByText('No playable songs in this directory', { exact: true }).waitFor()
  assert.deepEqual(await queue(), ['样本 1'])
  assert.deepEqual(errors, [])
  console.log('PASS English skip count and unavailable message')
} finally {
  await app?.close()
  profile.remove()
}
