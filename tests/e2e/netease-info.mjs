import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), 'lightmusic-netease-'))
const id = '1'.repeat(64)
const track = {
  id,
  title: 'Example',
  artist: 'Test',
  album: 'Sample',
  duration: 180,
  source: 'NC',
  format: 'NC',
  remote: { id: 800 }
}
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { [id]: track },
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
    queue: [{ id, key: 'first' }],
    current: 'first',
    prefs: { autoResume: false, reduce: true, hotSearch: false, suggest: false, followOS: false }
  })
)
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.name))
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().endsWith('#main'))
      ?.setContentSize(720, 540)
    globalThis.ncRequests = 0
    globalThis.partialDetails = true
    globalThis.fetch = async (url) => {
      const path = new URL(url).pathname
      const ok = (data) => Response.json({ code: 200, data })
      if (path === '/api/song/creators') {
        globalThis.ncRequests++
        return ok({
          songCreatorsRoleVos: [
            { roleName: '作词', creatorMetaVOS: [{ artistName: 'First' }, { artistName: 'Second' }] }
          ]
        })
      }
      if (path === '/api/song/music/detail/get') return ok({ songId: 800, sq: { sr: 44100, br: 750000 } })
      if (path === '/api/song/red/count') {
        if (globalThis.partialDetails) throw Error('offline')
        return ok({ count: 125 })
      }
      if (path === '/api/song/play/about/block/page') return ok({ blocks: [] })
      if (path === '/eapi/song/copyright/rcmd')
        return ok({
          originSong: { id: 800 },
          rcmd: { id: 801, name: 'Another', ar: [{ name: 'Artist' }], dt: 180000 }
        })
      if (path === '/eapi/link/page/parent/relation/construct/info') return ok({ blocks: [] })
      throw Error('offline')
    }
  })
  await page.locator('footer .track-more').waitFor()
  await assert.rejects(page.evaluate(() => window.light.neteaseInfo('not-the-active-track')))
  for (const en of [false, true]) {
    if (en)
      await page.evaluate(() =>
        window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day' } })
      )
    await page.locator('footer .track-more').click()
    await page.getByRole('menuitem', { name: en ? 'Track details' : '歌曲信息', exact: true }).click()
    const box = page.locator('.nc-details')
    const summary = box.locator('summary')
    await summary.waitFor()
    assert.equal(await app.evaluate(() => globalThis.ncRequests), en ? 2 : 0)
    await summary.focus()
    await page.keyboard.press('Enter')
    await box.getByText('First / Second').waitFor()
    await box.getByText(/44.1 kHz/).waitFor()
    if (!en) {
      const retry = box.getByRole('button', { name: '重试' })
      await retry.locator('[data-icon="retryTrackInfo"]').waitFor()
      await retry.hover()
      await app.evaluate(() => { globalThis.partialDetails = false })
      await retry.click()
      await retry.waitFor({ state: 'hidden' })
    }
    await box.getByText('125', { exact: true }).waitFor()
    const alternate = box.getByRole('button', { name: /Another/ })
    await alternate.locator('[data-icon="playAlternate"]').waitFor()
    await alternate.hover()
    assert.ok(await alternate.evaluate(el =>
      el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height >= 36
    ))
    assert(await box.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    assert.equal(await page.locator('.info-record').getByText('Example', { exact: true }).count(), 1)
    if (!en) {
      await page.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: false } }))
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.locator('main:not(.reduce)').waitFor()
      await summary.focus()
      await page.keyboard.press('Space')
      await box.locator('.disclosure[inert][aria-hidden="true"]').waitFor({ state: 'attached' })
      await box.locator('.disclosure').waitFor({ state: 'detached' })
      assert(await summary.evaluate((el) => el === document.activeElement && !el.parentElement.open))
    } else {
      await alternate.click()
      await page.waitForFunction(async () => {
        const s = await window.light.initial()
        const current = s.queue.find(item => item.key === s.current)
        return s.tracks[current?.id]?.title === 'Another'
      })
    }
    await page.keyboard.press('Escape')
    await box.waitFor({ state: 'detached' })
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS on-demand NetEase metadata, identity, alternative version and narrow layout in both languages'
  )
} finally {
  await app.close()
}
