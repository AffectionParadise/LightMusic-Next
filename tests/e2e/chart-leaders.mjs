import { watchHover } from '../helpers/hover-return.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { pathToFileURL } from 'node:url'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'
import { recommendationTab } from './recommendation-tab.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-chart-leaders-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const scale = process.env.LIGHTMUSIC_TEST_SCALE || '1'
let app
try {
  const startup = join(profile.path, 'startup.mjs')
  const modules = ['tests/helpers/directory-audio.mjs', 'out/main/index.js']
  writeFileSync(startup, modules.map(file => 'import ' + JSON.stringify(pathToFileURL(resolve(file)).href)).join('\n'))
  app = await electron.launch({
    args: [startup, '--mute-audio', '--force-device-scale-factor=' + scale],
    env
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.locator('main').waitFor()
  await app.evaluate(
    (_, images) => {
      const art = (i) => 'https://p1.music.126.net/' + i + '.jpg'
      const tracks = ['长夏的回声', '微光', '候鸟 · ' + '回到熟悉的海岸'.repeat(8), '钟楼', '雨后的路'].map(
        (name, i) => ({
          id: 101 + i,
          name,
          ar: [{ name: ['山海乐队', '林深', '远方与岛屿'][i] || '演示歌手' }],
          al: { name: '沿岸', id: 220 + i, picUrl: art(i + 1) },
          dt: 213000 + 17000 * i
        })
      )
      const calls = (globalThis.chartCalls = {})
      globalThis.fetch = async (input) => {
        const u = new URL(input.url || input)
        const ok = (data) => Response.json({ code: 200, ...data })
        if (u.hostname === 'p1.music.126.net') {
          const image = images[Number(u.pathname.match(/\d+/)?.[0]) % images.length] || images[0]
          return new Response(Buffer.from(image, 'base64'), { headers: { 'content-type': 'image/jpeg' } })
        }
        if (u.pathname === '/api/toplist/detail')
          return ok({
            list: ['飙升榜', '新歌榜', '原创榜', '独立音乐榜', '民谣榜', '摇滚榜', '流行榜', '电音榜'].map(
              (name, i) => ({
                id: i + 1,
                name,
                tracks: i < 3 ? [{ first: '只供参考的摘要' }] : [],
                coverImgUrl: art(i),
                trackCount: 5,
                updateFrequency: '官方榜 · 每天更新',
                playCount: 6550000000
              })
            )
          })
        if (u.pathname === '/api/toplist/detail/v2') return ok({ data: [] })
        if (u.pathname === '/api/v3/song/detail') return ok({ songs: tracks })
        if (u.pathname === '/api/v6/playlist/detail') {
          const id = u.searchParams.get('id')
          calls[id] = (calls[id] || 0) + 1
          if (id === '2' && !globalThis.chartRecovered) throw Error('offline')
          if (id === '3' && calls[id] === 2)
            await new Promise((resolve) => {
              globalThis.releaseChart = resolve
            })
          const list = id === '2' ? tracks.slice(0, 2) : id === '3' && calls[id] >= 3 ? [] : tracks
          const trackIds =
            id === '3' && list.length ? [{ id: 101 }, { id: 999 }, { id: 102 }, { id: 103 }] : undefined
          return ok({ playlist: { id, tracks: list, trackIds } })
        }
        if (u.pathname.endsWith('/toplist/all_period'))
          return Response.json({
            code: 0,
            data: { list: { 2025: [10, 11, 12].map((ID) => ({ ID, publish_time: 1754000000 - ID })) } }
          })
        if (u.pathname.endsWith('/toplist/detail')) return Response.json({ code: 0, data: {} })
        if (u.pathname.endsWith('/toplist/music_list'))
          return Response.json({
            code: 0,
            data: {
              list: [1, 3, 4].map((rank) => ({
                rank,
                music_id: 'MA' + rank,
                music_title: '乐曲 ' + rank,
                singer: '歌手 ' + rank,
                mv_bvid: rank === 1 ? 'BV1234567' : undefined,
                creation_bvid: rank === 1 ? 'BV7654321' : undefined
              }))
            }
          })
        if (u.pathname.includes('/mobileservice/api/v5/rank/rec_rank_list')) {
          const names = [
            'TOP500',
            '内地榜 · 年度热门单曲与音乐人精选特别推荐',
            '青少年专属飙升榜',
            '飙升榜',
            '新歌榜',
            '国韵音乐榜',
            '原创榜',
            '网络热歌榜',
            '民谣榜',
            '摇滚榜'
          ]
          return Response.json({
            status: 1,
            data: {
              list: names.map((rankname, i) => ({
                rankid: String(800 + i),
                rankname,
                update_frequency:
                  i === 1 ? '每周五更新 · 收录本周内地热门新歌与高人气原创音乐作品' : '每天',
                imgurl: '',
                is_publish: 1
              }))
            }
          })
        }
        return new Response('', { status: 404 })
      }
    },
    ['starrySunset', 'autumn', 'brook', 'deepSea'].map((file) =>
      readFileSync('resources/theme/images/' + file + '.jpg').toString('base64')
    )
  )
  const snapshot = async (name) => {
    if (!shots) return
    await w.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
          .map((a) => a.finished.catch(() => {}))
      )
    )
    const image = await app.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
      return (await win.webContents.capturePage()).toPNG().toString('base64')
    })
    writeFileSync(join(shots, name + '-' + scale + '.png'), Buffer.from(image, 'base64'))
  }
  const resize = async (width, zoom = 1) => {
    await app.evaluate(
      ({ BrowserWindow }, { width, zoom }) => {
        const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
        win.setContentSize(width, 780)
        win.webContents.setZoomFactor(zoom)
      },
      { width, zoom }
    )
    await w.waitForFunction((width) => Math.abs(innerWidth - width) < 3, width / zoom)
  }
  const prefs = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const cards = w.locator('.discover-page .tile')
  const trigger = (i) => cards.nth(i).locator('.chart-preview-link')
  const dialog = w.locator('.popup-layer:not([inert]) .chart-leaders')
  const list = dialog.locator('li')
  const rows = w.locator('.catalogue-scroll .song-results .resource-song')
  const ranks = (items) => items.evaluateAll((rows) => rows.map((row) => row.dataset.leader || '-'))
  const close = async () => {
    await w.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  }
  const queue = () =>
    w.evaluate(async () => {
      const s = await window.light.initial()
      return s.queue.map((entry) => s.tracks[entry.id].title)
    })
  await resize(1280)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const select = (key) => w.getByLabel('推荐音源', { exact: true }).selectOption(key)
  await select('NC')
  await recommendationTab(w, '榜单')
  await cards.first().filter({ hasText: '飙升榜' }).waitFor()
  await cards.nth(7).waitFor()
  const targets = async () => {
    assert.equal(await cards.locator('.chart-preview-link').count(), 3)
    const bad = await cards.evaluateAll((tiles) =>
      tiles
        .filter((card, i) => {
          const link = card.querySelector('.chart-preview-link')
          if (i >= 3) return !!link
          if (!link || !card.classList.contains('chart-feature') || link.scrollWidth > link.clientWidth + 1)
            return true
          const a = link.getBoundingClientRect()
          const rect = card.getBoundingClientRect()
          return (
            a.width < 74 ||
            a.height < 32 ||
            a.left < rect.left - 1 ||
            a.right > rect.right + 1 ||
            a.bottom > rect.bottom + 1 ||
            [...card.querySelectorAll('img, strong, small, .tile-play, .play-count, .resource-more')].some(
              (el) => {
                const b = el.getBoundingClientRect()
                return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
              }
            )
          )
        })
        .map((el) => el.innerText)
    )
    assert.deepEqual(bad, [])
  }
  await w.mouse.move(10, 10)
  await snapshot('charts')
  await targets()
  const entry = trigger(0)
  // Focus returns to Top 3 on close, even if the pointer is over a different card.
  const cardState = () =>
    cards.first().evaluate(async (card) => {
      await Promise.allSettled(
        card
          .getAnimations({ subtree: true })
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished)
      )
      const style = (selector) => getComputedStyle(card.querySelector(selector))
      return {
        cover: style('.tile-art img').transform,
        play: style('.tile-play').pointerEvents,
        actions: [...card.querySelectorAll(':scope > .btn')].map((el) => getComputedStyle(el).opacity),
        fill: style('.chart-preview-link').backgroundColor,
        icon: style('.chart-preview-link .control-icon').translate
      }
    })
  const idle = await cardState()
  assert.equal(idle.cover, 'none')
  assert.equal(idle.play, 'none')
  assert.deepEqual(idle.actions, ['0', '0', '0'])
  const verifyInk = async () => {
    const state = await entry.evaluate(async (button) => {
      await Promise.allSettled(
        button.getAnimations({ subtree: true }).map((animation) => animation.finished)
      )
      const style = getComputedStyle(button)
      const icon = getComputedStyle(button.querySelector('.control-icon'))
      const r = button.getBoundingClientRect()
      return {
        hit: button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)),
        ink: style.color,
        icon: icon.color,
        background: style.backgroundColor,
        width: button.clientWidth,
        height: button.clientHeight
      }
    })
    assert.ok(state.hit)
    assert.equal(state.ink, state.icon)
    const rgb = (value) => value.match(/[\d.]+/g).map(Number)
    const luminance = (channels) =>
      channels.slice(0, 3).reduce((sum, n, i) => {
        const c = n / 255
        return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
      }, 0)
    const bg = rgb(state.background)
    // Even composited against black, the light chip needs readable text.
    assert.ok(
      (luminance(bg.map((v) => v * (bg[3] ?? 1))) + 0.05) / (luminance(rgb(state.ink)) + 0.05) >= 4.5,
      JSON.stringify(state)
    )
    return [state.width, state.height]
  }
  const rest = await verifyInk()
  await entry.hover()
  assert.deepEqual(await verifyInk(), rest)
  const hovered = await cardState()
  assert.notEqual(hovered.cover, idle.cover)
  assert.equal(hovered.play, 'auto')
  assert.deepEqual(hovered.actions, ['1', '1', '1'])
  await snapshot('charts-hover')
  await w.mouse.down()
  assert.deepEqual(await verifyInk(), rest)
  await w.mouse.move(10, 10)
  await w.mouse.up()
  assert.deepEqual(await cardState(), idle)
  assert.deepEqual(await app.evaluate(() => globalThis.chartCalls), {})
  await trigger(0).press('Enter')
  await list.nth(2).waitFor()
  assert.deepEqual(await ranks(list), ['1', '2', '3'])
  assert.deepEqual(await queue(), [])
  await snapshot('top3')
  const play = list.first().locator('.leader-play')
  const playExit = await watchHover(play, { part: '.leader-art .control-icon', properties: ['opacity'] })
  await play.press('ArrowDown')
  await list.nth(1).locator('.leader-play:focus-visible').waitFor()
  await playExit({ stationary: true })
  await w.keyboard.press('ArrowUp')
  await playExit()
  await w.keyboard.press('ArrowDown')
  await w.keyboard.press('End')
  assert.ok(
    await list
      .nth(2)
      .locator('.leader-play')
      .evaluate((el) => el === document.activeElement)
  )
  await close()
  assert.ok(await entry.evaluate((el) => el.matches(':focus-visible')))
  assert.deepEqual(await cardState(), hovered)
  await w.mouse.move(20, 20)
  assert.deepEqual(await cardState(), idle)

  await entry.click()
  await list.nth(2).waitFor()
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await trigger(1).hover()
  assert.ok(await entry.evaluate((el) => el === document.activeElement))
  assert.deepEqual(await cardState(), idle)
  await entry.hover()
  assert.deepEqual(await cardState(), hovered)
  await w.mouse.move(10, 10)
  assert.deepEqual(await cardState(), idle)
  console.log('PASS pointer exit resets the cover and actions after cancel, Escape and mouse dismissal')
  await cards.nth(1).click({ button: 'right' })
  await w.getByRole('menuitem', { name: '查看榜单前三名' }).click()
  await dialog.getByText('重试').waitFor()
  assert.doesNotMatch(await dialog.innerText(), /只供参考/)
  assert.equal(await dialog.locator('.leader-play').count(), 0)
  await app.evaluate(() => {
    globalThis.chartRecovered = true
  })
  await dialog.getByText('重试').click()
  await list.nth(1).waitFor()
  assert.equal(await list.count(), 2)
  await close()
  await trigger(2).click()
  await list.nth(1).waitFor()
  assert.deepEqual(await ranks(list), ['1', '3'])
  await dialog.getByText('第 2 名暂缺详情').waitFor()
  await dialog.getByText('播放 2 首').waitFor()
  await snapshot('missing')
  console.log('PASS on-demand preview, no autoplay, keyboard, menu, short chart and missing position')
  await dialog.getByText('重新获取').click()
  await dialog.getByRole('status', { name: '正在读取榜单…' }).waitFor()
  assert.equal(await dialog.locator('.leaders-loading > div').count(), 3)
  await close()
  await trigger(2).click()
  await dialog.getByText('暂无前三名信息').waitFor()
  await app.evaluate(() => globalThis.releaseChart())
  assert.equal(await list.count(), 0)
  await close()
  console.log('PASS retry, cancellation, late reply and empty chart')
  await trigger(0).click()
  await list.nth(2).waitFor()
  await dialog.getByText('查看完整榜单').click()
  await rows.nth(4).waitFor()
  assert.deepEqual(await ranks(rows), ['1', '2', '3', '-', '-'])
  assert.equal(await app.evaluate(() => globalThis.chartCalls[1]), 1)

  await w.getByRole('button', { name: '返回', exact: true }).first().click()
  await trigger(0).waitFor()
  await resize(1640)
  await snapshot('charts-wide')
  await targets()
  for (const factor of [1, 1.25, 1.5, 1.75, 2]) {
    await resize(1050, factor)
    await targets()
  }
  await resize(1040, 1.75)
  await trigger(0).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await snapshot('charts-small')
  await prefs({ theme: 'day', reduce: true, language: 'en' })
  await w.locator('main.light.reduce').waitFor()
  await trigger(0).filter({ hasText: 'Top 3' }).waitFor()
  await trigger(0).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await targets()
  await snapshot('charts-en')
  await w.mouse.move(10, 10)
  const compact = await cardState()
  await trigger(0).click()
  await list.nth(2).waitFor()
  await dialog.getByRole('button', { name: 'Full chart' }).waitFor()
  assert.ok(
    await dialog.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return (
        el.scrollWidth <= el.clientWidth + 1 &&
        r.top >= 0 &&
        r.left >= 0 &&
        r.bottom <= innerHeight + 1 &&
        r.right <= innerWidth + 1
      )
    })
  )
  await w.mouse.click(10, 80)
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await entry.evaluate((el) => el === document.activeElement))
  assert.deepEqual(await cardState(), compact)
  await resize(1280)
  await w.emulateMedia({ forcedColors: 'active' })
  await entry.press('Enter')
  await list.nth(2).waitFor()
  await close()
  await w.emulateMedia({ forcedColors: 'none' })
  await prefs({ language: 'zh', reduce: false })
  console.log(
    'PASS NetEase, focus return, menu, retry, gaps, late replies, full chart, EN and 5 zoom levels'
  )
  // Use the generated local test tone with the duration of the chart entry.
  const track = await w.evaluate(async () =>
    Object.values((await window.light.initial()).tracks).find((t) => t.title === '长夏的回声')
  )
  await app.evaluate((_, track) => {
    globalThis.directoryAudio.durations.set(track.id, track.duration)
  }, track)
  await entry.click()
  await play.click()
  await list.first().locator('.playing-mark').waitFor()
  await w.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.playing && s.time > 0.2
  })
  const markExit = await watchHover(play, { part: '.playing-mark', properties: ['opacity'] })
  await play.press('Enter')
  await markExit()
  await close()
  await select('BI')
  await recommendationTab(w, '榜单')
  await trigger(0).waitFor()
  await targets()
  await trigger(0).click()
  await list.nth(1).waitFor()
  assert.deepEqual(await ranks(list), ['1', '3'])
  assert.equal(await dialog.locator('.leader-play, .primary').count(), 0)
  assert.equal(await list.first().locator('.bili-actions button').count(), 2)
  await close()
  await select('QS')
  await recommendationTab(w, '榜单')
  await cards.first().filter({ hasText: '热歌榜' }).waitFor()
  assert.equal(await cards.count(), 4)
  await targets()
  console.log('PASS Bilibili video actions and small charts directory')
  await select('KG')
  await recommendationTab(w, '推荐榜单')
  await cards.nth(9).waitFor()
  assert.equal(await cards.locator('.chart-preview-link').count(), 3)
  assert.equal(await cards.nth(0).locator('.chart-preview-link').count(), 1)
  assert.equal(await cards.nth(2).locator('.chart-preview-link').count(), 1)
  assert.equal(await cards.nth(3).locator('.chart-preview-link').count(), 0)
  assert.equal(await cards.nth(7).locator('.chart-preview-link').count(), 0)
  await w.getByText('更多榜单', { exact: true }).waitFor()

  // Exercise the loaded app styles on both sides of each content-box breakpoint.
  const page = w.locator('.discover-page:visible')
  const sizes = [
    [360, 2],
    [654.5, 3],
    [655, 4],
    [874.5, 4],
    [875, 5],
    [1139.5, 5],
    [1140, 6],
    [1179.5, 6],
    [1180, 6]
  ]
  for (const [width, columns] of sizes) {
    const layout = await page.evaluate((el, width) => {
      Object.assign(el.style, { flex: 'none', boxSizing: 'content-box', width: width + 'px' })
      const scroll = el.querySelector('.catalogue-scroll')
      const tiles = [...el.querySelectorAll('.featured-grid .tile')]
      const rowSize = (cards) => cards.filter((card) => card.offsetTop === cards[0].offsetTop).length
      const title = tiles[2].querySelector('strong')
      const longText = [...tiles[1].querySelectorAll('button:first-child > :is(strong, small)')]
      // An expanded paint clip can leak third-line strokes without changing the box size.
      const clipsToTwoLines = (text) => {
        const style = getComputedStyle(text)
        return (
          style.webkitLineClamp === '2' &&
          Math.abs(text.getBoundingClientRect().height - 2 * parseFloat(style.lineHeight)) < 1 &&
          (style.overflow === 'hidden' || (style.overflow === 'clip' && style.overflowClipMargin === '0px'))
        )
      }
      return {
        first: rowSize(tiles.slice(0, 3)),
        more: rowSize(tiles.slice(3)),
        overflow: scroll.scrollWidth > scroll.clientWidth + 1,
        banner: getComputedStyle(el.querySelector('.chart-wash')).display !== 'none',
        bannerTitleFits:
          width < 655 ||
          (title.scrollWidth <= title.clientWidth + 1 && title.scrollHeight <= title.clientHeight + 1),
        twoLineClip: width < 655 || (longText.length === 2 && longText.every(clipsToTwoLines)),
        coversFit: tiles.every((card) => {
          const image = card.querySelector('.tile-art img')
          if (width < 655 || !card.classList.contains('chart-feature')) {
            return (
              Math.abs(image.offsetWidth - card.offsetWidth) <= 1 &&
              Math.abs(image.offsetWidth - image.offsetHeight) <= 1
            )
          }
          const cover = image.getBoundingClientRect()
          const meta = card.querySelector('small').getBoundingClientRect()
          const preview = card.querySelector('.chart-preview-link').getBoundingClientRect()
          if (meta.bottom > preview.top || preview.bottom > card.getBoundingClientRect().bottom)
            return false
          return [...card.querySelectorAll('strong, small, .chart-preview-link')].every(
            (text) => text.getBoundingClientRect().right <= cover.left + 1
          )
        })
      }
    }, width)
    assert.deepEqual(
      layout,
      {
        first: Math.min(3, columns),
        more: columns,
        overflow: false,
        banner: width >= 655,
        bannerTitleFits: true,
        twoLineClip: true,
        coversFit: true
      },
      'chart grid at ' + width + 'px'
    )
  }
  await page.evaluate((el) => {
    for (const prop of ['flex', 'box-sizing', 'width']) el.style.removeProperty(prop)
  })

  await checkDirectoryPlay(cards.first())
  await checkDirectoryPlay(cards.nth(3))
  await cards.nth(3).click({ button: 'right' })
  const menu = w.getByRole('menu')
  await menu.getByRole('menuitem', { name: '查看详情' }).waitFor()
  assert.equal(await menu.getByRole('menuitem', { name: '查看榜单前三名' }).count(), 0)
  await w.keyboard.press('Escape')

  await w.keyboard.press('Control+f')
  const filter = w.locator('.page-filter input:visible').first()
  await filter.fill('民谣榜')
  await w.waitForFunction(() => document.querySelectorAll('.discover-page .tile').length === 1)
  assert.equal(await cards.locator('.chart-preview-link').count(), 0)
  await filter.fill('')
  await filter.press('Escape')
  await cards.nth(9).waitFor()
  await trigger(0).click()
  await dialog.waitFor()
  await close()
  assert.deepEqual(errors, [])
  console.log('PASS Kugou featured charts expose Top 3 only above More charts')
} finally {
  await app?.close()
}
