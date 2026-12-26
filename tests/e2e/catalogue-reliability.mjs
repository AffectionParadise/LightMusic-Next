// Default: catalogue fixtures. --live: real Haokan share-link routing, metadata only.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const live = process.argv.includes('--live')
for (const language of ['zh', 'en']) {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-catalogue-'))
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {},
      lists: [],
      queue: [],
      prefs: {
        language,
        languageSystem: false,
        autoCheckUpdates: false,
        autoResume: false,
        hotSearch: false,
        suggest: false,
        rememberSources: false,
        reduce: true
      }
    })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  try {
    const page = await app.firstWindow()
    await page.locator('main').waitFor()
    await app.evaluate(({ BrowserWindow }, live) => {
      BrowserWindow.getAllWindows()[0].setContentSize(940, 680)
      if (live) return
      globalThis.fetch = async (input) => {
        const { hostname, pathname, searchParams } = new URL(input)
        if (hostname === 'search-api.yinyuetai.com')
          throw new TypeError('failed', { cause: { code: 'ENOTFOUND' } })
        if (hostname === 'video-api.yinyuetai.com') {
          const row = {
            id: searchParams.get('playlistId'),
            title: 'KCON',
            privacy: 1,
            videos: [{ id: '99', title: 'KCON Demo', fullClip: { videoId: '99', duration: 70 } }]
          }
          return Response.json({ code: 0, data: pathname.endsWith('playlist/get') ? row : [] })
        }
        if (hostname === 'haokan.baidu.com' && pathname === '/web/video/feed')
          return Response.json({
            data: { response: { videos: [{ id: '1004', title: 'Home Only', duration: 70 }] } }
          })
        if (hostname === 'haokan.baidu.com')
          return Response.json(
            pathname.includes('ui-search')
              ? { data: { anti: true } }
              : { apiData: { response: { video: [{ vid: '1003', title: 'KCON Example', duration: 70 }] } } }
          )
        if (hostname === 'www.baidu.com') return new Response('restricted')
        return new Response(null, { status: 404 })
      }
    }, live)
    await page
      .locator('aside .nav')
      .filter({ hasText: language === 'zh' ? '搜索' : 'Search' })
      .first()
      .click()
    await page.locator('.lookup-tabs button[data-kind]').first().press('Shift+F10')
    const entry = page.getByRole('menuitem', { name: /^MV$|^Videos?$|Music Videos/i })
    if (!(await entry.count())) console.log('menu', await page.getByRole('menuitem').allTextContents())
    await entry.first().click({ timeout: 3000 })
    if (live) {
      await page.locator('.search-page .source-picker select').first().selectOption('HK')
      const input = page.locator('.search-field input').first()
      const id = '10115130200738771389'
      await input.fill(language === 'zh' ? 'https://haokan.baidu.com/v?vid=' + id : 'vid:' + id)
      await input.press('Enter')
      const row = page.getByText(/虹猫蓝兔欢乐儿歌/)
      await row.waitFor()
      assert.equal(await row.count(), 1)
      console.log('PASS HK native input', language)
      continue
    }
    for (const source of ['YY', 'HK']) {
      await page.locator('.search-page .source-picker select').first().selectOption(source)
      const input = page.locator('.search-field input').first()
      await input.fill('KCON')
      await input.press('Enter')
      const status = page
        .locator('[role=status]')
        .filter({ hasText: source === 'YY' ? /精选悦单|selected playlists/i : /公开索引|public index/i })
        .first()
      await status.waitFor({ timeout: 5000 }).catch(async (err) => {
        console.log((await page.locator('main').innerText()).slice(-260))
        throw err
      })
      await page
        .getByText(source === 'YY' ? 'KCON Demo' : 'KCON Example', { exact: true })
        .first()
        .waitFor({ timeout: 4000 })
      assert.ok(
        await status.evaluate(
          (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1
        )
      )
      if (source === 'HK') {
        assert.match(await status.innerText(), /首页推荐|home feed/i)
        await input.fill('Home')
        await input.press('Enter')
        await page.getByText('Home Only', { exact: true }).first().waitFor({ timeout: 4000 })
        await status.waitFor({ timeout: 5000 })
        assert.equal(await page.getByText('KCON Example', { exact: true }).count(), 0)
      }
      console.log('PASS', source, language, 'limited search notice')
    }
  } finally {
    await app.close()
  }
}
