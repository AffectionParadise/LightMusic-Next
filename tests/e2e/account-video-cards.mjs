import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// Drive the actual signed-in views and public profile routes. Stop all media
// requests at the account boundary and verify which key reached it.
function fixture({ ipcMain, session }, following) {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] },
    (_, done) => done({ cancel: true }))
  globalThis.fetch = async () => Response.json({})
  const accounts = [
    { source: 'BI', feeds: ['suggestedVideos', ...(following ? ['followingDynamic'] : []),
      'watchLater', 'playlists', 'recentVideos'] },
    { source: 'HK', feeds: ['newVideos', 'suggestedVideos'] },
    { source: 'KG', feeds: ['likedVideos', 'videos'] },
    { source: 'QQ', feeds: ['videos'] },
    { source: 'QI', feeds: ['videos'] },
    { source: 'FA', feeds: ['suggestedVideos', 'videos'] },
    { source: 'NC', feeds: ['suggestedVideos', 'newVideos', 'videos', 'recentVideos'] }
  ].map(a => ({ ...a, phase: 'active', revision: 2, checked: Date.now(), name: 'Demo' }))
  globalThis.calls = []
  ipcMain.removeHandler('discover')
  ipcMain.handle('discover', (_, kind) => ({
    songs: kind === 'biliInfoId'
      ? [{ id: 'BI-clip', source: 'BI', title: '山海之间', artist: '北岸', video: true, duration: 184 }]
      : [],
    items: [], notes: [], more: false, total: 0
  }))
  ipcMain.removeHandler('source-account')
  ipcMain.handle('source-account', (_, q) => {
    if (q.op === 'status') return { accounts }
    if (q.op !== 'feed') {
      globalThis.calls.push(q)
      if (q.op === 'link') return { accounts, destination: {
        kind: q.target === 'entity' ? 'userId' : 'artistId',
        term: ({ QI: 'A77', QQ: '00000000000077' })[q.source] ?? '77', name: '北岸'
      } }
      return { accounts }
    }
    if (q.feed === 'playlists') return { accounts, page: {
      items: [{ kind: 'playlist', key: 'private', title: '全视频收藏夹' }], more: false
    } }
    const bili = q.source === 'BI'
    const creator = bili || q.source === 'HK' || (q.source === 'NC' && q.feed === 'recentVideos')
    const artist = !creator && q.source !== 'FA'
    const items = [0, 1, 2].map(i => ({
      key: q.feed + '-' + i, kind: 'song', video: true, duration: 184, plays: 1600,
      title: i === 2 ? '海上日出 · Sunrise at sea '.repeat(8).trim() : ['山海之间', '远方'][i],
      subtitle: i === 2 ? '作者信息未公开' : q.source === 'FA' ? '发姐' : i === 1 && artist ? '远山 / 北岸' : '北岸',
      cover: 'light://theme/deepSea.jpg',
      media: { id: q.source + '-MV-' + String(i + 1).padStart(64, '0'), resourceId: String(i + 1) },
      ...(bili && { videoId: 'BV123456789' + i }),
      ...(creator && i !== 2 && { entity: 'userId' }),
      ...(artist && !i && { artistLink: '北岸' }),
      ...(artist && i === 1 && { artists: [{ name: '远山', linked: false }, { name: '北岸', linked: true }] })
    }))
    return { accounts, page: { items, more: false } }
  })
}

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-account-cards-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env, args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=1']
})
try {
  const page = await app.firstWindow()
  const main = await app.browserWindow(page)
  const failures = []
  page.on('pageerror', error => failures.push(error.message))
  await page.waitForSelector('main')
  const following = process.argv.includes('--following-dynamic')
  await app.evaluate(fixture, following)
  const settings = patch => page.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
  await settings({ language: 'zh', appearanceMode: 'dark', followOS: false, reduce: false,
    followSystemMotion: false, autoCheckUpdates: false })
  await page.reload()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await main.evaluate(win => win.setContentSize(1366, 768))
  await page.locator('.account-nav').first().waitFor()
  page.setDefaultTimeout(6000)
  const panel = page.locator('.account-content')
  const videoDetails = page.locator('.bili-details-dialog, .account-recording:has-text("视频详情")')
  let current
  const nav = async source => {
    current = source
    await page.locator('.account-nav[data-source="' + source + '"]').press('Enter')
  }
  const row = (feed, i = 0) => panel.locator('[data-item="' + feed + '-' + i + '"]')
  const button = (root, name) => root.getByRole('button', { name, exact: true })
  const detail = page.getByRole('menuitem', { name: '视频详情', exact: true })
  const calls = () => app.evaluate(() => globalThis.calls.splice(0))
  const focused = control => control.evaluate(el => el === document.activeElement)
  const waitFocus = control => control.evaluate(el => new Promise(resolve => {
    let n = 0
    const check = () => el === document.activeElement || ++n === 60
      ? resolve(el === document.activeElement) : requestAnimationFrame(check)
    check()
  })).then(ok => assert.ok(ok, 'Focus was not restored to ' + control))
  async function details(trigger, via) {
    await via()
    await videoDetails.waitFor()
    assert.equal(await videoDetails.count(), 1)
    await videoDetails.getByText('山海之间', { exact: true }).first().waitFor()
    await page.keyboard.press('Escape')
    await videoDetails.waitFor({ state: 'detached' })
    await waitFocus(trigger)
    assert.deepEqual(await calls(), [], 'details dispatched a playback or link action')
  }
  async function profileLink(card, target, artistIndex) {
    const author = card.locator('button.account-video-author')
    assert.equal(await author.count(), 1)
    assert.equal((await author.innerText()).trim(), '北岸')
    if (target === 'entity') await author.click()
    else await author.press('Enter')
    const dest = page.locator('.player-credit-page')
    await dest.waitFor()
    assert.equal(await dest.getAttribute('data-kind'), target === 'entity' ? 'userId' : 'artistId')
    const key = await card.getAttribute('data-item')
    assert.deepEqual((await calls()).map(q => [q.op, q.key, q.target, q.artistIndex]),
      [['link', key, target, artistIndex]])
    await button(dest, '返回').click()
    await waitFocus(author)
  }
  async function checkFeed(feed, target = 'entity') {
    const first = row(feed)
    const cover = first.locator('.video-poster')
    const title = first.locator('.account-video-title')
    await title.waitFor()
    assert.equal(await panel.locator('.video-actions [data-icon="videoInfo"]').count(), 0)
    assert.equal(await panel.locator('.video-actions [aria-label="视频详情"]').count(), 0)
    assert.equal(await row(feed, 2).locator('button.account-video-author').count(), 0)
    await row(feed, 2).getByText('作者信息未公开', { exact: true }).waitFor()
    await cover.hover()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.video-poster .video-launch')).opacity === '1')
    await title.hover()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.video-poster .video-launch')).opacity === '0')
    await cover.click()
    await panel.locator('.account-results[aria-busy=false]').waitFor()
    assert.deepEqual((await calls()).map(q => [q.source, q.op, q.key]), [[current, 'play', feed + '-0']])
    await details(title, () => title.click())
    if (target) await profileLink(first, target)
    else {
      assert.equal(await first.locator('button.account-video-author').count(), 0)
      await first.locator('.account-video-byline').click()
      assert.deepEqual(await calls(), [])
    }
    console.log('PASS cover, title, credit and unlinked credit', current, feed)
  }
  await nav('BI')
  await row('suggestedVideos').waitFor()
  await checkFeed('suggestedVideos')
  if (following) {
    await button(panel.locator('.recommendation-choices'), '关注动态').click()
    await checkFeed('followingDynamic')
  }
  const feed = following ? 'followingDynamic' : 'suggestedVideos'
  const selected = panel.locator('.video-card[data-picked]')
  for (const i of [0, 1]) {
    await row(feed, i).locator('.video-poster').click({ modifiers: ['Control'] })
    assert.equal(await selected.count(), i + 1)
  }
  await row(feed, 2).locator('.video-poster').click({ modifiers: ['Shift'] })
  assert.ok(await row(feed, 2).evaluate(el => el.hasAttribute('data-picked')))
  assert.deepEqual(await calls(), [], 'Range selection must not play or open the profile')
  await button(panel.locator('.account-tabs'), '收藏').click()
  await checkFeed('watchLater')
  await button(panel.locator('.account-tabs'), '记录').click()
  await checkFeed('recentVideos')
  await button(panel.locator('.account-tabs'), '收藏').click()
  await button(panel.locator('.recommendation-choices'), '我的收藏夹').click()
  await panel.locator('[data-item="private"] > button').first().click()
  await checkFeed('playlist')
  await nav('HK')
  await checkFeed('newVideos')
  await button(panel.locator('.recommendation-choices'), '首页推荐视频').click()
  await checkFeed('suggestedVideos')
  await nav('KG')
  await checkFeed('likedVideos', 'artist')
  await button(panel.locator('.recommendation-choices'), '收藏视频').click()
  await checkFeed('videos', 'artist')
  for (const source of ['QQ', 'QI']) {
    await nav(source)
    await checkFeed('videos', 'artist')
  }
  await nav('FA')
  await button(panel.locator('.account-tabs'), '推荐').click()
  await checkFeed('suggestedVideos', null)
  await button(panel.locator('.account-tabs'), '收藏').click()
  await checkFeed('videos', null)
  await nav('NC')
  await button(panel.locator('.account-tabs'), '推荐').click()
  await checkFeed('suggestedVideos', 'artist')
  await button(panel.locator('.recommendation-choices'), '关注歌手新 MV').click()
  await checkFeed('newVideos', 'artist')
  await button(panel.locator('.account-tabs'), '记录').click()
  await checkFeed('recentVideos')
  await button(panel.locator('.account-tabs'), '收藏').click()
  await checkFeed('videos', 'artist')
  await profileLink(row('videos', 1), 'artist', 1)
  const card = row('videos')
  const poster = card.locator('.video-poster')
  const title = card.locator('.account-video-title')
  const author = card.locator('.account-video-author')
  const next = row('videos', 1).locator('.video-poster')
  await poster.press('ArrowRight')
  assert.ok(await focused(next))
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.video-poster:focus-visible .video-launch')).opacity === '1')
  await next.press('ArrowLeft')
  assert.ok(await focused(poster))
  await page.keyboard.press('Tab')
  assert.ok(await focused(title))
  assert.ok(await title.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'))
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.video-poster .video-launch')).opacity === '0')
  await title.press('ArrowRight')
  assert.ok(await focused(row('videos', 1).locator('.account-video-title')))
  await page.keyboard.press('ArrowLeft')
  assert.ok(await focused(title))
  await page.keyboard.press('End')
  const lastTitle = row('videos', 2).locator('.account-video-title')
  assert.ok(await focused(lastTitle))
  const hint = page.getByRole('tooltip').filter({ hasText: 'Sunrise at sea' })
  await hint.waitFor()
  assert.equal(await hint.textContent(), await lastTitle.getAttribute('data-tip'))
  await page.keyboard.press('Home')
  assert.ok(await focused(title))
  await page.keyboard.press('Tab')
  assert.ok(await focused(author))
  await author.press('ArrowRight')
  assert.ok(await focused(row('videos', 1).locator('.account-video-author')))
  await page.keyboard.press('ArrowRight')
  assert.ok(await focused(row('videos', 2).locator('.video-poster')))
  await author.press('Shift+F10')
  await detail.waitFor()
  await page.keyboard.press('Escape')
  await waitFocus(author)
  await details(title, () => title.press('Enter'))
  await details(title, () => title.press('Space'))
  await details(title, async () => {
    await title.click({ button: 'right' })
    await detail.click()
  })
  for (const press of ['Enter', 'Space', 'double']) {
    if (press === 'double') await poster.dblclick()
    else await poster.press(press)
    await panel.locator('.account-results[aria-busy=false]').waitFor()
    assert.deepEqual((await calls()).map(q => [q.op, q.key]), [['play', 'videos-0']], press)
  }
  console.log('PASS Tab, arrows, Home/End, long tooltip, Enter, Space, Shift+F10, context menu, double click, Ctrl/Shift')

  for (const [width, height, zoom, en] of [
    [2560, 1440, 1, true], [1920, 1080, 1, false],
    [1366, 768, 1, false], [1180, 800, 1.25, true], [1024, 720, 1.5, false],
    [920, 650, 1.75, true], [690, 490, 2, true]
  ]) {
    await settings({ language: en ? 'en' : 'zh', appearanceMode: en ? 'light' : 'dark', reduce: zoom === 2 })
    await main.evaluate((win, [w, h, z]) => {
      win.setContentSize(w, h)
      win.webContents.setZoomFactor(z)
    }, [width, height, zoom])
    await page.waitForFunction(z => Math.abs(devicePixelRatio - z) < 0.02, zoom)
    await page.mouse.move(2, 2)
    await page.waitForTimeout(320)
    const long = row('videos', 2).locator('.account-video-title')
    assert.ok((await long.getAttribute('data-tip')).includes('Sunrise at sea'))
    for (const control of [title, author, long]) {
      const style = () => control.evaluate(el => {
        const css = getComputedStyle(el)
        return [css.color, css.textDecorationLine, css.backgroundColor, css.opacity]
      })
      const idle = await style()
      await control.hover()
      await page.waitForTimeout(280)
      assert.notDeepEqual(await style(), idle, 'Missing hover feedback on ' + control)
      assert.ok(await control.evaluate(el => {
        const card = el.closest('.video-card').getBoundingClientRect()
        const b = el.getBoundingClientRect()
        return b.width > 0 && b.height > 0 && b.left >= card.left - 1 && b.right <= card.right + 1 &&
          b.bottom <= card.bottom + 1 && el.scrollHeight <= el.clientHeight + 1
      }), 'Clipped caption at ' + zoom)
      await page.mouse.move(2, 2)
      await page.waitForTimeout(280)
      assert.deepEqual(await style(), idle)
    }
    if (process.env.LM_ACCOUNT_SHOTS) {
      mkdirSync(process.env.LM_ACCOUNT_SHOTS, { recursive: true })
      await title.hover()
      await page.waitForTimeout(280)
      const image = await main.evaluate(async win => (await win.webContents.capturePage()).toPNG())
      writeFileSync(join(process.env.LM_ACCOUNT_SHOTS, 'account-card-' + width + '-' + zoom + '.png'), Buffer.from(image))
    }
    console.log('PASS captions', { width, height, zoom, en }, await page.evaluate(() =>
      ({ css: [innerWidth, innerHeight], workArea: [screen.availWidth, screen.availHeight], dpr: devicePixelRatio })))
  }
  assert.deepEqual(failures, [])
} finally {
  await app.close()
}
