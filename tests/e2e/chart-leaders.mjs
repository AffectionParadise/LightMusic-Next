import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { checkDirectoryPlay } from '../helpers/directory-play.mjs'
import { recommendationTab } from './recommendation-tab.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-chart-leaders-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'], env })
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.locator('main').waitFor()
  await app.evaluate(() => {
    globalThis.fetch = async (input) => {
      const u = new URL(input.url || input)
      if (u.pathname.includes('/mobileservice/api/v5/rank/rec_rank_list')) {
        const names = [
          'TOP500', '内地榜', '青少年专属飙升榜', '飙升榜', '新歌榜',
          '国韵音乐榜', '原创榜', '网络热歌榜', '民谣榜', '摇滚榜'
        ]
        return Response.json({
          status: 1,
          data: { list: names.map((rankname, i) => ({
            rankid: String(800 + i),
            rankname,
            update_frequency: '每天',
            imgurl: '',
            is_publish: 1
          })) }
        })
      }
      return new Response('', { status: 404 })
    }
  })

  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  await w.getByLabel('推荐音源', { exact: true }).selectOption('KG')
  await recommendationTab(w, '推荐榜单')
  const cards = w.locator('.discover-page .tile')
  await cards.nth(9).waitFor()
  assert.equal(await cards.locator('.chart-preview-link').count(), 3)
  assert.equal(await cards.nth(0).locator('.chart-preview-link').count(), 1)
  assert.equal(await cards.nth(2).locator('.chart-preview-link').count(), 1)
  assert.equal(await cards.nth(3).locator('.chart-preview-link').count(), 0)
  assert.equal(await cards.nth(7).locator('.chart-preview-link').count(), 0)
  await w.getByText('更多榜单', { exact: true }).waitFor()

  // Exercise the loaded app styles on both sides of each content-box breakpoint.
  const page = w.locator('.discover-page:visible')
  const sizes = [[360, 2], [654.5, 3], [655, 4], [874.5, 4], [875, 5], [1139.5, 5], [1140, 6]]
  for (const [width, columns] of sizes) {
    const layout = await page.evaluate((el, width) => {
      Object.assign(el.style, { flex: 'none', boxSizing: 'content-box', width: width + 'px' })
      const scroll = el.querySelector('.catalogue-scroll')
      const tiles = [...el.querySelectorAll('.featured-grid .tile')]
      const rowSize = (cards) => cards.filter((card) => card.offsetTop === cards[0].offsetTop).length
      const title = tiles[2].querySelector('strong')
      return {
        first: rowSize(tiles.slice(0, 3)),
        more: rowSize(tiles.slice(3)),
        overflow: scroll.scrollWidth > scroll.clientWidth + 1,
        banner: getComputedStyle(el.querySelector('.chart-wash')).display !== 'none',
        bannerTitleFits: width < 655 ||
          (title.scrollWidth <= title.clientWidth + 1 && title.scrollHeight <= title.clientHeight + 1),
        coversFit: tiles.every((card) => {
          const image = card.querySelector('.tile-art img')
          if (width < 655 || !card.classList.contains('chart-feature')) {
            return Math.abs(image.offsetWidth - card.offsetWidth) <= 1 &&
              Math.abs(image.offsetWidth - image.offsetHeight) <= 1
          }
          const cover = image.getBoundingClientRect()
          const meta = card.querySelector('small').getBoundingClientRect()
          const preview = card.querySelector('.chart-preview-link').getBoundingClientRect()
          if (meta.bottom > preview.top || preview.bottom > card.getBoundingClientRect().bottom) return false
          return [...card.querySelectorAll('strong, small, .chart-preview-link')].every(
            (text) => text.getBoundingClientRect().right <= cover.left + 1
          )
        })
      }
    }, width)
    assert.deepEqual(layout, {
      first: Math.min(3, columns),
      more: columns,
      overflow: false,
      banner: width >= 655,
      bannerTitleFits: true,
      coversFit: true
    }, 'chart grid at ' + width + 'px')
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

  await cards.nth(0).locator('.chart-preview-link').click()
  await w.locator('.popup-layer:not([inert]) .chart-leaders').waitFor()
  await w.keyboard.press('Escape')
  assert.deepEqual(errors, [])
  console.log('PASS Kugou featured charts expose Top 3 only above More charts')
} finally {
  await app?.close()
}
