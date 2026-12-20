// Real public catalogue and renderer. Use a new library, no playback.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-xm-host-'))
const shots = resolve('.scratch/runs/xm-host')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1']
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(16000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  const resize = async (width) => {
    await app.evaluate(
      ({ BrowserWindow }, width) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().includes('index.html'))
          .setContentSize(width, 740),
      width
    )
    await w.waitForFunction((width) => Math.abs(innerWidth - width) < 3, width)
  }
  await w.waitForSelector('main')
  await resize(1120)
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索类型', { exact: true }).selectOption('userId')
  await w.getByLabel('搜索音源', { exact: true }).selectOption('XM')
  const q = w.getByLabel('输入用户 ID', { exact: true })
  const uid = '47581300'
  await q.fill(uid)
  await q.press('Enter')
  const scroll = w.locator('.catalogue-scroll:visible')
  const nav = scroll.locator('.profile-tabs')
  const tabs = nav.getByRole('button')
  const ready = () => w.locator('.catalogue-scroll[aria-busy=false]:visible').waitFor()
  const card = scroll.locator('.playlist-summary')
  await nav.waitFor()
  await ready()
  await card.getByText(uid, { exact: false }).first().waitFor()
  const host = await card.elementHandle()
  const labels = ['声音升序', '声音降序', '专辑', '订阅', '关注', '粉丝', '相关推荐']
  assert.deepEqual(await tabs.allTextContents(), labels)
  const check = async (index) => {
    await ready()
    assert.equal(await nav.locator('[aria-pressed=true]').textContent(), labels[index])
    assert(await host.evaluate((el) => el.isConnected))
    assert.equal(await scroll.getByText(/速览|Host preview/).count(), 0)
    assert.equal(await scroll.locator('.xm-panel .segment-nav').count(), 0)
    const count = await scroll.locator('.tile,.resource-song').count()
    console.log(
      labels[index],
      count,
      (await scroll.locator('.detail-feedback,.empty').allTextContents()).join(' ').slice(0, 65)
    )
    assert(count > 0, labels[index])
  }
  await check(0)
  await scroll.screenshot({ path: join(shots, 'host.png'), animations: 'disabled' })
  for (let i = 1; i < labels.length; i++) {
    await tabs.nth(i).click()
    await check(i)
  }
  await nav.screenshot({ path: join(shots, 'tabs.png'), animations: 'disabled' })
  await scroll.locator('.tile > button').first().click()
  await nav.getByRole('button', { name: '升序', exact: true }).waitFor()
  await ready()
  await card.getByText('专辑', { exact: true }).first().waitFor()
  await w.locator('.result-back:visible').first().click()
  await nav.getByRole('button', { name: '相关推荐', exact: true }).waitFor()
  await ready()
  assert.equal(await nav.locator('[aria-pressed=true]').textContent(), '相关推荐')
  await card.getByText(uid, { exact: false }).first().waitFor()
  await card
    .getByText(/张专辑/)
    .first()
    .waitFor()
  assert((await scroll.locator('.tile').count()) > 0)
  await resize(720)
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day' } }))
  await nav.getByRole('button', { name: 'Recommended', exact: true }).waitFor()
  assert.equal(await nav.locator('[aria-pressed=true]').textContent(), 'Recommended')
  await w.waitForFunction(() => {
    const group = document.querySelector('.profile-tabs')
    const button = group?.querySelector('[aria-pressed=true]')
    if (!button) return false
    const item = button.getBoundingClientRect()
    const row = group.getBoundingClientRect()
    return item.right <= row.right + 1 && item.left >= row.left - 1
  })
  await tabs.last().focus()
  await tabs.last().press('ArrowLeft')
  assert(await tabs.nth(5).evaluate((el) => document.activeElement === el))
  await tabs.nth(5).press('ArrowRight')
  assert(await tabs.last().evaluate((el) => document.activeElement === el))
  await tabs.last().press('Home')
  assert(await tabs.first().evaluate((el) => document.activeElement === el))
  await tabs.first().press('End')
  assert(await tabs.last().evaluate((el) => document.activeElement === el))
  assert.equal(await nav.locator('[aria-pressed=true]').textContent(), 'Recommended')
  assert.equal(await scroll.evaluate((el) => el.scrollWidth - el.clientWidth), 0)
  await scroll.screenshot({ path: join(shots, 'english.png'), animations: 'disabled' })
  assert.deepEqual(errors, [])
  console.log('PASS single host navigation, real recommendations, English and keyboard at 720px')
} finally {
  await app.close()
}
