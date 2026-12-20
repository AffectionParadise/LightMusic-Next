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
  const read = () => w.evaluate(() => window.light.initial())
  const choose = async (src) => {
    await w.locator('select.station').selectOption(src)
    await w.locator('.tile').first().waitFor()
    await w.waitForTimeout(500)
    console.log(
      src,
      'charts',
      await w.locator('.tile').count(),
      'covers',
      await w
        .locator('.tile img')
        .evaluateAll(
          (images) => images.filter((i) => i.src.startsWith('light:') && i.naturalWidth > 0).length
        )
    )
  }
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { autoSwitch: false, skipFailed: false } })
  )
  await click('推荐')
  await w.locator('.tile').first().waitFor()
  for (const src of ['KG', 'QQ', 'KW']) {
    await choose(src)
    if (src === 'KG') await snap('sources')
    await w.locator('.tile').first().locator('[data-tip*="收藏资源"]').click()
    await w.waitForFunction(
      (source) => window.light.initial().then((s) => s.favorites.some((f) => f.source === source)),
      src
    )
    await w.locator('.tile>button').first().click()
    await w.locator('.resource-song').first().waitFor()
    const list = w.locator('.resource-song')
    const label = { KG: '酷狗', QQ: 'QQ 音乐', KW: '酷我' }[src]
    await list.first().getByRole('img', { name: label, exact: true }).waitFor()
    await click('新歌')
    await w.waitForFunction(() => document.querySelector('.discoveryTitle strong')?.textContent === '新歌')
    let decoded = false
    for (let i = 0; i < 3; i++) {
      const state = await read()
      await list.nth(i).locator('[data-tip="Play"]').click()
      try {
        await w.waitForFunction(
          async (prev) => {
            const s = await window.light.initial()
            const node = document.querySelector('#audio-system')
            return (
              s.session !== prev &&
              (s.error || (s.playing && Number(node?.dataset.clock) > 1 && Number(node?.dataset.peak) > 0))
            )
          },
          state.session,
          { timeout: 9000 }
        )
        const s = await read()
        if (
          !s.error &&
          s.playing &&
          !s.actualSource &&
          s.tracks[s.queue.find((e) => e.key === s.current)?.id]?.source === src
        ) {
          console.log(src, 'decoded', i)
          decoded = true
          await w.evaluate(() => window.light.send({ type: 'toggle' }))
          break
        }
      } catch {
        console.log(src, 'timeout', i)
      }
    }
    if (!decoded) throw Error(src + ' no decoded sample')
  }
  await choose('ALL')
  await w.waitForTimeout(5000)
  await snap('multi-source')
  const saved = w.locator('.browse-nav').getByRole('button', { name: '已收藏', exact: true })
  if (await saved.count()) await saved.click()
  else {
    await w.locator('.browse-nav .browse-more').click()
    await w.getByRole('menuitemradio', { name: '已收藏', exact: true }).click()
  }
  await w.waitForFunction(() => document.querySelectorAll('.tile').length === 3)
  await w.locator('.tile>button').first().click()
  await w.locator('.resource-song').first().waitFor()
  await w.locator('.resource-song').first().getByRole('img', { name: '酷我', exact: true }).waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await w.waitForFunction(() => document.querySelectorAll('.tile').length === 3)
  console.log('PASS saved detail + back')
} finally {
  await app.close()
}
