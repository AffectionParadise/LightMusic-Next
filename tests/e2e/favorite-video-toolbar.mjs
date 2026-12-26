import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Local fixture and simulated signed-in accounts. Exercise the real favorite
// order, queue commands, popup positions and keyboard focus, without playback.
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-mv-tools-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const ids = Array.from({ length: 64 }, (_, i) => 'clip-' + i)
const data = Object.fromEntries(ids.map((id, i) => [id, {
  id, title: ['海面来信', '落日列车', '夜航星', '北方森林'][i] ?? '影像 ' + i, artist: '山屿', album: '四季',
  duration: 75, format: 'MP4', video: true, path: join(profile.path, id + '.mp4'),
  filename: id + '.mp4', cover: 'light://theme/' + ['deepSea', 'autumn', 'night', 'brook', 'spring', 'day'][i % 6] + '.jpg'
}]))
let app
try {
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
    version: 1, data, lists: [{ id: 'liked', kind: 'collection', title: '我的收藏', ids }],
    prefs: {
      followOS: false, language: 'zh', theme: 'night', appearanceMode: 'dark', autoCheckUpdates: false,
      reduce: false, followSystemMotion: false
    }
  }))
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  const page = await app.firstWindow()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  page.setDefaultTimeout(8500)
  const win = await app.browserWindow(page)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.waitForSelector('main')
  await app.evaluate(({ ipcMain }) => {
    const accounts = ['NC', 'KG', 'QQ', 'BI'].map((source, i) => ({
      source, revision: 2, phase: 'active', name: ['云村听众 123456789012', '海上列车', '长昵称'.repeat(28), '其他'][i],
      feeds: i === 3 ? ['likes'] : ['likes', 'videos']
    }))
    ipcMain.removeHandler('source-account')
    ipcMain.handle('source-account', (_, q) => {
      if (q.op === 'status') return { accounts }
      if (q.op !== 'feed') throw Error('Unexpected account write')
      globalThis.lastVisit = [q.source, q.feed]
      return { accounts, page: { items: [], more: false } }
    })
  })
  await page.reload()
  const send = patch => page.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
  const resize = async (width, height, zoom) => {
    await win.evaluate((win, [w, h, scale]) => { win.setContentSize(w, h); win.webContents.setZoomFactor(scale) }, [width, height, zoom])
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  await resize(1160, 780, 1)
  await page.locator('aside .nav').filter({ hasText: '我的收藏' }).first().click()
  const videos = page.locator('.favorite-tabs').getByRole('button', { name: 'MV', exact: true })
  await videos.click()
  const bar = page.locator('.fav-tools[data-video]')
  const cloud = bar.locator('.cloud-favorites')
  const menu = page.locator('.popup-menu.account-chooser')
  const cards = page.locator('.video-card')
  const shot = async name => {
    if (!process.env.LIGHTMUSIC_SHOTS) return
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const png = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(join(process.env.LIGHTMUSIC_SHOTS, 'favorites-' + name + '.png'), Buffer.from(png, 'base64'))
  }
  const layout = async name => {
    await cloud.waitFor()
    await page.waitForFunction(() => !document.querySelector('.fav-tools [inert]'))
    const state = await bar.evaluate(el => {
      const box = el.getBoundingClientRect()
      const controls = [...el.querySelectorAll('button, select')].filter(b => b.offsetWidth)
      return {
        width: box.width, height: box.height, overflow: el.scrollWidth - el.clientWidth,
        gap: document.querySelector('.video-card').getBoundingClientRect().top - box.bottom,
        outside: controls.filter(b => {
          const r = b.getBoundingClientRect()
          return r.x < box.x - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1
        }).map(b => b.outerHTML.slice(0, 90))
      }
    })
    console.log(name, state)
    if (state.overflow > 1) await shot(name + '-overflow')
    assert.ok(state.height <= 54 && state.overflow <= 1 && state.gap <= 20)
    assert.deepEqual(state.outside, [])
    // The app's fitZoom keeps at least 690 × 490 usable pixels. The smaller
    // forced zoom below additionally stress-tests horizontal constraints.
    if (await page.evaluate(() => innerWidth >= 690 && innerHeight >= 490)) {
      assert.ok(await bar.evaluate(el => [...el.querySelectorAll('button, select')].every(b => {
        const box = b.getBoundingClientRect()
        return b.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      })), 'Toolbar hit targets covered at ' + name)
    }
    await page.mouse.move(10, 10)
    const chip = () => cloud.evaluate(async (el) => {
      await Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
      const s = getComputedStyle(el)
      return [s.backgroundColor, s.borderColor, s.color]
    })
    const initial = await chip()
    await cloud.press('ArrowDown')
    await menu.waitFor()
    await menu.evaluate(async el => { await Promise.allSettled(el.getAnimations().map(a => a.finished)) })
    await shot(name)
    assert.equal(await menu.getByRole('menuitem').count(), 3)
    assert.equal(await menu.locator('.account-identity').count(), 3)
    assert.equal(await menu.locator('.track-mark').count(), 3)
    if (name === 'mv-dark') {
      const trigger = await cloud.boundingBox()
      const popup = await menu.boundingBox()
      assert.ok(Math.abs(trigger.x - popup.x) < 2, 'Source menu should open toward the sorting controls')
    }
    if (name === 'mv-light')
      assert.equal(await menu.getByRole('menuitem').nth(1).locator('.account-recent').innerText(), 'Last used')
    assert.ok(await menu.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return rect.left >= 7 && rect.top >= 7 && rect.right <= innerWidth - 7 && rect.bottom <= innerHeight - 7 &&
        [...el.querySelectorAll('.account-identity strong')].every(n => n.scrollWidth <= n.clientWidth + 1) &&
        [...el.querySelectorAll('.track-mark')].every(n => n.clientWidth >= 24 && n.clientWidth <= 40)
    }))
    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'detached' })
    assert.ok(await cloud.evaluate(b => document.activeElement === b))
    await page.mouse.move(18, 18)
    assert.deepEqual(await chip(), initial)
  }
  await cards.first().waitFor()
  assert.equal(await cards.count(), 60)
  assert.equal(await page.locator('.favorites-page .discoveryTitle').count(), 0)
  await layout('mv-dark')
  assert.match(await bar.locator('.fav-tally').innerText(), /64 个 MV · 1:20:00/)
  const transition = await cards.first().evaluate(async card => {
    card.focus()
    const toggle = () => card.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    const face = selector => document.querySelector('.fav-tools .favorite-options' + selector)
    const top = card.getBoundingClientRect().top
    toggle()
    await frame()
    const outgoing = face('[inert]')
    const incoming = face(':not([inert])')
    const wasInert = outgoing?.getAttribute('aria-hidden') === 'true'
    const entering = incoming?.getAnimations().some(a => a.transitionProperty === 'opacity')
    const exiting = outgoing?.getAnimations().some(a => a.transitionProperty === 'opacity')
    await frame()
    toggle()
    await frame()
    const reversed = !outgoing?.inert && outgoing === face(':not([inert])')
    return { wasInert, entering, exiting, reversed, shift: Math.abs(card.getBoundingClientRect().top - top) }
  })
  assert.deepEqual(transition, { wasInert: true, entering: true, exiting: true, reversed: true, shift: 0 })
  await page.waitForFunction(() => !document.querySelector('.fav-tools [inert]'))
  assert.equal(await bar.locator('.favorite-options').count(), 1)
  await bar.locator('.fav-video-queue').click()
  await page.waitForFunction(async () => (await window.light.initial()).queue.length === 64)
  assert.deepEqual(await page.evaluate(async () => (await window.light.initial()).queue.map(t => t.id)), ids)
  await cards.nth(2).locator('.video-poster').click({ modifiers: ['Control'] })
  await cards.first().locator('.video-poster').click({ modifiers: ['Control'] })
  await bar.getByRole('button', { name: '选中项操作' }).waitFor()
  assert.match(await bar.locator('.fav-tally').innerText(), /已选 2 个 MV/)
  await bar.locator('.fav-video-queue').click()
  await page.waitForFunction(async () => (await window.light.initial()).queue.length === 66)
  assert.deepEqual(await page.evaluate(async () => (await window.light.initial()).queue.slice(-2).map(t => t.id)), [ids[0], ids[2]])
  await bar.getByRole('button', { name: '取消选择' }).click()
  await page.waitForFunction(() => document.activeElement?.classList.contains('video-card'))
  await page.waitForFunction(() => !document.querySelector('.fav-tools [inert]'))
  const sort = bar.locator('select')
  await sort.selectOption('title')
  await page.waitForFunction(() => document.querySelector('.fav-tools select')?.value === 'title')
  const visibleOrder = await cards.evaluateAll(nodes => nodes.map(n => n.dataset.resultId))
  assert.notDeepEqual(visibleOrder, ids.slice(0, 60))
  await bar.locator('.fav-video-queue').click()
  await page.waitForFunction(async () => (await window.light.initial()).queue.length === 130)
  assert.deepEqual(await page.evaluate(async () => (await window.light.initial()).queue.slice(66, 126).map(t => t.id)), visibleOrder)
  await sort.selectOption('manual')
  const filter = page.getByPlaceholder('搜索全部收藏')
  await filter.fill('夜航星')
  await videos.click()
  await bar.getByRole('button', { name: '播放匹配项' }).waitFor()
  assert.equal(await cards.count(), 1)
  await bar.locator('.fav-video-queue').click()
  await page.waitForFunction(async () => (await window.light.initial()).queue.length === 131)
  assert.equal(await page.evaluate(async () => (await window.light.initial()).queue.at(-1).id), ids[2])
  await filter.fill('找不到这条视频')
  await cards.first().waitFor({ state: 'detached' })
  assert.equal(await bar.locator('.fav-video-queue').count(), 0)
  await cloud.waitFor()
  await filter.fill('')
  await cards.first().waitFor()
  await cloud.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.locator('.account-content .account-toolbar').waitFor()
  assert.deepEqual(await app.evaluate(() => globalThis.lastVisit), ['KG', 'videos'])
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.activeElement?.classList.contains('cloud-favorites'))
  await send({ language: 'en', reduce: true, theme: 'day', appearanceMode: 'light', queuePlacement: 'insert' })
  await bar.getByRole('button', { name: 'Play all next', exact: true }).waitFor()
  await resize(880, 650, 1.25)
  await layout('mv-light')
  await resize(1380, 980, 2)
  await layout('mv-zoom')
  await resize(710, 540, 2)
  await layout('mv-compact')
  assert.deepEqual(errors, [])
  console.log('PASS favorite video toolbar, full and selected queues, account routing, keyboard, resize and focus')
} finally {
  await app?.close()
  profile.remove()
}
