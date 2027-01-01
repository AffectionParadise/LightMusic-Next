import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

await using temp = await temporaryProfile('lightmusic-catalogue-')
const profile = temp.path
const executablePath = process.env.PACKAGED_EXE && resolve(process.env.PACKAGED_EXE)
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  executablePath,
  args: [...(executablePath ? [] : [resolve('.')]), '--mute-audio'],
  cwd: executablePath ? profile : resolve('.'),
  env
})
await using session = ownApplication(app)
const page = await session.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.setDefaultTimeout(7000)
const button = (name) => page.getByRole('button', { name, exact: true }).first()
const snapshot = async (name) => {
  if (shots) await page.screenshot({ path: join(shots, name + '.png') })
}
try {
  await page.waitForSelector('main')
  const report = await page.evaluate(() => window.light.developerInfo())
  assert.equal(report.packaged, !!executablePath)
  console.log('runtime', report)
  if (process.argv.includes('--missing-assets')) {
    assert.ok(executablePath)
    assert.equal(report.resources.icons, false)
    assert.equal(report.resources.themes, false)
    assert.equal(report.resources.updater, false)
    assert.equal(report.resources.captions, false)
    if (report.platform === 'win32') assert.equal(report.resources.gstreamer, false)
    assert.equal(report.resources.dictionary, true)
  } else if (executablePath) {
    assert.ok(Object.values(report.resources).every(Boolean))
    assert.equal(
      await page.evaluate(async () => {
        const image = new Image()
        image.src = 'light://theme/autumn.jpg'
        await image.decode()
        return image.naturalWidth > 0
      }),
      true
    )
  }
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().endsWith('#main'))
      .setContentSize(950, 650)
    globalThis.fetch = async (input) => {
      const url = new URL(input.url || input)
      if (url.pathname === '/luna/search-block')
        return Response.json({
          suggest_words: [{ keyword: '推荐内容' }],
          search_chart_block: { charts: [{ title: '热搜榜', content: [{ keyword: '春天的故事' }] }] }
        })
      const song = { id: '9101', name: '空山', duration: 126000, artists: [{ name: '云海' }] }
      if (url.pathname.startsWith('/luna/pc/charts/'))
        return Response.json({ chart: { track_ranks: [{ track: song }] } })
      if (url.pathname.startsWith('/luna/pc/albums/')) return Response.json({ tracks: [song] })
      if (url.pathname === '/api/toplist')
        return Response.json({
          code: 200,
          list: [{ id: 657, name: '山海榜', trackCount: 80, updateFrequency: '周三更新' }]
        })
      if (url.hostname === 'movie.douban.com')
        return new Response(
          '<span class="count">共 7 张</span><ul class="poster-col3"><li class="cover"><img src="https://img.doubanio.com/test.jpg"></li></ul>'
        )
      if (url.hostname === 'www.duitang.com')
        return Response.json({
          status: 1,
          data: { object_list: [{ photo: { path: 'https://a.dtstatic.com/picture.jpg' } }] }
        })
      return new Response('', { status: 503 })
    }
  })
  // 避免覆盖用户剪贴板。
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async (text) => {
        window.testCopy = text
      }
    })
  })
  await button('设置').click()
  const dev = page.locator('.pref-grid nav button').filter({ hasText: '开发者' })
  await dev.press('Enter')
  await page.locator('.dev-versions').waitFor()
  await button('复制诊断摘要').click()
  assert.deepEqual(JSON.parse(await page.evaluate(() => window.testCopy)), report)
  await button('重新检查').click()
  await page.locator('.dev-report[aria-busy="false"]').waitFor()
  await snapshot('developer')
  if (!process.argv.includes('--missing-assets')) {
    if (process.argv.includes('--devtools')) {
      const opened = app.evaluate(
        ({ BrowserWindow }) =>
          new Promise((resolve) => {
            const view = BrowserWindow.getAllWindows().find((w) =>
              w.webContents.getURL().endsWith('#main')
            ).webContents
            const timer = setTimeout(() => resolve(false), 5000)
            view.once('devtools-opened', () => {
              clearTimeout(timer)
              view.closeDevTools()
              resolve(true)
            })
          })
      )
      await button('打开开发者工具').click()
      assert.equal(await opened, true)
    }
    await button('播放引擎诊断').click()
    await page.locator('.pref-content h3').filter({ hasText: '播放引擎' }).waitFor()
    await dev.click()
    await button('完成').click()
    await page.locator('aside .nav').filter({ hasText: '搜索' }).click()
    const select = page.getByLabel('搜索音源', { exact: true })
    const mode = page.getByLabel('搜索类型', { exact: true })
    await select.selectOption('QS')
    await page.locator('.trending-terms').getByText('春天的故事').waitFor()
    assert.equal(await page.locator('.trending-terms button').count(), 1)
    const open = async (kind, label, source, id) => {
      if (kind === 'rankId') await mode.selectOption(kind)
      else {
        const tab = page.locator('button[data-kind="' + kind + '"]')
        await tab.waitFor()
        if ((await tab.getAttribute('aria-pressed')) !== 'true') await tab.click()
      }
      await select.selectOption(source)
      const input = page.getByLabel('输入' + label + ' ID', { exact: true })
      await input.fill(id)
      await input.press('Enter')
    }
    const header = page.locator('.playlist-summary')
    await open('rankId', '榜单', 'QS', '7036274230471712007')
    await header.locator('h2').filter({ hasText: '热歌榜' }).waitFor()
    // 汽水榜单返回完整快照，数量为总数。
    await header.getByText('1 首', { exact: true }).waitFor()
    assert.match(await header.innerText(), /每周四更新/)
    assert.equal(await header.locator('.playlist-owner').count(), 0)
    await header.getByRole('button', { name: '收藏榜单' }).click()
    await header.locator('.playlist-save[aria-pressed="true"]').waitFor()
    await header.locator('[data-tip*="刷新榜单资料"]').click()
    await header.locator('.playlist-save[aria-pressed="true"]').waitFor()
    await snapshot('chart')
    await page.locator('.result-back').hover()
    await page.getByRole('tooltip').filter({ hasText: '返回' }).waitFor()
    await button('返回').click()
    await open('albumId', '专辑', 'QS', '9101')
    await header.getByText('专辑', { exact: true }).waitFor()
    await header.getByText('1 首', { exact: true }).waitFor()
    assert.equal(await header.locator('.playlist-save').count(), 0)
    await button('返回').click()
    await open('albumId', '专辑', 'DT', '9102')
    await header.getByText('图集', { exact: true }).waitFor()
    await header.getByText('已载入 1 张图片').waitFor()
    await button('返回').click()
    await open('radioId', '电台', 'DB', '9103')
    await header.getByText('电影', { exact: true }).waitFor()
    await header.getByText('7 张图片', { exact: true }).waitFor()
    const rank = await page.evaluate(() => window.light.rankInfo('NC', '657'))
    assert.equal(rank.tracks, 80)
    assert.equal(rank.item.name, '山海榜')
    assert.equal(rank.item.kind, 'rank')
    await assert.rejects(page.evaluate(() => window.light.rankInfo('NC', 'invalid/id')))
    await assert.rejects(page.evaluate(() => window.light.rankInfo('DT', '657')))
  }
  assert.deepEqual(errors, [])
  console.log(
    process.argv.includes('--missing-assets')
      ? 'PASS missing resources reported'
      : 'PASS developer diagnostics and catalogue headers'
  )
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-520), errors)
  await snapshot('failed')
  throw error
}
