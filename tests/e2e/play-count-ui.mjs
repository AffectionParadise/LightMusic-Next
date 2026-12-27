import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), 'lightmusic-plays-'))
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const samples = [123456789, 0, undefined, 9087, 1, 23500, 9834567, 1850000000, 789045, 705]
const names = [
  '晚风来信',
  '秋日回声',
  '溪流',
  '云的另一边',
  '星河入梦',
  '潮汐',
  '在路上',
  '岛屿与远方 · 日落特别现场版（Live Session 2026）',
  '春日序曲',
  '山海之间'
]
const tracks = names.map((title, i) => ({
  id: String(i).repeat(64),
  title,
  artist: ['林间来信', '北屿', '山川乐队'][i % 3],
  album: '时光漫游',
  source: 'NC',
  format: 'NC',
  duration: 163 + 17 * i,
  remote: { id: 800 + i, playCount: samples[i] }
}))
const queue = tracks.map(({ id }, i) => ({ id, key: 'entry-' + i }))
const ids = tracks.map((t) => t.id)
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids }
    ],
    queue,
    current: queue[0].key,
    prefs: { autoResume: false, reduce: true, hotSearch: false, suggest: false, followOS: false }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const w = await app.firstWindow()
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
w.setDefaultTimeout(6500)
const $ = (s) => w.locator(s)
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const size = async (width, height) => {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith('#main'))
        .setContentSize(...size)
    },
    [width, height]
  )
  await w.waitForFunction((width) => Math.abs(window.innerWidth - width) < 8, width)
}
const patch = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
const videoLayout = () =>
  $('.video-card').first().evaluate((card) => {
    const grid = getComputedStyle(card.parentElement)
    const origin = card.getBoundingClientRect()
    const box = (el) => {
      const r = el.getBoundingClientRect()
      return [r.x - origin.x, r.y - origin.y, r.width, r.height].map(Math.round)
    }
    const poster = card.querySelector('.video-poster')
    return {
      columns: grid.gridTemplateColumns,
      gap: grid.gap,
      radius: getComputedStyle(poster).borderRadius,
      overlay: poster.textContent,
      layout: [...card.querySelectorAll('.video-poster,.cover-stats,.song strong,.song > span')].map(box),
      actions: [...card.querySelectorAll('.video-actions button')].map((button) => [
        button.querySelector('[data-icon]').dataset.icon,
        ...box(button)
      ])
    }
  })
const check = async (name, scope) => {
  await w.mouse.move(30, 30)
  const counts = $(scope + ' .play-count')
  await counts.first().waitFor()
  assert.deepEqual(
    await counts.evaluateAll((nodes) =>
      nodes.flatMap((el) => {
        const r = el.getBoundingClientRect()
        const p = el.parentElement.getBoundingClientRect()
        return !el.querySelector('svg') ||
          !el.getAttribute('aria-label') ||
          !r.width ||
          r.left < p.left - 1 ||
          r.right > p.right + 1 ||
          r.bottom > p.bottom + 1 ||
          r.top < p.top - 1
          ? [el.outerHTML]
          : []
      })
    ),
    [],
    name
  )
  if (shots) {
    await w.waitForTimeout(330)
    await w.screenshot({ path: join(shots, name + '.png') })
  }
  console.log(name, await counts.first().textContent())
}
try {
  await $('main').waitFor()
  const images = [
    'abstractLandscape',
    'autumn',
    'brook',
    'spring',
    'night',
    'deepSea',
    'pinkParadise',
    'day',
    'coniferousForest',
    'luming'
  ].map((n) => readFileSync('resources/theme/images/' + n + '.jpg').toString('base64'))
  await app.evaluate(
    (_, { images, tracks }) => {
      const image = (i) => 'https://p1.music.126.net/' + i + '.jpg'
      const items = tracks.map(({ title, artist, duration, remote }, i) => ({
        ...remote,
        name: title,
        artistName: artist,
        creator: { nickname: artist },
        coverImgUrl: image(i),
        cover: image(i),
        duration: duration * 1000,
        trackCount: 24 + i,
        artists: [{ id: 50 + i, name: artist }],
        album: { id: 10, name: '时光漫游', picUrl: image(i) }
      }))
      let kgDetails = 0
      globalThis.fetch = async (input) => {
        const u = new URL(input.url || input)
        if (u.hostname === 'p1.music.126.net')
          return new Response(Buffer.from(images[Number(u.pathname.slice(1, -4))], 'base64'), {
            headers: { 'content-type': 'image/jpeg' }
          })
        const ok = (data) => Response.json({ code: 200, ...data })
        if (u.pathname === '/v1/search/special')
          return Response.json({
            status: 1,
            data: {
              total: 2,
              lists: [
                { specialid: 800, specialname: '落日', play_count: '182447', total_play_count: '40713603' },
                { specialid: 801, specialname: '清晨', play_count: '72', total_play_count: '0' }
              ]
            }
          })
        if (u.pathname === '/api/v3/special/info')
          return Response.json({
            status: 1,
            data: { specialid: 800, specialname: '落日', playcount: ++kgDetails === 1 ? 40668792 : 40714001 }
          })
        if (u.pathname === '/api/v3/special/song')
          return Response.json({
            status: 1,
            data: { total: 1, info: [{ album_audio_id: 99, filename: '明月 - 落日', duration: 180 }] }
          })
        if (u.pathname.endsWith('/djradio/toplist'))
          return ok({ toplist: [{ id: 800, name: '电台', playCount: 71056456 }] })
        if (u.pathname.endsWith('/djradio/v2/get')) return ok({ data: { id: 800, name: '电台', playCount: 0 } })
        if (u.pathname === '/api/toplist/detail') return ok({ list: items })
        if (u.pathname === '/api/mv/first') return ok({ data: items })
        if (u.pathname === '/eapi/cloudsearch/pc') return ok({ result: { mvs: items } })
        if (u.pathname.endsWith('/playlist/catalogue')) return ok({ sub: [{ name: '轻音乐' }] })
        if (u.pathname.endsWith('/playlist/list')) return ok({ playlists: items })
        if (u.pathname === '/api/v3/song/detail') return ok({ songs: items })
        if (u.pathname.endsWith('/playlist/detail'))
          return ok({ playlist: { ...items[0], tracks: items, trackCount: items.length, tags: ['民谣', '旅行'] } })
        return new Response('', { status: 404 })
      }
    },
    { images, tracks }
  )
  await size(1180, 760)
  const filter = $('.content .filter input').first()
  await filter.fill('溪流')
  await w.waitForFunction(() => document.querySelectorAll('.track.item').length === 1)
  assert.equal(await $('.track-numbers .play-count, .titles .track-numbers span').count(), 0)
  await filter.fill('')
  await click('我的收藏')
  await check('library', '.track.item')
  assert.equal(await $('.track.item .play-count').first().textContent(), '1.2亿')
  assert.equal(await $('.track-badges .play-count').count(), 0)
  await patch({ showSongPlays: false })
  await w.waitForFunction(() => !document.querySelector('.track.item .play-count, .titles[data-plays]'))
  await patch({ showSongPlays: true })
  await w.waitForFunction(() => document.querySelector('.track.item .play-count')?.textContent === '1.2亿')
  console.log('PASS play count visibility and restoration without reloading')
  const column = await $('.titles .track-numbers span, .track-numbers .play-count').evaluateAll((nodes) =>
    nodes.map((el) => el.getBoundingClientRect().left)
  )
  assert.ok(
    column.length > 1 && Math.max(...column) - Math.min(...column) < 1,
    'play count column alignment'
  )
  await $('footer .queue-trigger').click()
  await check('queue', '.queue-panel')
  await w.keyboard.press('Escape')
  await $('footer .track-more').click()
  await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).click()
  await check('info', '.info-record')
  assert.equal(await $('.info-record .play-count').textContent(), '123,456,789 次播放')
  await w.keyboard.press('Escape')
  await patch({ compact: true, theme: 'day' })
  await size(690, 490)
  await check('compact', '.track.item')
  await size(1180, 760)
  await patch({ compact: false })
  await click('推荐')
  await check('charts', '.featured-grid')
  const category = async (name) => {
    const btn = w.getByRole('button', { name, exact: true }).first()
    if (await btn.isVisible()) return btn.click()
    await click('更多分类')
    await w.getByRole('menuitemradio', { name, exact: true }).click()
  }
  await category('分类')
  await click('轻音乐')
  await check('covers', '.tiles')
  assert.equal(await $('.tile').nth(1).locator('.play-count').textContent(), '0')
  assert.equal(await $('.tile').nth(2).locator('.play-count').count(), 0)
  await $('.tile > button:first-child').first().click()
  await $('.playlist-summary[aria-busy="false"]').waitFor()
  assert.equal(await $('.playlist-summary .play-count').textContent(), '123,456,789 次播放')
  for (const language of ['en', 'zh']) {
    await patch({ language })
    const label = language === 'en' ? '123,456,789 plays' : '123,456,789 次播放'
    await $('.playlist-summary .play-count').filter({ hasText: label }).waitFor()
    const overflow = await $('.catalogue-scroll').evaluate((scroll) => {
      const previous = scroll.style.width
      scroll.style.width = '246px'
      const layout = ['.playlist-data', '.playlist-meta', '.play-count.exact'].map((selector) => {
        const el = scroll.querySelector(selector)
        return [selector, el.scrollWidth - el.clientWidth]
      })
      scroll.style.width = previous
      return layout.filter(([, excess]) => excess > 1)
    })
    assert.deepEqual(overflow, [], 'exact play count in a narrow detail, ' + language)
  }
  await check('detail', '.song-stats')
  const edges = await $('.song-stats').evaluateAll((nodes) =>
    nodes.map((el) => el.getBoundingClientRect().left)
  )
  assert.ok(Math.max(...edges) - Math.min(...edges) < 1, 'metadata alignment with missing counts')
  await size(690, 490)
  await $('.catalogue-scroll').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await check('narrow', '.song-stats')
  await click('返回')
  await category('新 MV')
  await check('video-small', '.video-poster')
  const narrowVideos = await videoLayout()
  await size(1180, 760)
  await check('mv', '.video-poster')
  const recommended = await videoLayout()
  const captions = $('.video-card .song').first()
  assert.equal(await captions.locator('strong').first().evaluate((el) => getComputedStyle(el).cursor), 'pointer')
  assert.ok(await captions.locator('span, .credit').evaluateAll((nodes) =>
    nodes.every((el) => getComputedStyle(el).cursor !== 'text')
  ))
  await patch({ language: 'en' })
  await w.waitForFunction(
    () => document.querySelector('.video-poster .play-count')?.textContent === '123.5M'
  )
  assert.equal(await $('.video-poster .play-count').first().getAttribute('aria-label'), '123,456,789 views')
  assert.equal(await $('.video-poster').nth(4).locator('.play-count').getAttribute('data-tip'), '1 view')
  await check('videos', '.video-poster')
  await patch({ language: 'zh' })
  await $('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('playlist')
  await w.getByLabel('搜索音源', { exact: true }).selectOption('KG')
  const search = $('.search-field input').first()
  await search.fill('黄昏')
  await search.press('Enter')
  const card = $('.tile').filter({ hasText: '落日' }).first()
  const reading = () => card.locator('.play-count').getAttribute('aria-label')
  assert.equal(await reading(), '40,713,603 次播放')
  await card.locator('button').first().click()
  await $('.playlist-summary[aria-busy=false]').waitFor()
  assert.equal(await $('.playlist-summary .play-count').textContent(), '40,668,792 次播放')
  await click('返回')
  assert.equal(await reading(), '40,668,792 次播放')
  await card.locator('button').first().click()
  await $('.playlist-summary[aria-busy=false]').waitFor()
  await w.locator('[data-tip*="刷新歌单资料"]').click()
  await $('.playlist-summary .play-count').filter({ hasText: '40,714,001' }).waitFor()
  await click('返回')
  assert.equal(await reading(), '40,714,001 次播放')
  assert.equal(await $('.tile').filter({ hasText: '清晨' }).locator('.play-count').textContent(), '0')
  const cached = await w.evaluate(async () => {
    const api = window.light
    await api.discover('hotRadio', '', 1, 'NC')
    const radio = await api.radioInfo('NC', '800')
    const kg = await api.discover('playlist', '黄昏', 1, 'KG')
    const nc = await api.playlistInfo('NC', '800')
    return [radio.plays, radio.item.plays, kg.items[0].plays, nc.plays]
  })
  assert.deepEqual(cached, [71056456, 71056456, 40714001, 123456789])
  console.log('PASS KuGou search, detail, back, refresh, cached results and same-ID isolation')
  await search.fill('')
  await w.getByLabel('搜索类型', { exact: true }).selectOption('mv')
  await w.getByLabel('搜索音源', { exact: true }).selectOption('NC')
  await search.fill('晚风')
  await search.press('Enter')
  await check('mv-search', '.search-page .video-poster')
  assert.deepEqual(await videoLayout(), recommended, 'MV cards in search and recommendations')
  await size(690, 490)
  await check('mv-search-small', '.search-page .video-poster')
  assert.deepEqual(await videoLayout(), narrowVideos, 'MV cards in a narrow window')
  await size(1180, 760)
  const video = $('.search-page .video-card').first()
  const more = video.locator('.resource-more')
  assert.match(await video.locator('strong').getAttribute('data-tip'), /网易云/)
  assert.equal(await more.evaluate((el) => getComputedStyle(el).opacity), '0')
  await video.hover()
  await w.waitForFunction(() =>
    [...document.querySelectorAll('.video-card:first-child .video-actions button')].every(
      (el) => getComputedStyle(el).opacity === '1'
    )
  )
  if (shots) await w.screenshot({ path: join(shots, 'mv-search-hover.png') })
  await more.click()
  await video.locator('.resource-more[aria-expanded="true"]').waitFor()
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => document.activeElement?.matches('.video-actions .resource-more'))
  await video.locator('.save-resource').click()
  await video.locator('.save-resource[aria-pressed="true"]').waitFor()
  await video.locator('.save-resource').click()
  await video.locator('.save-resource[aria-pressed="false"]').waitFor()
  const id = await video.getAttribute('data-result-id')
  await video.getByRole('button', { name: '追加到队尾', exact: true }).click()
  await w.waitForFunction(async (id) => (await window.light.initial()).queue.at(-1)?.id === id, id)
  console.log('PASS shared MV layout, hover, menu focus, favorite and queue actions in search')
  assert.deepEqual(errors, [])
} catch (e) {
  console.error(errors, (await $('body').innerText()).slice(0, 500))
  if (shots) await w.screenshot({ path: join(shots, 'error.png') })
  throw e
} finally {
  await app.close()
}
