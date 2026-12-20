import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
const profile = mkdtempSync(join(tmpdir(), '轻音 线上 '))
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  w.on('pageerror', (e) => console.log('page', e.message))
  w.setDefaultTimeout(18000)
  mkdirSync('.scratch/runs/screenshots', { recursive: true })
  const snap = (name) => w.screenshot({ path: resolve('.scratch/runs/screenshots/' + name + '.png') })
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  await click('搜索')
  const box = w.getByPlaceholder('搜索在线歌曲')
  await box.fill('夜曲')
  await box.press('Enter')
  await w.locator('[data-track]').first().waitFor()
  await snap('search')
  console.log('search OK')
  await click('推荐')
  await w.locator('.tile').first().waitFor()
  await w.waitForTimeout(2400)
  console.log(
    'covers',
    await w
      .locator('.tile img')
      .evaluateAll(
        (images) => images.filter((i) => i.src.startsWith('light://art/') && i.naturalWidth > 0).length
      )
  )
  await snap('discover')
  console.log('charts', await w.locator('.tile').count())
  await w.locator('.tile>button').first().click()
  await w.locator('.resource-song').first().waitFor()
  console.log('playlist', await w.locator('.resource-song').count())
  await snap('playlist')
  await w.locator('.resource-song .song').first().click()
  await w
    .locator('.resource-song .song')
    .nth(2)
    .click({ modifiers: ['Shift'] })
  if ((await w.locator('.resource-song.selected').count()) !== 3) throw Error('Batch selection')
  await click('新歌')
  await w.waitForFunction(() => document.querySelector('.discoveryTitle strong')?.textContent === '新歌')
  await click('榜单')
  await w.locator('.resource-song').nth(99).waitFor()
  console.log('Category history and shift selection OK')
  await click('新歌')
  await w.waitForFunction(() => document.querySelector('.discoveryTitle strong')?.textContent === '新歌')
  const firstRow = w.locator('.resource-song').first()
  const previousTitle = await firstRow.locator('.song strong').innerText()
  await firstRow.locator('.resource-more').click()
  await w.getByRole('menuitem', { name: '歌曲评论' }).click()
  const panel = w.getByRole('dialog', { name: '评论' })
  await panel.locator('.body p').first().waitFor()
  if (await panel.locator('.body button').count()) throw Error('Comment request failed')
  await panel.getByRole('button', { name: '热门' }).click()
  await w.waitForFunction(() => document.querySelector('.comment-panel .body')?.textContent !== '…')
  if (await panel.locator('.body button').count()) throw Error('Hot comment request failed')
  await w.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  await firstRow.locator('.resource-more').click()
  await w.getByRole('menuitem', { name: '相关推荐' }).click()
  await w.waitForFunction(() =>
    document.querySelector('.discoveryTitle strong')?.textContent?.startsWith('相关推荐')
  )
  await w.keyboard.press('Alt+ArrowLeft')
  await w.waitForFunction(() => document.querySelector('.discoveryTitle strong')?.textContent === '新歌')
  if ((await firstRow.locator('.song strong').innerText()) !== previousTitle)
    throw Error('Returned to wrong item')
  console.log('PASS comments, top comments, related items and back')
  const ids = await w.locator('.resource-song').count()
  console.log('new', ids)
  let audible = false
  for (let i = 0; i < Math.min(3, ids); i++) {
    await w.locator('.resource-song').nth(i).locator('[data-tip="Play"]').click()
    try {
      await w.waitForFunction(
        () =>
          Number(document.querySelector('#audio-system').dataset.clock) > 1 &&
          Number(document.querySelector('#audio-system').dataset.peak) > 0,
        null,
        { timeout: 8000 }
      )
      audible = true
      console.log('music clock advancing', await w.locator('#audio-system').getAttribute('data-peak'))
      break
    } catch {
      console.log('no audio', i)
    }
  }
  if (!audible) throw Error('No decoded audio')
  const before = await w.evaluate(() => window.light.initial())
  await click('新 MV')
  await w.waitForFunction(() => document.querySelector('.discoveryTitle strong')?.textContent === '新 MV')
  await w.locator('.resource-song').first().locator('[data-tip="Play"]').click()
  await w.waitForFunction(
    () =>
      document.querySelector('video')?.videoWidth > 0 && document.querySelector('video')?.currentTime > 0.3,
    null,
    { timeout: 25000 }
  )
  console.log(
    'MV playback width',
    await w
      .locator('video')
      .first()
      .evaluate((el) => el.videoWidth)
  )
  await snap('online-video')
  await w.locator('.movie-transport .play').click()
  await w.waitForFunction(() => document.querySelector('video')?.paused)
  await w.evaluate(async () => {
    const s = await window.light.initial()
    await window.light.send({ type: 'seek', session: s.session, time: 3 })
  })
  await w.waitForFunction(() => Math.abs(document.querySelector('video')?.currentTime - 3) < 0.2)
  await w.getByLabel('MV quality').getByText('480p').click()
  await w.waitForFunction(
    () => {
      const v = document.querySelector('video')
      return (
        v?.paused &&
        v.readyState >= 2 &&
        v.videoWidth > 0 &&
        v.videoWidth < 1280 &&
        Math.abs(v.currentTime - 3) < 0.25
      )
    },
    null,
    { timeout: 20000 }
  )
  console.log('PASS pause + seek + 480p rebuild')
  await w.locator('.movie-transport .play').click()
  await w.waitForFunction(() => document.querySelector('video')?.currentTime > 3.25)
  await w.locator('.video').first().hover()
  await w.getByRole('button', { name: '关闭视频', exact: true }).click()
  await w.waitForFunction(
    (old) => window.light.initial().then((s) => s.current === old.current && s.playing === old.playing),
    { current: before.current, playing: before.playing }
  )
  console.log('Restored audio session')
  await click('下载管理')
} finally {
  await app.close()
}
