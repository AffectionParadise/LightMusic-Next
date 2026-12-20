import { recommendationTab } from './recommendation-tab.mjs'
// Live smoke test. Use an isolated profile and public catalogue entries only.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-qq-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  w.setDefaultTimeout(15000)
  await w.waitForSelector('main')
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((x) => x.isVisible())
      ?.setSize(960, 680)
  )
  await w.emulateMedia({ reducedMotion: 'reduce' })
  const btn = (name) => w.getByRole('button', { name, exact: true })
  const select = async (kind) => {
    // A reload keeps the last search mode. Wide windows can show all the
    // ID choices directly, with no overflow selector.
    const leaveId = w.locator('.lookup-return:visible')
    if (!kind.endsWith('Id') && await leaveId.count()) await leaveId.click()
    const direct = w.locator('.lookup-tabs button[data-kind="' + kind + '"]:visible')
    if (await direct.count()) await direct.click()
    else await w.getByLabel('搜索类型', { exact: true }).selectOption(kind)
    await w.getByLabel('搜索音源', { exact: true }).selectOption('QQ')
  }
  const find = async (label, text) => {
    const input = w.getByLabel(label, { exact: true })
    await input.fill(text)
    await input.press('Enter')
  }
  const song = w.locator('.resource-song').filter({ hasText: '晴天' }).first()
  const menu = async (label) => {
    await song.hover()
    await song.locator('.resource-more').click()
    await w.getByRole('menuitem', { name: label, exact: true }).click()
  }
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await select('albumId')
  await find('输入专辑 ID', '8220')
  await song.waitFor()
  assert.equal(await w.locator('.playlist-name h2').innerText(), '叶惠美')
  console.log('Numeric album OK')
  await menu('相关推荐')
  const group = w.locator('.qq-actions')
  await group.waitFor()
  assert(await group.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  for (const [name, selector] of [
    ['制作名单与发行资料', '.qq-facts dd'],
    ['时刻评论', '.qq-facts dd'],
    ['其他版本', '.resource-song'],
    ['换一批歌单', '.tile']
  ]) {
    await group.getByText('换一批歌单', { exact: true }).waitFor()
    const action = group.getByText(name, { exact: true })
    await action.focus()
    await action.press('Enter')
    if (name !== '换一批歌单') await group.waitFor({ state: 'hidden' })
    await w.locator(selector).first().waitFor()
    if (name === '制作名单与发行资料') await w.locator('.qq-facts dt').filter({ hasText: '作词' }).waitFor()
    console.log(name, await w.locator(selector).count())
    if (name !== '换一批歌单') await btn('Back').click()
    await group.waitFor()
  }
  await btn('Back').click()
  await song.waitFor()
  await menu('查看曲谱')
  await w.locator('.tool-row').first().click()
  await w.waitForFunction(() => document.querySelector('.score-view img')?.naturalWidth > 0)
  console.log('Sheet decoded')
  await w.getByRole('dialog', { name: '曲谱' }).getByRole('button', { name: '关闭', exact: true }).click()
  await w.reload()
  await w.waitForSelector('main')
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await select('programSearch')
  await find('搜索节目', '故事')
  await btn('节目专辑').click()
  await w.locator('.tile').first().waitFor()
  console.log('Show albums', await w.locator('.tile').count())
  await w.reload()
  await w.waitForSelector('main')
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await select('rankId')
  await find('输入榜单 ID', '26')
  await w.locator('.resource-song[data-tip*="排名 1"]').first().waitFor()
  console.log('Chart position OK')
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  await w.getByLabel('推荐音源', { exact: true }).selectOption('QQ')
  const feed = w.locator('.browse-nav').getByText('推荐歌单', { exact: true })
  if (await feed.count()) await feed.click()
  else {
    await w.locator('.browse-nav .browse-more').click()
    await w.getByRole('menuitemradio', { name: '推荐歌单', exact: true }).click()
  }
  await recommendationTab(w, '音乐雷达')
  await w.locator('.resource-song').first().waitFor()
  console.log('Radar', await w.locator('.resource-song').count())
  await recommendationTab(w, '更多推荐歌单')
  await w.locator('.tile').first().waitFor()
  console.log('Feed', await w.locator('.tile').count())
  await w.reload()
  await w.waitForSelector('main')
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await select('artistId')
  await find('输入歌手 ID', '0025NhlN2yWrP4')
  const tab = async (label) => w.locator('.profile-tabs').getByText(label, { exact: true }).click()
  await tab('歌手写真')
  await w.waitForFunction(() => document.querySelector('.photo-grid img')?.naturalWidth > 0)
  console.log('Photos', await w.locator('.photo-grid img').count())
  await tab('MV')
  await w.locator('.video-card').first().waitFor()
  await w.locator('.qq-actions button[aria-pressed="false"]').first().click()
  await w.locator('.video-card').first().waitFor()
  console.log('Filtered MVs', await w.locator('.video-card').count())
  assert.equal(await w.locator('.qq-actions [aria-pressed=true]').count(), 1)
  await tab('专辑')
  await btn('录音室专辑').waitFor()
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'en', appearanceMode: 'dark' } })
  )
  await btn('Studio albums').click()
  await w.locator('.tile').first().waitFor()
  console.log('Studio albums', await w.locator('.tile').count())
  await btn('Back').click()
  await w.locator('.profile-tabs').waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  profile.remove()
}
