import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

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
    const tracks = ['长夏的回声', '微光', '候鸟', '钟楼', '雨后的路'].map((name, i) => ({
      id: 101 + i,
      name,
      ar: [{ name: '演示歌手' }],
      al: { name: '沿岸', id: 220 + i, picUrl: '' },
      dt: 213000 + 17000 * i
    }))
    globalThis.fetch = async (input) => {
      const u = new URL(input.url || input)
      const ok = (data) => Response.json({ code: 200, ...data })
      if (u.pathname === '/api/toplist/detail') {
        return ok({
          list: ['飙升榜', '新歌榜', '原创榜', '独立音乐榜', '民谣榜', '摇滚榜', '流行榜', '电音榜']
            .map((name, i) => ({
              id: i + 1,
              name,
              tracks: [],
              coverImgUrl: '',
              trackCount: 5,
              updateFrequency: '每天更新',
              playCount: 6214000
            }))
        })
      }
      if (u.pathname === '/api/toplist/detail/v2') return ok({ data: [] })
      if (u.pathname === '/api/v3/song/detail') return ok({ songs: tracks })
      if (u.pathname === '/api/v6/playlist/detail') {
        return ok({ playlist: { id: u.searchParams.get('id'), tracks, trackIds: tracks.map((t) => ({ id: t.id })) } })
      }
      return new Response('', { status: 404 })
    }
  })

  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const cards = w.locator('.discover-page .tile')
  await cards.nth(7).waitFor()
  assert.equal(await cards.locator('.chart-preview-link').count(), 0)
  await cards.nth(0).click({ button: 'right' })
  const menu = w.getByRole('menu')
  await menu.getByRole('menuitem', { name: '查看详情' }).waitFor()
  assert.equal(await menu.getByRole('menuitem', { name: '查看榜单前三名' }).count(), 0)
  await w.keyboard.press('Escape')
  assert.equal(await w.locator('.popup-layer:not([inert]) .chart-leaders').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS chart cards and menus expose no non-header Top 3 entry')
} finally {
  await app?.close()
}
