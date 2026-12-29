import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { _electron as electron } from 'playwright'

// 仅提供样本元数据，在隔离的构建副本中实测账号导航、菜单、传送门与键盘操作。
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-account-video-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const page = await app.firstWindow()
  const win = await app.browserWindow(page)
  const failures = []
  page.on('pageerror', error => failures.push(error.message))
  await page.waitForSelector('main')
  const cover = readdirSync('out/renderer/assets').find(name => name.startsWith('abstractLandscape-'))
  assert.ok(cover)
  await app.evaluate(({ ipcMain }, cover) => {
    const accounts = ['KG', 'NC', 'QQ', 'BI'].map(source => ({
      source, phase: 'active', revision: 2, name: 'Demo', checked: Date.now(),
      feeds: source === 'BI' ? ['watchLater'] : source === 'NC' ? ['videos', 'albums', 'following'] : ['videos']
    }))
    globalThis.videoActions = []
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind) => {
      if (kind === 'biliInfoId') return {
        songs: [{ title: 'Public clip', id: 'BI-demo', artist: 'Uploader', source: 'BI', video: true, cover, duration: 184 }],
        items: [], more: false
      }
      return { songs: [], items: [], notes: [], more: false, total: 0 }
    })
    ipcMain.removeHandler('source-account')
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'status') return { accounts }
      if (q.op !== 'feed') {
        globalThis.videoActions.push(q)
        if (q.target === 'artist') return new Promise(resolve => {
          globalThis.finishArtist = () => resolve({
            accounts, destination: { kind: 'artistId', term: '77', name: 'Demo' }
          })
        })
        if (q.target === 'comments') return { accounts, discussion: {
          title: 'Clip', artist: 'Demo', source: 'KG', resourceId: '43', id: 'KG-test', video: true
        } }
        return { accounts }
      }
      const video = {
        key: q.source + '-clip', kind: 'song', video: true, videoKey: q.source + '-MV-' + 'a'.repeat(64),
        title: q.source === 'QQ' ? 'A very long music video title ' + 'ABC'.repeat(40) : '山海之间',
        subtitle: '北岸乐队', artistLink: '北岸乐队', duration: 184, plays: 3379973,
        cover, download: q.source === 'KG', comments: q.source === 'KG',
        ...(q.source === 'BI' && { videoId: 'BV1234567890', entity: 'userId' })
      }
      const items = q.feed === 'albums' ? [
        { key: 'album', title: 'Album', kind: 'info', entity: 'albumId', cover,
          resource: { kind: 'album', id: '21' }, resourceKey: 'NC-album-21', subscription: true }
      ] : q.feed === 'following' ? [
        { key: 'person', title: 'User', kind: 'info', entity: 'userId', profileFavorite: true }
      ] : [video, { key: 'empty', title: 'Archive', kind: 'info', description: 'Read only' }]
      return { accounts, page: { items, more: false } }
    })
  }, './assets/' + cover)
  const settings = patch => page.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
  await settings({ language: 'zh', autoCheckUpdates: false, appearanceMode: 'dark', followOS: false,
    reduce: false, reduceOverlays: false })
  await page.reload()
  await page.locator('.account-nav').first().waitFor()
  page.setDefaultTimeout(6000)
  const open = async source => {
    await page.locator('.account-nav[data-source="' + source + '"]').press('Enter')
    const row = page.locator('[data-item="' + source + '-clip"]')
    await row.waitFor()
    return row
  }
  const shot = async name => {
    if (!process.env.LM_ACCOUNT_SHOTS) return
    const bytes = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG())
    writeFileSync(join(process.env.LM_ACCOUNT_SHOTS, name + '.png'), Buffer.from(bytes))
  }
  const modal = page.locator('.bili-details-dialog')
  const btn = (root, name) => root.getByRole('button', { name, exact: true })
  const actions = () => app.evaluate(() => globalThis.videoActions)
  const leave = async () => {
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'detached' })
  }
  const checkLayout = async () => {
    await modal.waitFor()
    assert.equal(await modal.count(), 1)
    assert.equal(await modal.getAttribute('aria-modal'), 'true')
    assert.ok(await modal.evaluate(el => el.contains(document.activeElement) &&
      el.closest('main > .popup-layer') && !!document.querySelector('.account-content') &&
      el.getBoundingClientRect().height <= innerHeight && el.getBoundingClientRect().width <= innerWidth &&
      [...el.querySelectorAll('.bili-window-scroll,.bili-window-hero,.bili-window-toolbar')].every(
        child => child.scrollWidth <= child.clientWidth + 1)))
    assert.equal(await page.locator('.account-recording').count(), 0)
  }
  await win.evaluate(b => b.setSize(1180, 800))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const kg = await open('KG')
  await kg.hover()
  const heart = kg.locator('.save-resource')
  await heart.click()
  await page.waitForFunction(() => document.querySelector('[data-item="KG-clip"] .save-resource:enabled'))
  assert.deepEqual((await actions()).map(q => [q.action, q.keys]), [['favoriteVideo', ['KG-clip']]])
  const inspect = btn(kg, '视频详情 · 山海之间')
  await inspect.press('Enter')
  await checkLayout()
  await page.waitForFunction(() => document.querySelector('.bili-window-cover')?.naturalWidth > 0)
  assert.match(await modal.locator('img.bili-window-cover').getAttribute('src'), /abstractLandscape/)
  assert.equal(await modal.locator('.bili-window-cover-badge').textContent(), '03:04')
  assert.match(await modal.innerText(), /3,379,973/)
  await page.waitForTimeout(350)
  await shot('video-detail')
  await btn(modal, '下一首播放').click()
  await modal.getByText('已设为下一首播放').waitFor()
  await btn(modal, '加入播放队列').click()
  await modal.getByText('已加入播放队列').waitFor()
  await btn(modal, '下载').click()
  await btn(modal, '评论').click()
  await page.locator('.comment-backdrop').waitFor()
  assert.equal(await modal.evaluate(el => !!el.closest('[inert]')), true)
  await page.keyboard.press('Escape')
  await page.locator('.comment-backdrop').waitFor({ state: 'detached' })
  await checkLayout()
  await leave()
  assert.ok(await inspect.evaluate(el => el === document.activeElement))
  // 用键盘中断退场。渐隐期间旧弹窗应已停用，触发控件可用，且传送门不重复挂载。
  const frames = await inspect.evaluate(async trigger => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    const surface = () => document.querySelector('.bili-details-backdrop')
    const sample = async exiting => {
      for (let n = 0; n < 30; n++) {
        await frame()
        const el = surface()
        if (!el || !!el.closest('[inert]') !== exiting) continue
        const opacity = Number(getComputedStyle(el).opacity)
        if (opacity > 0 && opacity < 1) return opacity
      }
    }
    trigger.click()
    const entering = await sample(false)
    await Promise.all(surface().getAnimations().map(a => a.finished))
    const original = surface()
    original.querySelector('.bili-window-icon').click()
    const exiting = await sample(true)
    const restored = trigger === document.activeElement
    trigger.click()
    await frame()
    return { entering, exiting, restored, reused: original === surface() }
  })
  assert.ok(frames.entering && frames.exiting && frames.restored && frames.reused, JSON.stringify(frames))
  await checkLayout()
  await leave()
  await kg.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '视频详情', exact: true }).click()
  await checkLayout()
  await btn(modal, '立即播放').click()
  await modal.waitFor({ state: 'detached' })
  assert.deepEqual((await actions()).map(q => q.action || q.target || q.op),
    ['favoriteVideo', 'insert', 'append', 'download', 'comments', 'play'])
  await inspect.press('Enter')
  await modal.locator('.bili-window-byline button').press('Enter')
  await page.locator('.bili-details-dialog[aria-busy="true"]').waitFor()
  await leave()
  await app.evaluate(() => globalThis.finishArtist())
  await page.locator('[data-item="KG-clip"] .video-poster:enabled').waitFor()
  assert.equal(await page.locator('.player-credit-page').count(), 0)
  assert.ok(await inspect.evaluate(el => el === document.activeElement))
  await page.locator('[data-item="empty"] button').first().press('Enter')
  await checkLayout()
  assert.equal(await modal.locator('.pill,.bili-window-cover-play').count(), 0)
  assert.match(await modal.innerText(), /Read only/)
  await leave()
  const bi = await open('BI')
  await btn(bi, '视频详情 · 山海之间').press('Enter')
  await modal.getByText('Public clip').waitFor()
  await checkLayout()
  await leave()
  const nc = await open('NC')
  await btn(nc, '视频详情 · 山海之间').press('Enter')
  await checkLayout()
  assert.equal(await btn(modal, '下载').count(), 0)
  await leave()
  await btn(page.locator('.recommendation-choices'), '收藏专辑').press('Enter')
  const album = page.locator('[data-item="album"]')
  const cloudVisible = (show) => page.waitForFunction(visible => {
    const button = document.querySelector('[data-item="album"] .account-subscribe')
    if (!button) return false
    const style = getComputedStyle(button)
    return style.opacity === (visible ? '1' : '0') && (style.pointerEvents !== 'none') === visible
  }, show)
  await page.mouse.move(2, 2)
  await cloudVisible(false)
  await album.hover()
  await cloudVisible(true)
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-item="album"] .save-resource')).opacity === '1')
  const boxes = await album.locator('.resource-more,.account-subscribe,.save-resource')
    .evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().x).sort((a, b) => a - b))
  assert.equal(boxes.length, 3)
  assert.ok(boxes[1] - boxes[0] >= 28 && boxes[2] - boxes[1] >= 28)
  await shot('album-heart')
  await page.mouse.move(2, 2)
  await cloudVisible(false)
  await page.keyboard.press('Tab')
  await album.locator('.account-subscribe').focus()
  await cloudVisible(true)
  await btn(album, '收藏资源').focus()
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: '收藏资源', exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await btn(page.locator('.account-tabs'), '我的').press('Enter')
  const saved = page.locator('[data-item="person"] .save-resource')
  await saved.waitFor()
  assert.equal(await saved.getAttribute('aria-pressed'), 'true')
  assert.equal(await saved.getAttribute('aria-label'), '取消收藏')
  await settings({ language: 'en', theme: 'day', appearanceMode: 'light', reduce: true })
  const qq = await open('QQ')
  await win.evaluate(b => { b.setSize(720, 530); b.webContents.setZoomFactor(2) })
  await page.locator('main.reduce').waitFor()
  await qq.getByRole('button', { name: /^Video details · A very long music video title/ }).press('Enter')
  await checkLayout()
  assert.equal(await modal.evaluate(el => el.parentElement.getAnimations().length), 0)
  assert.ok(await modal.evaluate(el => el.querySelector('.primary').getBoundingClientRect().bottom <= innerHeight))
  await page.mouse.move(2, 2)
  await page.waitForFunction(() => document.querySelector('.bili-window-cover')?.naturalWidth > 0)
  await shot('video-narrow')
  await btn(modal, 'Close').press('Enter')
  await modal.waitFor({ state: 'detached' })
  assert.deepEqual(failures, [])
  console.log('Account video details, permissions, queue actions, menu/hover favorites and focus passed.')
} finally {
  await app?.close()
  profile.remove()
}
