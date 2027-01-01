import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-search-tiles-'))
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  data: {},
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
    { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
  ],
  queue: [],
  prefs: { reduce: true, suggest: false, hotSearch: false, autoResume: false, followOS: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
const w = await app.firstWindow()
try {
  const errors = []
  w.on('pageerror', (error) => errors.push(error.message))
  w.setDefaultTimeout(6500)
  await w.locator('main').waitFor()
  // 相同离线记录分别经过两个目录适配器，无需账号或在线媒体。
  await app.evaluate(({ BrowserWindow }, images) => {
    BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().endsWith('#main')).setContentSize(1366, 820)
    const rows = Array.from({ length: 18 }, (_, i) => {
      const img = i === 4 ? '' : 'https://p1.music.126.net/' + (i % images.length) + '.jpg'
      const name = ['风吹过山谷', '晚霞', '回声', '山海之间', '春日来信', '远方的灯火'][i % 6] +
        (i === 5 ? ' · Live Session'.repeat(6) : ' ' + (i + 1))
      return {
        id: i + 801, userId: i + 801, name, nickname: name, signature: '听见四季',
        picUrl: img, coverImgUrl: img, avatarUrl: img, creator: { nickname: '林间来信' },
        playCount: i === 4 ? 0 : 94345678, trackCount: 1
      }
    })
    const songs = [{ id: 799, name: '离线样本', ar: [{ name: '作者' }], dt: 180000 }]
    globalThis.fetch = async (input) => {
      const u = new URL(input.url || input)
      const ok = (data) => Response.json({ code: 200, more: false, ...data })
      if (u.hostname === 'p1.music.126.net')
        return new Response(Buffer.from(images[Number(u.pathname.slice(1, -4))], 'base64'),
          { headers: { 'content-type': 'image/jpeg' } })
      const p = u.pathname
      if (p.endsWith('/cloudsearch/pc'))
        return ok({ result: { artists: rows, albums: rows, playlists: rows, djRadios: rows, userprofiles: rows } })
      if (p.endsWith('/toplist/detail')) return ok({ list: rows })
      if (p.endsWith('/artist/list')) return ok({ artists: rows })
      if (p.endsWith('/album/new')) return ok({ albums: rows })
      if (p.endsWith('/personalized/playlist')) return ok({ result: rows })
      if (p.endsWith('/djradio/toplist')) return ok({ toplist: rows })
      if (p.endsWith('/playlist/subscribers')) return ok({ subscribers: rows, total: rows.length })
      if (p.endsWith('/playlist/detail')) return ok({ playlist: { ...rows[0], tracks: songs } })
      if (p.endsWith('/song/detail')) return ok({ songs })
      if (p.endsWith('/artist/songs')) return ok({ songs })
      if (p.endsWith('/user/playlist')) return ok({ playlist: rows })
      if (p.endsWith('/album/801')) return ok({ album: rows[0], songs })
      if (p.endsWith('/djradio/v2/get')) return ok({ data: rows[0] })
      if (p.endsWith('/dj/program/byradio')) return ok({ programs: [] })
      return new Response(null, { status: 404 })
    }
  }, ['autumn', 'brook', 'night', 'spring'].map((name) =>
    readFileSync('resources/theme/images/' + name + '.jpg').toString('base64')
  ))
  const cards = w.locator('.catalogue-scroll .tiles > .tile')
  const capture = async (name) => {
    if (shots) await w.screenshot({ path: join(shots, name + '.png') })
  }
  const layouts = async (name) => {
    await cards.nth(17).waitFor({ state: 'attached' })
    await w.waitForFunction(() => document.querySelector('.tiles .tile-art img')?.complete)
    await w.mouse.move(20, 20)
    await capture(name)
    return cards.first().evaluate((tile) => {
      const grid = tile.parentElement
      const page = grid.closest('.content')
      const saved = page.style.cssText
      const regular = [...grid.querySelectorAll('.tile:not(.chart-feature)')]
      try {
        return [269, 280, 309.5, 310, 360, 499, 500, 654.5, 655, 874.5, 875, 1139.5, 1140, 1360].map((width) => {
          Object.assign(page.style, { width: width + 'px', flex: 'none', boxSizing: 'content-box', minWidth: 0 })
          const card = regular[0]
          const row = regular.filter((el) => el.offsetTop === card.offsetTop)
          if (width < 310 && grid.clientWidth >= 250 && row.length !== 2)
            throw new Error('Expected two usable columns at ' + width)
          const box = (selector) => {
            const node = card.querySelector(selector)
            if (!node) return null
            const r = node.getBoundingClientRect()
            const origin = card.getBoundingClientRect()
            return [r.x - origin.x, r.y - origin.y, r.width, r.height].map(Math.round)
          }
          const art = card.querySelector('.tile-art')
          const radius = getComputedStyle(art).borderRadius
          const count = art.querySelector('.play-count')
          const play = card.querySelector('.tile-play')
          if (count && play && count.getBoundingClientRect().right > card.getBoundingClientRect().left + play.offsetLeft)
            throw new Error('Play button covers count at ' + width)
          if (radius === '50%' && count) {
            const circle = art.getBoundingClientRect()
            const label = count.getBoundingClientRect()
            const r = circle.width / 2
            for (const x of [label.left, label.right]) {
              if (Math.hypot(x - circle.left - r, label.bottom - circle.top - r) > r)
                throw new Error('Clipped portrait play count at ' + width)
            }
          }
          return {
            width, columns: row.length, gap: getComputedStyle(grid).gap,
            radius,
            boxes: ['.tile-art', '.play-count', 'strong', 'small', '.resource-more', '.btn[aria-pressed]', '.tile-play'].map(box)
          }
        })
      } finally {
        page.style.cssText = saved
      }
    })
  }
  const reference = {}
  const nav = (name) => w.locator('aside .nav').filter({ hasText: name }).click()
  await nav('推荐')
  const browse = w.locator('.browse-nav')
  for (const [kind, name] of [
    ['artist', '热门歌手'], ['album', '新碟'], ['radio', '热门电台'], ['playlist', '推荐歌单']
  ]) {
    const section = browse.getByRole('button', { name, exact: true })
    if (await section.isVisible()) await section.click()
    else {
      await browse.locator('.browse-more').click()
      await w.getByRole('menuitemradio', { name, exact: true }).click()
    }
    await w.locator('.catalogue-scroll[aria-busy=false] .tile').first().waitFor()
    reference[kind] = await layouts('discover-' + kind)
  }
  // 歌单订阅者对应发现页可进入的用户卡片。
  await cards.first().locator('button').first().click()
  await w.locator('.profile-tabs button').filter({ hasText: '收藏者' }).first().click()
  reference.user = await layouts('discover-user')
  await nav('搜索')
  const search = w.locator('.search-page')
  const input = search.locator('.lookup-field input')
  const emphasis = enabled => w.evaluate(highlightSearchResults =>
    window.light.send({ type: 'settings', patch: { highlightSearchResults } }), enabled)
  for (const [kind, expected] of Object.entries(reference)) {
    await input.fill('')
    await search.locator('.lookup-more select').selectOption(kind)
    await search.locator('.source-picker select').selectOption('NC')
    await input.fill('山海')
    await input.press('Enter')
    await search.locator('[data-lookup="' + kind + '"] .tile').first().waitFor()
    const actual = await layouts('search-' + kind)
    for (const [i, layout] of actual.entries()) assert.deepEqual(layout, expected[i], kind + ' at ' + layout.width)
    const matches = cards.locator('mark.lookup-match')
    assert.deepEqual(await matches.allTextContents(), ['山海', '山海', '山海'], kind)
    const original = await cards.allTextContents()
    await emphasis(false)
    await matches.first().waitFor({ state: 'detached' })
    assert.deepEqual(await cards.allTextContents(), original, kind)
    await emphasis(true)
    await matches.first().waitFor()
    assert.deepEqual(await matches.allTextContents(), ['山海', '山海', '山海'], kind)
    assert.equal(await search.locator('.chart-feature, .other-charts').count(), 0)
    const first = cards.first()
    if (kind === 'user') assert.equal(await first.locator('.tile-play').count(), 0)
    else await checkDirectoryPlay(first)
    await first.hover()
    const more = first.locator('.resource-more')
    await more.click()
    const menu = w.getByRole('menu')
    await menu.getByRole('menuitem', { name: '查看详情' }).waitFor()
    await w.keyboard.press('Escape')
    await w.waitForFunction(() => document.activeElement?.matches('.tile .resource-more'))
    await first.hover()
    await first.getByRole('button', { name: '收藏资源', exact: true }).click()
    await first.locator('.btn[aria-pressed=true]').waitFor()
    await first.getByRole('button', { name: '取消收藏', exact: true }).click()
    await first.locator('.btn[aria-pressed=false]').waitFor()
    if (kind === 'playlist') {
      await (await checkDirectoryPlay(first)).click()
      await w.waitForFunction(async () => {
        const s = await window.light.initial()
        return s.queue.length === 1 && s.tracks[s.queue[0].id]?.title === '离线样本'
      })
      assert.equal(await search.locator('.entity-detail').count(), 0)
    }
    const trigger = (kind === 'user' ? cards.last() : first).locator('button').first()
    await trigger.evaluate((button) => button.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const scroll = search.locator('.catalogue-scroll')
    const position = await scroll.evaluate((el) => el.scrollTop)
    await trigger.press('Enter')
    await search.locator('.entity-detail').waitFor()
    await w.keyboard.press('Alt+ArrowLeft')
    await w.waitForFunction(() => document.activeElement?.matches('.tile > button:first-child'))
    assert.ok(await trigger.evaluate((button) => button === document.activeElement))
    assert.ok(Math.abs((await scroll.evaluate((el) => el.scrollTop)) - position) < 2)
    console.log('PASS', kind, 'card layout, actions and detail return')
  }
  assert.deepEqual(errors, [])
} catch (error) {
  if (shots) await w.screenshot({ path: join(shots, 'error.png') })
  throw error
} finally {
  await app.close()
}
