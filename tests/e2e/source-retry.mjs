import { _electron as electron } from 'playwright'
import { recommendationTab } from './recommendation-tab.mjs'
import { completedDownload } from './completed-download.mjs'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { sample } from '../helpers/hls-sample.mjs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 来源重试 ')) }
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
      globalThis.partRequests = []
      let albumLoads = 0
      let searchFailed = true,
        rankFailed = true
      const song = (id) => ({ id, name: '歌曲 ' + id, artists: [{ name: '演唱者' }], duration: 180000 })
      const denied = () => new Response(null, { status: 503 })
      globalThis.fetch = async (input) => {
        const u = new URL(input)
        if (u.hostname === 'api.bilibili.com' && u.pathname.endsWith('/nav'))
          return Response.json({
            data: {
              wbi_img: {
                img_url: 'https://i0.hdslb.com/bfs/wbi/' + 'a'.repeat(32) + '.png',
                sub_url: 'https://i0.hdslb.com/bfs/wbi/' + 'b'.repeat(32) + '.png'
              }
            }
          })
        if (u.hostname === 'api.bilibili.com' && u.pathname === '/x/v2/reply/wbi/main' && u.searchParams.get('oid') === '314') {
          globalThis.partRequests.push('reply-314')
          return Response.json({ code: 0, data: { cursor: { all_count: 17, is_end: true }, replies: [] } })
        }
        if (u.hostname === 'api.bilibili.com' && u.pathname.endsWith('/view')) {
          globalThis.partRequests.push('view-' + u.searchParams.get('bvid'))
          return Response.json({
            code: 0,
            data: {
              aid: 314,
              bvid: 'BV11223344',
              cid: 543,
              pages: [
                { page: 1, cid: 543, part: '开头', duration: 10 },
                { page: 2, cid: 544, part: '结尾', duration: 6 }
              ],
              rights: { download: 1 }
            }
          })
        }
        if (u.hostname === 'api.bilibili.com' && u.pathname.endsWith('/playurl')) {
          const format = u.searchParams.get('fnval')
          globalThis.partRequests.push('play-' + u.searchParams.get('cid') + '-' + format)
          if (format === '16') return Response.json({ code: 0, data: { timelength: 6000 } })
          return Response.json({
            code: 0,
            data: {
              timelength: 6000,
              durl: [
                {
                  url: 'https://primary.bilivideo.com/part.mp4',
                  backup_url: ['https://backup.bilivideo.com/part.mp4']
                }
              ]
            }
          })
        }
        if (u.hostname === 'primary.bilivideo.com') {
          globalThis.partRequests.push('primary')
          return new Response(null, { status: 503 })
        }
        if (u.hostname === 'backup.bilivideo.com') {
          globalThis.partRequests.push('backup')
          const bytes = Buffer.from(encoded, 'base64')
          return new Response(bytes, {
            headers: { 'content-type': 'video/mp4', 'content-length': String(bytes.length) }
          })
        }
        if (u.hostname === 'api.bilibili.com') {
          if (u.pathname.endsWith('/song/upper'))
            return Response.json({
              code: 0,
              data: {
                pageCount: 1,
                data: [{ id: 551, uid: 823, uname: '音频作者', title: '作者新曲', duration: 93 }]
              }
            })
          if (u.pathname.endsWith('/arc/search'))
            return Response.json({
              code: 0,
              data: {
                list: {
                  vlist: [{ bvid: 'BV11223344', author: '音频作者', title: '分集测试', length: '00:31' }]
                },
                page: { count: 1 }
              }
            })
          if (u.pathname.endsWith('/pagelist'))
            return Response.json({
              code: 0,
              data: [
                { page: 1, cid: 543, part: '开头', duration: 10 },
                { page: 2, cid: 544, part: '结尾', duration: 6 }
              ]
            })
        }
        if (u.hostname === 'www.bilibili.com') {
          if (u.pathname.endsWith('song/of-menu')) return new Response(null, { status: 404 })
          if (u.pathname.endsWith('song/info'))
            return Response.json({
              code: 0,
              data: { id: 444, title: '测试音频', author: '演唱者', uid: 823, uname: '音频作者' }
            })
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
                {
                  ID: 77,
                  SongName: '恢复的结果',
                  SingerName: '测试',
                  FileHash: 'a'.repeat(32),
                  Duration: 60
                }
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
        if (u.hostname === 'interface.music.163.com' && u.pathname === '/eapi/cloudsearch/pc')
          return Response.json({ code: 200, result: { songs: [song(1), song(2)] } })
        if (u.hostname !== 'music.163.com') return denied()
        if (u.pathname.includes('v1/artist/list'))
          return Response.json({ code: 200, artists: [{ id: 810, name: '推荐歌手示例' }], more: false })
        if (u.pathname.includes('discovery/new/songs')) {
          const area = u.searchParams.get('areaId')
          return Response.json({ code: 200, data: [{ ...song(99), name: '推荐分类 ' + area }] })
        }
        if (u.pathname.includes('toplist'))
          return Response.json({ code: 200, list: [{ id: 3, name: '测试榜单' }] })
        if (u.pathname.includes('playlist/detail'))
          return Response.json({
            code: 200,
            playlist: { id: 3, tracks: [song(1)], trackIds: Array.from({ length: 31 }, (_, i) => ({ id: i + 1 })) }
          })
        if (u.pathname.includes('song/detail'))
          return Response.json({
            code: 200,
            songs: JSON.parse(u.searchParams.get('c'))
              .reverse()
              .map((t) => ({
                ...song(t.id),
                sq: Number(t.id) === 1 ? { br: 970000 } : null,
                h: { br: 320000 },
                al: { name: '专辑', picUrl: 'https://p1.music.126.net/' + t.id + '.jpg' }
              }))
          })
        return denied()
      }
    },
    [folder, clip.toString('base64')]
  )
  await w.evaluate(() => window.light.send({ type: 'chooseVideoFolder' }))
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
  await w.locator('.track.item [data-quality="sq"] img:visible').waitFor()
  await w.locator('.track.item [data-quality="hq"] img:visible').waitFor()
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
  await tracks.first().locator('[data-quality="sq"] img:visible').waitFor()
  const subtitle = await tracks.first().locator('.track-credits.artists').innerText()
  assert.match(subtitle, /演唱者/)
  assert.doesNotMatch(subtitle, /网易云|^\s*·|·\s*$/)
  assert.equal(await tracks.first().locator('.track-mark[aria-label="网易云"]').count(), 1)
  assert((await tracks.nth(29).innerText()).includes('歌曲 30'))
  await w.locator('.catalogue-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await w.getByText('歌曲 31', { exact: true }).first().waitFor()
  assert.equal(await tracks.count(), 31)
  await w.locator('.catalogue-scroll .lazy-tail').waitFor({ state: 'detached' })
  await w.getByRole('button', { name: 'Back', exact: true }).click()
  await source.selectOption('NC')
  await w.locator('.browse-nav').getByText('新歌', { exact: true }).click()
  await w.getByText('推荐分类 0', { exact: true }).first().waitFor()
  const category = w.getByLabel('筛选推荐分类', { exact: true })
  await category.getByRole('button', { name: '欧美', exact: true }).click()
  await w.getByText('推荐分类 96', { exact: true }).first().waitFor()
  assert.equal(await category.locator('[aria-pressed=true]').innerText(), '欧美')
  await w.locator('.catalogue-scroll .lazy-tail').waitFor({ state: 'detached' })
  console.log('PASS Electron region selector and first-page reset')
  const sections = w.getByRole('navigation', { name: '推荐分类' })
  const artists = sections.getByRole('button', { name: '热门歌手', exact: true })
  if (await artists.count()) await artists.click()
  else {
    await sections.getByRole('button', { name: '更多分类' }).click()
    await w.getByRole('menuitemradio', { name: '热门歌手', exact: true }).click()
  }
  await w.getByText('推荐歌手示例', { exact: true }).first().waitFor()
  const more = category.getByRole('button', { name: '更多筛选' })
  await more.press('ArrowDown')
  const last = w.getByRole('menuitemradio', { name: '其他组合', exact: true })
  await last.waitFor()
  await w.keyboard.press('End')
  assert.ok(await last.evaluate((node) => node === document.activeElement))
  await w.keyboard.press('Enter')
  await category.getByRole('button', { name: '其他组合', pressed: true }).waitFor()
  const size = await w.evaluate(() => [innerWidth, innerHeight])
  const resize = async (value) => {
    await app.evaluate(
      ({ BrowserWindow }, dims) =>
        BrowserWindow.getAllWindows()
          .find((b) => b.webContents.getURL().endsWith('#main'))
          .setContentSize(...dims),
      value
    )
  }
  for (const [width, height] of [[730, 510], size]) {
    await resize([width, height])
    await w.waitForTimeout(380)
    for (const row of [sections, category]) {
      assert.equal(await row.locator('.choice-icon').count(), 1)
      assert.ok(await row.locator(':is([aria-current="page"],[aria-pressed="true"]) .choice-icon').isVisible())
      assert.ok(
        await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        'Overflow in ' + (await row.getAttribute('aria-label'))
      )
    }
    await category.getByRole('button', { name: '其他组合', pressed: true }).waitFor()
    await sections.getByRole('button', { name: '热门歌手', exact: true }).waitFor()
    if (process.env.LIGHTMUSIC_SHOTS) {
      mkdirSync(process.env.LIGHTMUSIC_SHOTS, { recursive: true })
      await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, 'filters-' + width + '.png') })
    }
  }
  console.log('PASS keyboard overflow and pinned choices across resizes')
  await source.selectOption('DT')
  await w.getByText('图册 1', { exact: true }).first().waitFor()
  const refreshDiscover = w.getByRole('button', { name: '刷新推荐', exact: true })
  assert.equal(await refreshDiscover.getAttribute('data-tip'), '刷新推荐')
  assert.ok(await refreshDiscover.locator('[data-icon="refreshDiscover"]').isVisible())
  await refreshDiscover.click()
  await w.getByText('图册 2', { exact: true }).first().waitFor()
  await w.locator('.tile>button').first().click()
  await w.waitForFunction(() => document.querySelector('.photo-grid img')?.naturalWidth === 1)
  assert(
    (await w.locator('.photo-grid img').first().getAttribute('src')).startsWith('light://art/gallery-')
  )
  await w.locator('.photo-grid button').first().click()
  const dialog = w.getByRole('dialog', { name: '查看图片' })
  // The fixture returns two photos per page. The next page may already be in view.
  await dialog.getByText(/^1 \/ [24]$/).waitFor()
  const prevPhoto = dialog.getByRole('button', { name: '上一张' })
  const nextPhoto = dialog.getByRole('button', { name: '下一张' })
  assert.ok(await prevPhoto.isDisabled())
  await nextPhoto.click()
  await dialog.getByText(/^2 \/ [24]$/).waitFor()
  await prevPhoto.click()
  await dialog.getByText(/^1 \/ [24]$/).waitFor()
  assert.ok(await prevPhoto.evaluate((el) => document.activeElement === el))
  await w.keyboard.press('ArrowRight')
  await dialog.getByText(/^2 \/ [24]$/).waitFor()
  await dialog.getByRole('button', { name: '放大图片' }).click()
  await dialog.getByText('125%').waitFor()
  await dialog.getByRole('button',{name:'向右旋转'}).click()
  assert.equal(await dialog.locator('img').evaluate(el=>el.style.rotate),'90deg')
  await w.keyboard.press('Home')
  await dialog.getByText(/^1 \/ [24]$/).waitFor()
  assert.equal(await dialog.locator('img').evaluate(el=>el.style.rotate),'0deg')
  await w.keyboard.press('End')
  await dialog.getByText(/^(2 \/ 2|4 \/ 4)$/).waitFor()
  assert.ok(await nextPhoto.isDisabled())
  assert.equal(await dialog.locator('input[type="number"]').count(), 0)
  await w.keyboard.press('Home')
  await dialog.getByText(/^1 \/ [24]$/).waitFor()
  const picture=join(env.LIGHTMUSIC_PROFILE,'saved-photo.png')
  await app.evaluate(({dialog},filePath)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath})},picture)
  await dialog.getByLabel('导出图片').click()
  await dialog.locator('[data-tip="图片已保存"]').waitFor()
  assert.equal(readFileSync(picture).subarray(1,4).toString(),'PNG')
  console.log('PASS photo rotation, reset, first and last via keyboard, PNG export')
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await w.locator('.catalogue-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await w.locator('.photo-grid img[alt="图 3"]').waitFor()
  await w.locator('.photo-grid img[alt="图 4"]').waitFor()
  assert.equal(await w.locator('.photo-grid img').count(), 4)
  await w.locator('.catalogue-scroll .lazy-tail').waitFor({ state: 'detached' })
  await w.getByRole('button', { name: 'Back', exact: true }).click()
  await w.getByText('图册 2', { exact: true }).first().waitFor()
  console.log('PASS explicit refresh bypasses cache, gallery proxy, zoom, keyboard, cursor and back')
  await source.selectOption('BI')
  await recommendationTab(w, '推荐歌单')
  await w.getByText('公开歌单', { exact: true }).first().waitFor()
  await w.locator('.tile>button').first().click()
  await w.locator('.resource-song').first().getByText('榜单节选', { exact: true }).waitFor()
  await w.locator('.resource-song').first().getByRole('img', { name: '哔哩哔哩', exact: true }).waitFor()
  console.log('PASS chart excerpt label and original source on playlist rows')
  await w.locator('[data-tip*="查看作者 · 音频作者"]').first().click()
  await w.getByText('作者新曲', { exact: true }).first().waitFor()
  await w.locator('.profile-tabs').getByText('视频', { exact: true }).click()
  await w.getByText('分集测试', { exact: true }).first().waitFor()
  const videoCard = w.locator('.video-card').first()
  await w.bringToFront()
  await videoCard.locator('.video-poster').focus()
  await videoCard.hover()
  await videoCard.locator('.resource-more').click()
  await w.locator('.popup-menu .comment-count').filter({ hasText: /^17$/ }).waitFor()
  await w.getByRole('menuitem', { name: '视频分集', exact: true }).click()
  await w.getByText('P2 · 结尾', { exact: true }).first().waitFor()
  assert.equal(await w.locator('.resource-song').count(), 2)
  const second = w.locator('.video-card').filter({ hasText: 'P2 · 结尾' })
  await second.locator('.video-poster').focus()
  await second.hover()
  await second.locator('.resource-more').click()
  await w.locator('.popup-menu .comment-count').filter({ hasText: /^17$/ }).waitFor()
  await w.getByRole('menuitem', { name: '下载视频', exact: true }).click()
  const videoJob = await completedDownload(w)
  assert.ok(videoJob.fileName, 'Completed video must expose its file name')
  assert.equal(videoJob.bytes, clip.length)
  assert.equal(videoJob.total, clip.length)
  assert.equal(videoJob.kind, 'video')
  assert.equal(videoJob.title, 'P2 · 结尾')
  // Both menus share the video comment count. Download must independently
  // check part identity and rights before requesting the selected CID.
  assert.deepEqual(await app.evaluate(() => globalThis.partRequests), [
    'view-BV11223344',
    'reply-314',
    'view-BV11223344', // Resolve the part list with the matching video identity.
    'view-BV11223344', // Revalidate the requested CID for DASH and for MP4 fallback.
    'play-544-16',
    'view-BV11223344',
    'play-544-1',
    'primary',
    'backup'
  ])
  assert(readFileSync(join(folder, videoJob.fileName)).equals(clip))
  await w.keyboard.press('Escape')
  await w.getByRole('button', { name: 'Back', exact: true }).click()
  await w.getByText('分集测试', { exact: true }).first().waitFor()
  console.log('PASS audio author, creator videos, parts and back')
  await app.evaluate(() => {
    globalThis.fetch = async () => {
      throw Error('offline')
    }
  })
  await w.evaluate((id) => window.light.send({ type: 'playDownload', id }), videoJob.id)
  await w.waitForFunction(
    () => {
      const v = document.querySelector('video')
      return v?.videoWidth === 320 && v.videoHeight === 192 && v.currentTime > 0.35
    },
    null,
    { timeout: 12000 }
  )
  console.log('PASS second part, 503 mirror recovery, exact MP4 bytes and offline video decode')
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
