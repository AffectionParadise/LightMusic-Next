import { _electron as electron } from 'playwright'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { answerPrompt } from '../helpers/decision.mjs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'lm-history-scale-'))

const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const wave = Buffer.alloc(44 + 44100 * 2 * 18)
wave.write('RIFF')
wave.writeUInt32LE(wave.length - 8, 4)
wave.write('WAVEfmt ', 8)
wave.writeUInt32LE(16, 16)
wave.writeUInt16LE(1, 20)
wave.writeUInt16LE(1, 22)
wave.writeUInt32LE(44100, 24)
wave.writeUInt32LE(88200, 28)
wave.writeUInt16LE(2, 32)
wave.writeUInt16LE(16, 34)
wave.write('data', 36)
wave.writeUInt32LE(wave.length - 44, 40)
for (let i = 44; i < wave.length; i += 2) wave.writeInt16LE(Math.round(1200 * Math.sin(i * 0.04)), i)
const tracks = [
  '入海之前',
  '光落在你肩上',
  '暮色航线',
  '远山来信',
  '午夜的蓝',
  '风吹过北岸',
  '岛屿之春',
  'Between the Lines',
  '一场很长很长很长很长很长很长很长很长很长很长的梦',
  '无声'
].map((title, i) => {
  const path = join(dir, i + '.wav')
  writeFileSync(path, wave)
  return {
    id: 't' + i,
    title,
    path,
    artist: ['晚川', '南方来客', '薄雾乐队', '晚川', 'Indigo Lake', '北野', '林屿', 'Mira', '长风', ''][i],
    album: '',
    duration: 198 + i * 5,
    format: 'WAV'
  }
})
const ids = tracks.map((x) => x.id)
const lists = [
  { id: 'local', kind: 'local', title: '本地音乐', ids },
  { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
]
// Distinct metadata defeats the repeated-play search cache without creating thousands of media files.
const distinct = process.argv.includes('--distinct')
const anchor = new Date().setHours(16, 0, 0, 0) - 86400000
const sample = Array.from({ length: 50000 }, (_, i) => {
  const id = ids[i % 10],
    t = tracks[i % 10],
    started = anchor - (50000 - i) * 300000,
    d = new Date(started),
    slot =
      (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) * 4 + Math.floor(d.getHours() / 6),
    duration = 198 + (i % 10) * 5,
    position = i % 4 ? duration - 0.25 : 102
  return {
    id,
    key: 'e' + (i + 1),
    title: t.title,
    artist: t.artist,
    album: distinct ? '现场录音 ' + (i + 1) : '',
    started,
    updated: started + position * 1000,
    position,
    covered: position,
    ms: position * 1000,
    duration,
    source: '',
    quality: '无损',
    origin: i % 3 ? '本地音乐' : '稍后再听',
    end: i % 4 ? 'ended' : 'changed',
    slots: { [slot]: position * 1000 }
  }
})
const listening = tracks.map((t) => {
  const slots = {}
  for (const e of sample.filter((x) => x.id === t.id))
    for (const [k, v] of Object.entries(e.slots)) slots[k] = (slots[k] || 0) + v
  return { id: t.id, title: t.title, artist: t.artist, slots }
})
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    lists,
    history: [...new Set(sample.map((e) => e.id).reverse())],
    historyLog: sample,
    historyLegacy: [],
    listening,
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    prefs: { language: 'zh', rememberLibraryPage: true }
  })
)
const scale = process.argv.includes('--125') ? 1.25 : 1
const launch = () =>
  electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
  })
const app = await launch()

try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  await w.waitForSelector('main')
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const mark = () => performance.now()
  await w.evaluate(() => {
    window.pauses = []
    new PerformanceObserver((items) =>
      window.pauses.push(...items.getEntries().map((e) => Math.round(e.duration)))
    ).observe({ type: 'longtask' })
  })
  let t = mark()
  await w.getByRole('button', { name: '播放历史', exact: true }).first().click()
  await w.locator('.hist-row').first().waitFor()
  const first = Math.round(mark() - t)
  await w.locator('.hist-tabs button').nth(1).click()
  await w.locator('.hist-tabs button').nth(1).filter({ hasText: '50000' }).waitFor()
  await w.locator('.hist-body:not([inert]) .hist-day').first().waitFor()
  const all = Math.round(mark() - t)
  const search = w.locator('.hist-search input')
  t = mark()
  await search.fill('glznjs')
  await w
    .locator('.hist-tabs button')
    .nth(1)
    .filter({ hasText: /5000\s*\/\s*50000/ })
    .waitFor()
  const query = Math.round(mark() - t)
  t = mark()
  await w.getByRole('button', { name: '全选', exact: true }).click()
  await w.getByRole('button', { name: '取消全选', exact: true }).waitFor()
  const select = Math.round(mark() - t)
  const times = { distinct, first, all, query, select, pauses: await w.evaluate(() => window.pauses) }
  const count = w.getByRole('button', { name: '已选操作', exact: true })
  assert.equal(await count.innerText(), '5000')
  assert((await w.locator('.hist-row').count()) < 60)
  const box = w.locator('.hist-row input[data-multi]').first()
  await box.uncheck()
  assert.equal(await count.innerText(), '4999')
  const group = w.locator('.hist-day input[data-multi]').first()
  assert(await group.evaluate((el) => el.indeterminate))
  await group.check()
  assert.equal(await count.innerText(), '5000')
  await w.locator('.hist-batch').getByRole('button', { name: '保存为歌单' }).click()
  assert.match(await w.locator('.hist-create footer span').innerText(), /^1 首/)
  await w.getByText('保留重复', { exact: true }).click()
  assert.match(await w.locator('.hist-create footer span').innerText(), /^5000 首/)
  await w.keyboard.press('Escape')
  await w.locator('.hist-create').waitFor({ state: 'detached' })
  await w.locator('.hist-report').click()
  await w.locator('.annual-total').waitFor()
  assert.match(await w.locator('.report-scope').innerText(), /5000 条记录/)
  await w.getByRole('button', { name: '返回播放历史', exact: true }).click()
  await count.waitFor()
  assert.equal(await count.innerText(), '5000')
  const del = w.locator('.hist-batch').getByRole('button', { name: '删除所选播放明细' })
  const total = () => w.evaluate(async () => (await window.light.historyPage(0)).total)
  await del.click()
  await answerPrompt(w, 'remove', 'cancel')
  assert.equal(await total(), 50000)
  await del.click()
  await answerPrompt(w, 'remove')
  await w.locator('.hist-undo button').waitFor()
  assert.equal(await total(), 45000)
  await w.locator('.hist-undo button').click()
  await w
    .locator('.hist-tabs button')
    .nth(1)
    .filter({ hasText: /5000\s*\/\s*50000/ })
    .waitFor()
  assert.equal(await total(), 50000)
  if (distinct) {
    t = mark()
    await search.fill('现场录音 49999')
    await w
      .locator('.hist-tabs button')
      .nth(1)
      .filter({ hasText: /^时间轴\s*1\s*\/\s*50000/ })
      .waitFor()
    times.refine = Math.round(mark() - t)
    assert.equal(await w.locator('.hist-row').count(), 1)
  }
  await search.fill('暮色')
  await search.fill('不存在的播放')
  await search.fill('glznjs')
  await w
    .locator('.hist-tabs button')
    .nth(1)
    .filter({ hasText: /5000\s*\/\s*50000/ })
    .waitFor()
  await search.fill('')
  await w.locator('.hist-filter-button').click()
  await w.getByLabel('听完度', { exact: true }).selectOption('low')
  await w.locator('.hist-empty').waitFor()
  t = mark()
  await w.getByLabel('听完度', { exact: true }).selectOption('mid')
  await w
    .locator('.hist-tabs button')
    .nth(1)
    .filter({ hasText: /12500\s*\/\s*50000/ })
    .waitFor()
  times.filter = Math.round(mark() - t)
  await w.getByLabel('听完度', { exact: true }).selectOption('')
  await w.locator('.hist-filter-button').click()
  await w.locator('.hist-body:not([inert]) .hist-row').first().waitFor()
  await w.locator('.hist-header').evaluate(async (el) => {
    await Promise.allSettled(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.effect.getTiming().iterations === 1)
        .map((a) => a.finished)
    )
  })
  const scroll = w.locator('.hist-scroll')
  times.scroll = await scroll.evaluate(async (el) => {
    const frame = () => new Promise(requestAnimationFrame)
    const elapsed = []
    let prior = await frame()
    for (let i = 0; i < 90; i++) {
      el.scrollTop += 128
      const stamp = await frame()
      elapsed.push(stamp - prior)
      prior = stamp
    }
    elapsed.sort((a, b) => a - b)
    return { median: Math.round(elapsed[45]), p95: Math.round(elapsed[85]), max: Math.round(elapsed[89]) }
  })
  assert((await w.locator('.hist-row').count()) < 60)
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await w.waitForFunction(() => {
    const el = document.querySelector('.hist-scroll')
    const row = el.querySelector('.hist-row:last-child')?.getBoundingClientRect()
    return (
      row &&
      row.bottom <= document.querySelector('main > footer').getBoundingClientRect().top &&
      row.top >= el.getBoundingClientRect().top &&
      Number(el.querySelector('.hist-row:last-child').dataset.line) > 49000
    )
  })
  const jump = w.getByLabel('跳至月份', { exact: true })
  const month = await jump.locator('option').nth(3).innerText()
  await jump.selectOption({ label: month })
  const header = w.locator('.hist-day[data-sticky=true]')
  await header.locator('button[aria-expanded]:focus').waitFor()
  assert((await header.locator('button[aria-expanded]').innerText()).includes(month))
  assert((await w.locator('.hist-row').count()) < 60)
  await w.locator('.hist-row').nth(8).focus()
  await w.keyboard.press('End')
  await w.locator('.hist-row:last-child:focus').waitFor()
  await w.keyboard.press('Home')
  await w.locator('.hist-row[data-line="1"]:focus').waitFor()
  await w.getByRole('button', { name: '近 7 天', exact: true }).click()
  const period = w.locator('.hist-periods button[data-period="1"]')
  const start = performance.now()
  await period.click()
  await w.locator('.annual-total').waitFor()
  assert.match(await w.locator('.report-scope').innerText(), /06–12/)
  await w.getByRole('button', { name: '查看明细', exact: true }).click()
  await w.locator('.hist-body:not([inert]) .hist-row').first().waitFor()
  assert((await w.locator('.hist-date span').allTextContents()).every((t) => / (0[6-9]|1[01]):/.test(t)))
  await w.locator('.hist-back').click()
  await w.locator('.annual-total').waitFor()
  await w.getByRole('button', { name: '切换到完整报告' }).click()
  await w.locator('.annual-total').waitFor()
  await w.getByRole('button', { name: '恢复所选范围' }).click()
  await w.locator('.annual-total').waitFor()
  assert.match(await w.locator('.report-scope').innerText(), /06–12/)
  await w.getByRole('button', { name: '返回播放历史', exact: true }).click()
  await w.locator('.hist-periods button[data-period="1"]:focus').waitFor()
  times.periodRoundTrip = Math.round(performance.now() - start)
  const output = join(dir, 'plays.json')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, output)
  const exported = await w.evaluate(() =>
    window.light.send({
      type: 'history',
      action: 'json',
      keys: Array.from({ length: 5000 }, (_, i) => 'e' + (i * 10 + 2))
    })
  )
  assert.match(exported, /5000/)
  const raw = readFileSync(output, 'utf8')
  assert(!raw.includes('.wav'))
  const json = JSON.parse(raw)
  assert.equal(json.records.length, 5000)
  assert(json.records.every((row) => row.title === '光落在你肩上'))
  assert.deepEqual(errors, [])
  console.log(
    'PASS history · 50,000 plays, phonetic search, selection, partial group, report, playlist, cancel, bulk delete, undo, filtering, scroll, month jump, period drill-down and export',
    times
  )
} finally {
  await app.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
}
