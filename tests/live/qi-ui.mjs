// Run after npm run build. Isolated, muted, with public Qianqian data only.
import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import assert from 'node:assert/strict'

const root = realpathSync(tmpdir())
const profile = mkdtempSync(join(root, 'qi-check-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
let step = 'launch'
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  w.setDefaultTimeout(20000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  await w.waitForSelector('main')
  const nav = (label) => w.locator('aside .nav').filter({ hasText: label }).first().click()
  const ready = () => w.locator('.catalogue-scroll[aria-busy="false"]').waitFor()
  const rows = w.locator('.resource-song')
  const cards = w.locator('.catalogue-scroll .tile')
  const panel = w.locator('.categories[role="group"]')
  const button = (name) => panel.getByRole('button', { name, exact: true })
  const back = () => w.locator('.result-back').first().click()

  async function search(kind, value) {
    step = 'search ' + kind
    await nav('搜索')
    if (!kind.endsWith('Id') && (await w.locator('.lookup-return:visible').count()))
      await w.locator('.lookup-return:visible').first().click()
    const tab = w.locator('button[data-kind="' + kind + '"]:visible')
    if (await tab.count()) await tab.first().click()
    else await w.getByLabel('搜索类型', { exact: true }).selectOption(kind)
    await w.getByLabel('搜索音源', { exact: true }).selectOption('QI')
    const field = w.locator('input[role="combobox"]:visible').first()
    await field.fill(value)
    await field.press('Enter')
  }
  await search('artistId', 'https://music.taihe.com/artist/2517')
  await rows.first().waitFor()
  await ready()
  console.log('PASS old artist', await rows.count())
  await back()
  await search('albumId', 'https://music.taihe.com/album/P10004145875')
  await rows.first().waitFor()
  await ready()
  assert.equal(await rows.count(), 10)
  console.log('PASS album', await rows.count())
  await back()
  await search('playlistId', 'https://music.taihe.com/songlist/309519')
  await rows.first().waitFor()
  await ready()
  console.log('PASS playlist', await rows.count())
  await back()
  await search('artist', '赵雷')
  step = 'open overview'
  await button('综合搜索').click()
  step = 'overview results'
  await ready()
  await rows.first().waitFor()
  await cards.first().waitFor()
  console.log('PASS overview', await rows.count(), await cards.count())
  await back()
  await back()
  step = 'recommendations'
  await nav('推荐')
  await w.getByLabel('推荐音源', { exact: true }).selectOption('QI')
  const features = w.locator('.source-features')
  const item = (name) => w.getByRole('menuitem', { name, exact: true })
  await features.waitFor()
  await ready()
  for (const [label, list] of [
    ['随机电台', rows],
    ['首页推荐', cards],
    ['推荐歌手', cards],
    ['精选视频', rows]
  ]) {
    step = label
    await features.press('ArrowDown')
    await item(label).press('Enter')
    await item(label).waitFor({ state: 'hidden' })
    await ready()
    await list.first().waitFor()
    if (label === '随机电台') {
      await w.locator('.catalogue-scroll').evaluate((el) => {
        el.scrollTop = el.scrollHeight
      })
      await rows.nth(50).waitFor()
    }
    console.log('PASS', step, await list.count())
    await back()
    await features.waitFor()
  }

  step = 'keyboard, language and narrow layout'
  await features.press('ArrowDown')
  assert.ok(await item('随机电台').evaluate((e) => document.activeElement === e))
  await w.keyboard.press('ArrowDown')
  assert.ok(await item('首页推荐').evaluate((e) => document.activeElement === e))
  await w.keyboard.press('Escape')
  assert.ok(await features.evaluate((e) => document.activeElement === e))
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day' } }))
  await w.getByRole('button', { name: 'Source highlights' }).click()
  await item('Featured videos').waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(
      (w) => !w.isDestroyed() && w.webContents.getURL().includes('index.html')
    )
    if (!win) throw Error('main window')
    win.setSize(840, 670)
  })
  await w.waitForFunction(() => window.innerWidth <= 900)
  assert.ok(
    await item('Random radio').evaluate(
      (e) => e.parentElement.scrollWidth <= e.parentElement.clientWidth + 1
    )
  )
  assert.deepEqual(errors, [])
  console.log('PASS', step, await w.evaluate(() => innerWidth))
} catch (error) {
  console.log('FAIL', step, error.name)
  const w = app?.windows()[0]
  if (w)
    console.log(
      'visible results',
      await w.evaluate(() => ({
        buttons: [...document.querySelectorAll('.categories button, .source-feature-menu button')]
          .slice(0, 8)
          .map((el) => el.textContent.slice(0, 14)),
        songs: document.querySelectorAll('.resource-song').length,
        cards: document.querySelectorAll('.catalogue-scroll .tile').length,
        search: document.querySelector('input[role="combobox"]')?.getAttribute('aria-label')
      }))
    )
  process.exitCode = 1
} finally {
  await app?.close()
  if (dirname(realpathSync(profile)) === root && basename(profile).startsWith('qi-check-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
