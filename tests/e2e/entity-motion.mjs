import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// 提供足够多的行，让已点击卡片卸载，验证虚拟滚动位置恢复。
const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-entity-'))
const ids = Array.from({ length: 420 }, (_, i) => i.toString(16).padStart(64, '0'))
const data = Object.fromEntries(
  ids.map((id, i) => [
    id,
    {
      id,
      path: join(profile.path, id + '.wav'),
      filename: i + '.wav',
      title: '本地样本 ' + i,
      artist: '歌手 ' + (i % 80),
      album: '专辑「' + i + '」',
      folder: '目录/' + i,
      folderId: String(i),
      genre: i % 2 ? 'Jazz' : '',
      duration: 180,
      addedAt: i + 1,
      format: 'WAV',
      qualityChecked: true,
      coverChecked: true
    }
  ])
)
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data,
    prefs: {
      reduce: false,
      followSystemMotion: true,
      followOS: false,
      autoCheckUpdates: false,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false
    },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [ids[0]] }
    ],
    favorites: [{ kind: 'playlist', source: 'NC', id: '101', name: '本地样本歌单', by: '测试' }]
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1.25'],
  env
})
const w = await app.firstWindow()
w.setDefaultTimeout(6500)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const button = (name) => w.getByRole('button', { name, exact: true }).first()
const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
const settled = () =>
  w.waitForFunction(
    () =>
      !document.querySelector('[data-cover-flight]') &&
      !document.getAnimations().some((a) => a.id === 'entity-cover')
  )
async function moving(selector) {
  await w.waitForFunction(
    (sel) =>
      document
        .getAnimations()
        .some(
          (a) =>
            a.id === 'entity-cover' &&
            a.effect.target.matches(sel) &&
            a.effect.getKeyframes().some((k) => k.translate && k.scale)
        ),
    selector
  )
}
const stopped = async () =>
  assert.equal(
    await w.evaluate(() => document.getAnimations().filter((a) => a.id === 'entity-cover').length),
    0
  )
try {
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', () => ({ items: [], songs: [], more: false }))
    globalThis.fetch = async () => Response.json({ code: 404 })
  })
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.locator('.local-music [data-track]').first().waitFor()
  const grid = w.locator('.music-grid'),
    card = w.locator('.music-card').first()
  const release = w.locator('.music-release .music-art')
  const back = button('返回分组')
  await button('专辑').click()
  await card.waitFor()
  await card.press('End')
  const last = w.locator('.music-card[data-group="419"]')
  await w.waitForFunction(() => document.activeElement?.dataset.group === '419')
  const saved = await grid.evaluate((el) => el.scrollTop)
  assert.ok(saved > 0)
  const origin = await last.locator('.music-art').boundingBox()
  await last.press('Enter')
  await moving('.music-release .music-art')
  const initial = await release.evaluate((el) => {
    const animation = el.getAnimations().find((a) => a.id === 'entity-cover')
    animation.currentTime = 0
    const { x, y, width, height } = el.getBoundingClientRect()
    return { x, y, width, height }
  })
  for (const key of ['x', 'y', 'width', 'height']) {
    assert.ok(Math.abs(initial[key] - origin[key]) < 2, 'Cover starts on the original card · ' + key)
  }
  await settled()
  await back.click()
  await moving('[data-cover-flight]')
  await w.waitForFunction(() => document.activeElement?.dataset.group === '419')
  assert.ok(Math.abs((await grid.evaluate((el) => el.scrollTop)) - saved) < 2)
  await settled()
  assert.ok(
    Math.abs((await grid.evaluate((el) => el.scrollTop)) - saved) < 2,
    'Header transitions must not shift the last row after focus returns'
  )
  assert.equal(await last.locator('.music-art').evaluate((el) => el.style.opacity), '')
  console.log('PASS virtual album grid, keyboard entry, reverse motion, scroll and focus')
  await last.press('Enter')
  await settled()
  await back.click()
  await moving('[data-cover-flight]')
  await grid.evaluate((el) => {
    el.scrollTop = 0
  })
  await settled()
  assert.equal(await w.locator('[data-cover-flight]').count(), 0)
  await grid.locator('[data-group="0"]').waitFor()
  // 浮起的副本仍在网格上方时反向播放真实 WAAPI 动画。
  const rapid = await w.evaluate(async () => {
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const active = () => document.getAnimations().filter((a) => a.id === 'entity-cover')
    const read = (animation, time) => {
      animation.pause()
      animation.currentTime = time
      const { x, y, width, height } = animation.effect.target.getBoundingClientRect()
      return [x, y, width, height]
    }
    const samples = []
    const open = () => document.querySelector('.music-card[data-group="0"]').click()
    open()
    await nextFrame()
    for (let i = 0; i < 4; i++) {
      const flight = active()[0]
      if (!flight) throw Error('Missing entry animation at reversal ' + i)
      const outbound = read(flight, 260)
      document.querySelector('.music-release button').click()
      await nextFrame()
      const reverse = active()[0]
      if (!reverse) throw Error('Missing return animation at reversal ' + i)
      const destination = document.querySelector('.music-card[data-group="0"] .music-art')
      if (active().length !== 1 || getComputedStyle(destination).opacity !== '0')
        throw Error('The grid shows two copies during return ' + i)
      samples.push([outbound, read(reverse, 0)])
      const returning = read(reverse, 3)
      open()
      await nextFrame()
      if (active().length !== 1 || document.querySelector('[data-cover-flight]'))
        throw Error(
          'Missing or stale animation on immediate reopen ' + i + ' (active ' + active().length + ')'
        )
      samples.push([returning, read(active()[0], 0)])
    }
    active()[0].finish()
    return samples
  })
  for (const [from, to] of rapid)
    for (let n = 0; n < 4; n++)
      assert.ok(
        Math.abs(from[n] - to[n]) < 2,
        'Reversal preserves the visible rectangle ' + JSON.stringify({ from, to })
      )
  await settled()
  await back.click()
  await moving('[data-cover-flight]')
  const nextCard = grid.locator('[data-group="1"]')
  const nextKey = await nextCard.locator('.music-art').getAttribute('data-entity-key')
  assert.ok(nextKey)
  await nextCard.click()
  await moving('.music-release .music-art')
  assert.equal(await release.getAttribute('data-entity-key'), nextKey)
  await settled()
  assert.equal(await w.locator('[data-cover-flight]').count(), 0)
  await button('专辑').click()
  await moving('[data-cover-flight]')
  await settled()
  assert.ok(await nextCard.evaluate((el) => el === document.activeElement))
  console.log('PASS repeated mid-flight reversals, switching entities and returning via the active tab')
  for (const name of ['歌手', '文件夹', '流派']) {
    await button(name).click()
    await card.click()
    await moving('.music-release .music-art')
    if (name === '歌手') assert.equal(await release.evaluate((el) => el.classList.contains('round')), true)
    await back.click()
    await settled()
    assert.equal(await card.locator('.music-art').evaluate((el) => el.style.opacity), '')
  }
  console.log('PASS artist, folder and genre fallback art, rapid reversal')
  await settings({ reduceCollections: true })
  await card.click()
  await release.waitFor()
  await stopped()
  await back.click()
  await card.waitFor()
  await stopped()
  await settings({ reduceCollections: false, reduceListMotion: true })
  await card.click()
  await release.waitFor()
  await stopped()
  await back.click()
  await settings({ reduceListMotion: false })
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await card.click()
  await release.waitFor()
  await stopped()
  await back.click()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await card.waitFor()
  console.log('PASS collection, list and system reduced motion')
  await w.locator('aside .nav').filter({ hasText: '我的收藏' }).first().click()
  await w.getByPlaceholder('搜索全部收藏').fill('本地样本')
  const favorite = w.locator('.fav-open').getByRole('button', { name: '本地样本歌单', exact: true })
  await favorite.click()
  await moving('[data-cover-flight="playlist-101"]')
  assert.equal(await w.locator('.player-credit-page .playlist-cover[data-entity-key="playlist-101"]')
    .evaluate(el => getComputedStyle(el).opacity), '0')
  await settled()
  await w.keyboard.press('Alt+ArrowLeft')
  await moving('.fav-open img,[data-cover-flight]')
  await settled()
  assert.ok(await favorite.evaluate((el) => el === document.activeElement))
  console.log('PASS mixed favorite result, detail and keyboard return')
  // 账号列表使用不透明的行标识，详情页使用公开的目录标识。
  await app.evaluate(({ ipcMain }) => {
    const accounts = [{ source: 'NC', name: '样本账号', revision: 2, phase: 'active', feeds: ['daily', 'playlists'] }]
    ipcMain.removeHandler('source-account')
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'feed') {
        const items = q.feed === 'playlists'
          ? [{ key: 'opaque', kind: 'playlist', title: '公开歌单', entity: 'playlistId' }]
          : []
        return { accounts, page: { items, more: false } }
      }
      if (q.op === 'link' && q.key === 'opaque') return {
        accounts, destination: { kind: 'playlistId', name: '公开歌单', term: '88' }
      }
      return { accounts }
    })
    ipcMain.removeHandler('playlist-info')
    ipcMain.handle('playlist-info', (_, source, id) => ({
      item: { source, id, kind: 'playlist', name: '公开歌单' }, tags: []
    }))
  })
  await w.reload()
  await w.locator('.account-nav[data-source="NC"]').first().click()
  const panel = w.locator('.account-content')
  await panel.getByRole('button', { name: '收藏', exact: true }).first().click()
  const item = panel.locator('[data-item="opaque"]')
  const visit = item.locator('button').first()
  await visit.press('Enter')
  await moving('[data-cover-flight="playlist-88"]')
  await settled()
  await w.keyboard.press('Alt+ArrowLeft')
  await moving('[data-cover-flight="playlist-88"]')
  assert.equal(await item.locator('[data-entity-key="opaque"]').evaluate(el => getComputedStyle(el).opacity), '0')
  await settled()
  assert.ok(await visit.evaluate(el => el === document.activeElement))
  console.log('PASS account item key to public playlist and back to original card')
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  profile.remove()
}
