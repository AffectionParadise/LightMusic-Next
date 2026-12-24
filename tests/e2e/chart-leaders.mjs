import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { recommendationTab } from './recommendation-tab.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-chart-leaders-'))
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
        return Response.json({
          status: 1,
          data: { list: Array.from({ length: 8 }, (_, i) => ({
            rankid: String(800 + i),
            rankname: ['TOP500', '内地榜', '巅峰潮流榜', '飙升榜', '新歌榜', '国韵音乐榜', '原创榜', '网络热歌榜'][i],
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
  await cards.nth(7).waitFor()
  assert.equal(await cards.locator('.chart-preview-link').count(), 3)
  assert.equal(await cards.nth(0).locator('.chart-preview-link').count(), 1)
  assert.equal(await cards.nth(2).locator('.chart-preview-link').count(), 1)
  assert.equal(await cards.nth(3).locator('.chart-preview-link').count(), 0)
  assert.equal(await cards.nth(7).locator('.chart-preview-link').count(), 0)
  await w.getByText('更多榜单', { exact: true }).waitFor()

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
