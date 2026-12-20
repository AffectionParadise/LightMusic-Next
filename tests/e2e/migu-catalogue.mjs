// Opt-in real catalogue smoke test. No user profile, account, audio or downloads.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

const profile = mkdtempSync(join(tmpdir(), 'LightMusic-MG-ui-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  w.setDefaultTimeout(15000)
  await w.waitForSelector('main')
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { pageSize: 30, autoSwitch: false, downloadSwitch: false, javaResolvers: false }
    })
  )
  const nav = (label) => w.locator('aside .nav').filter({ hasText: label }).click()
  const picker = (name) => w.getByLabel(name, { exact: true }).selectOption('MG')
  const submit = async (term) => {
    const input = w.locator('.search-page input:visible').first()
    await input.fill(term)
    await input.press('Enter')
  }
  const more = async (selector) => {
    const rows = w.locator(selector)
    await rows.first().waitFor()
    const before = await rows.count()
    const scrollable = await rows.first().evaluate((el) => {
      for (let p = el; p; p = p.parentElement) {
        if (
          p.scrollHeight > p.clientHeight + 10 &&
          ['auto', 'scroll'].includes(getComputedStyle(p).overflowY)
        ) {
          p.scrollTop = p.scrollHeight
          return true
        }
      }
      return false
    })
    assert(scrollable, selector)
    await rows.nth(before).waitFor({ state: 'attached' })
    console.log(selector, before, '→', await rows.count())
  }
  const select = (kind) =>
    w
      .locator('.search-page [data-kind=' + kind + ']')
      .first()
      .click()
  const detail = async () => {
    await w.locator('.resource-song').first().waitFor()
    assert((await w.locator('.playlist-name h2').first().innerText()).trim())
  }
  const back = () => w.getByRole('button', { name: 'Back', exact: true }).first().click()
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await nav('搜索')
  await picker('搜索音源')
  await submit('周杰伦')
  const row = '.search-page .track.item'
  await w
    .locator(row + ' button.credit')
    .first()
    .click()
  await detail()
  await w.locator('.profile-tabs button').filter({ hasText: 'MV' }).first().click()
  await more('.video-poster')
  await back()
  await w
    .locator(row + ' button[data-tip^="查看专辑"]')
    .first()
    .click()
  await detail()
  await back()
  for (const kind of ['album', 'playlist']) {
    await select(kind)
    const tile = '.search-page [data-result-id^="MG-' + kind + '-"]'
    await more(tile)
    await w
      .locator(tile + ' button')
      .first()
      .click()
    await detail()
    await back()
  }
  await select('mv')
  await more('.search-page .video-poster')
  await select('lyricSearch')
  await submit('我')
  await more('.search-page mark')
  await nav('推荐')
  await picker('推荐音源')
  const latest = w.locator('.browse-nav').getByText('最新歌单', { exact: true })
  if (await latest.count()) await latest.click()
  else {
    await w.locator('.browse-nav .browse-more').click()
    await w.getByRole('menuitemradio', { name: '最新歌单', exact: true }).click()
  }
  await w.locator('.browse-nav').getByText('最新歌单', { exact: true }).first().waitFor()
  await more('.tile[data-result-id^="MG-playlist-"]')
  await w.locator('.tile button').first().click()
  await detail()
  const owner = w.locator('.playlist-owner button').first()
  await owner.waitFor()
  const name = (await owner.innerText()).trim()
  const title = (await w.locator('.playlist-name h2').first().innerText()).trim()
  await owner.click()
  const card = w.getByLabel('用户资料', { exact: true })
  await card.waitFor()
  assert((await card.locator('h2').innerText()).trim() === name)
  assert((await card.locator('.profile-comment p').innerText()).trim() === title)
  const avatar = card.locator('img[role=button]')
  await avatar.waitFor()
  assert((await avatar.getAttribute('src')).startsWith('light://art/avatar-'))
  await avatar.click()
  await w.locator('.photo-view').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.photo-view').waitFor({ state: 'hidden' })
  await back()
  await detail()
  assert((await w.locator('.playlist-name h2').first().innerText()).trim() === title)
  console.log('PASS Migu public playlist creator, avatar and back')
  assert.deepEqual(errors, [])
  console.log('PASS Migu navigation, lyric matches and lazy loading')
} finally {
  await app?.close()
  if (profile.startsWith(join(tmpdir(), 'LightMusic-MG-ui-')))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
