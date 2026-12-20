import { clickGlyph } from '../helpers/icon-target.mjs'
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const profile = mkdtempSync(join(tmpdir(), 'lightmusic-center-'))
const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/parity-next')
mkdirSync(out, { recursive: true })
const jobs = [
  ['星河 - 夏日的回声.flac', '已完成', 'NC', 'FLAC · 880 kbps', 28373348],
  ['白昼飞行 · 现场版', '失败', 'QQ', '', 0, '连接超时，请稍后重试'],
  ['晚风 - 城市灯火.mp4', '已完成', 'KG', '', 61852160],
  ['风的方向.lrc', '已完成', 'KW', '', 3100],
  ['远山 - 沿途的风景 (Acoustic Session).m4a', '中断', 'QS', 'AAC', 1804523, '下载中断，可重试'],
  ['凌晨四点', '已跳过', 'MG', '', 0, '文件已存在'],
  ...Array.from({ length: 130 }, (_, i) => [
    '电台选集 ' + (i + 1) + '.mp3',
    '已完成',
    'NC',
    'MP3 · 320 kbps',
    9833319
  ])
].map(([title, state, actualSource, actualQuality, bytes, reason], i) => ({
  id: (i + 1).toString(16).padStart(64, '0'),
  state,
  actualQuality,
  higherPlaybackQuality: i === 6 ? 'FLAC · ≈618 kbps' : undefined,
  actualSource,
  title,
  bytes,
  total: bytes,
  reason,
  kind: i === 2 ? 'video' : i === 3 ? 'lyrics' : 'music',
  fileName: state === '已完成' ? title : undefined
}))
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    jobs,
    folder: profile,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }],
    prefs: {
      javaResolvers: false,
      autoSwitch: false,
      downloadSwitch: false,
      mediaTimeout: 60,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false
    }
  })
)
const app = await electron.launch({
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio', '--force-device-scale-factor=1'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(5500)
  await w.waitForSelector('main')
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await app.evaluate(() => {
    globalThis.fetch = async (input, init) => {
      const host = new URL(input).hostname
      if (host === 'songsearch.kugou.com')
        return Response.json({
          data: {
            lists: [
              { ID: 123, SongName: '海岸线', SingerName: '深蓝', Duration: 240, FileHash: '1'.repeat(32) }
            ]
          }
        })
      if (host === 'm.kugou.com')
        return Response.json({
          status: 1,
          bitRate: 320,
          timeLength: 240,
          url: 'https://demo.kugou.com/a.mp3'
        })
      if (host === 'demo.kugou.com')
        return new Response(
          new ReadableStream({
            start(controller) {
              const b = Buffer.alloc(3145728)
              b.write('ID3')
              controller.enqueue(b)
              init.signal.addEventListener('abort', () => controller.close(), { once: true })
            }
          }),
          { headers: { 'content-type': 'audio/mpeg', 'content-length': '8388608' } }
        )
      throw Error('offline fixture')
    }
  })
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const shot = async (name) => {
    await w.waitForTimeout(350)
    await w.screenshot({ path: join(out, name + '.png') })
  }
  const id = await w.evaluate(async () => (await window.light.search('海岸线', 'KG', 1))[0].id)
  await send({ type: 'download', id })
  await click('下载管理')
  await w.locator('.job progress').first().waitFor()
  await w.waitForTimeout(550)
  await shot('downloads-list')
  const ctx = w.locator('.popup-menu.dl-menu')
  const menuItem = (name) => ctx.getByRole('menuitem', { name, exact: true })
  const dismiss = async () => {
    await w.keyboard.press('Escape')
    await ctx.waitFor({ state: 'detached' })
  }
  const openRow = async (i) => {
    await w.locator('.job .job-name').nth(i).click({ button: 'right' })
    await ctx.waitFor()
  }
  const warning = w.locator('.dl-meta').filter({ hasText: '低于播放音质' })
  await warning.waitFor()
  assert.match(await warning.innerText(), /MP3 · 320 kbps/)
  await warning.click({ button: 'right' })
  await ctx.waitFor()
  assert.match(await ctx.innerText(), /播放 FLAC · ≈618 kbps · 保存 MP3 · 320 kbps/)
  await dismiss()
  await openRow(0)
  await menuItem('取消下载').waitFor()
  assert.equal(await ctx.locator('.dl-delete').count(), 0)
  await dismiss()
  await openRow(1)
  await menuItem('播放下载文件').waitFor()
  await menuItem('打开所在位置').waitFor()
  await menuItem('关联下载文件…').waitFor()
  await shot('downloads-context')
  await w.keyboard.press('End')
  assert(await menuItem('移除记录…').evaluate((el) => document.activeElement === el))
  await dismiss()
  await openRow(2)
  await menuItem('重新下载').waitFor()
  assert.match(await ctx.innerText(), /连接超时/)
  await dismiss()
  await openRow(4)
  assert.equal(await menuItem('播放下载文件').count(), 0)
  await dismiss()
  await openRow(6)
  assert.equal(await menuItem('重新下载').count(), 0)
  await dismiss()
  const count = () => w.locator('.job input:checked').count()
  const boxes = w.locator('.job input')
  assert.ok((await boxes.count()) < 35)
  await boxes.nth(0).check()
  assert.ok(await w.getByLabel('全选当前任务').evaluate((el) => el.indeterminate))
  await boxes.nth(2).click({ modifiers: ['Shift'] })
  assert.equal(await count(), 3)
  await shot('downloads-batch')
  await openRow(1)
  assert.deepEqual(await ctx.locator('.dl-menu-count').allTextContents(), ['1', '1', '2'])
  await shot('downloads-context-batch')
  await dismiss()
  assert.equal(await count(), 3)
  await openRow(3)
  assert.equal(await ctx.locator('.dl-menu-count').count(), 0)
  await dismiss()
  assert.equal(await count(), 3)
  await boxes.first().focus()
  await w.keyboard.press('Shift+F10')
  await ctx.waitFor()
  await dismiss()
  assert(await boxes.first().evaluate((el) => el === document.activeElement))
  await w.keyboard.press('Escape')
  assert.equal(await count(), 0)
  await w.getByLabel('搜索下载').fill('城市灯火')
  await w.locator('.job-name strong').getByText('晚风 - 城市灯火.mp4').waitFor()
  assert.equal(await boxes.count(), 1)
  await boxes.first().focus()
  await w.keyboard.press('Control+a')
  assert.equal(await count(), 1)
  await click('清空搜索')
  assert.equal(await count(), 0)
  await click('文件大小')
  const sizeHeading = w.getByRole('button', { name: '文件大小', exact: true })
  for (const direction of ['升序', '降序']) {
    assert((await sizeHeading.getAttribute('aria-description')).startsWith('当前' + direction))
    await clickGlyph(w, sizeHeading, 'svg')
  }
  await sizeHeading.locator('svg').waitFor({ state: 'detached' })
  await sizeHeading.click()
  await w.locator('.dl-tabs button').filter({ hasText: '失败和中断' }).click()
  assert.equal(await boxes.count(), 2)
  await w.getByLabel('全选当前任务').check()
  assert.equal(await count(), 2)
  await click('取消选择')
  await w.locator('.dl-tabs button').filter({ hasText: '全部' }).click()
  await click('更多下载操作')
  await w.getByText('清理记录', { exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await send({ type: 'settings', patch: { language: 'en' } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('index.html'))
      .setSize(720, 530)
  )
  await w.getByLabel('Filter downloads').getByRole('button', { name: /^All/ }).click()
  await shot('downloads-narrow')
  await w.locator('.dl-more').first().click()
  await ctx.waitFor()
  await shot('downloads-context-en')
  assert(
    await ctx.evaluate((node) => {
      const box = node.getBoundingClientRect()
      return (
        box.left >= 0 &&
        box.right <= innerWidth &&
        box.top >= 0 &&
        box.bottom <= innerHeight &&
        [...node.querySelectorAll('button')].every((b) => b.scrollWidth <= b.clientWidth + 1)
      )
    })
  )
  await menuItem('Select this job').click()
  assert.equal(await count(), 1)
  await w.keyboard.press('Escape')
  console.log(
    'PASS download context actions, selection counts, keyboard focus, placement and English layout'
  )
  for (const el of await w.locator('.dl-grid,.download-tools,.dl-controls').all())
    assert.ok(await el.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), await el.textContent())
  await w.locator('.jobs').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await w.waitForFunction(
    () =>
      document.querySelector('.dl-slot:last-child')?.getBoundingClientRect().bottom <=
      document.querySelector('.jobs').getBoundingClientRect().bottom -
        parseFloat(getComputedStyle(document.querySelector('.jobs')).paddingBottom) +
        2
  )
  assert.deepEqual(errors, [])
  await w.locator('.jobs').evaluate((el) => (el.scrollTop = 0))
  await send({ type: 'cancel', id })
  await w.locator('.dl-match').first().click()
  await w.waitForFunction(async (id) => {
    const job = (await window.light.initial()).jobs.find((j) => j.id === id)
    return job?.matchOnly && job.state === '失败' && job.reason === 'No matching download available'
  }, id)
  assert.deepEqual(errors, [])
  console.log('PASS explicit alternate download keeps the original ID and reports missing matches')
  console.log(
    'PASS active transfer, 137 jobs, tri-state selection, Shift, Escape, search, sort, batch, narrow layout and virtual scroll'
  )
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
