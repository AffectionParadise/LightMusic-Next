import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { guideWave } from '../helpers/guide-wave.mjs'
import { checkControls } from '../helpers/browser-ui.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-patterns-'))
const output = resolve('.scratch/runs/listening-patterns')
mkdirSync(output, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE

// 八首虚构曲目，首季共 100 分钟。D 只有汇总记录，四月故意放错时段但总数正确，五月无留存播放记录。
const titles = {
  A: '海岸电台',
  B: '温柔的风',
  C: '落叶的声音',
  D: '车窗外',
  E: '风铃',
  F: '空白信纸',
  G: '明天见',
  H: '夏日小夜曲'
}
const data = {},
  historyLog = [],
  songs = new Map()
const wave = guideWave()
const day = Date.UTC(2024, 0, 1) / 86400000
const origin = '午后散步与阅读时光'.repeat(9)
function add(id, offset, minutes, period = 2, detail = true) {
  const artist = 'AB'.includes(id) ? '向海乐团' : 'CD'.includes(id) ? '林间 & 南风' : '听友 ' + id
  const title = titles[id] ?? '往期曲目 ' + id
  const row = songs.get(id) ?? { id, title, artist, slots: {} }
  songs.set(id, row)
  const slot = (day + offset) * 4 + period,
    ms = minutes * 60000
  row.slots[slot] = ms
  if (!detail) return
  if (!data[id]) {
    const path = join(profile.path, id + '.wav')
    writeFileSync(path, wave)
    data[id] = { id, title, artist, album: '', format: 'WAV', duration: 24, path }
  }
  const started = +new Date(2024, 0, 1 + offset, period * 6)
  historyLog.push({
    id,
    title,
    artist,
    started,
    updated: started + ms,
    ms,
    start: 0,
    duration: ms / 1000,
    covered: ms / 1000,
    slots: { [offset === 91 ? slot + 1 : slot]: ms },
    key: 'e' + (historyLog.length + 1),
    end: 'ended',
    album: 'BC'.includes(id) ? '沿途' : '',
    source: 'CG'.includes(id) ? 'KG' : 'EF'.includes(id) ? 'NC' : '',
    podcast: id === 'A',
    origin: id === 'A' ? '节目单' : id === 'B' ? origin : id === 'H' ? '' : '搜索',
    list: id === 'B' ? 'liked' : id === 'A' ? 'old-list' : undefined
  })
}
for (const id of 'ABXYZ') add(id, -10, 1, 1, false)
for (const [id, date, minutes] of [
  ['A', 0, 30],
  ['B', 1, 6],
  ['C', 2, 8],
  ['E', 3, 5],
  ['E', 4, 5],
  ['F', 5, 8],
  ['G', 6, 6],
  ['H', 7, 4],
  ['C', 9, 4],
  ['B', 32, 6],
  ['B', 61, 6]
])
  add(id, date, minutes)
add('D', 70, 12, 2, false)
add('A', 91, 4)
add('A', 121, 3, 1, false)
for (const [i, id] of [...'ABCEFGH'].entries()) {
  Object.assign(data[id], {
    genre: ['访谈', '流行 / 民谣', '流行', '独立摇滚', '民谣', '爵士', '器乐'][i],
    year: 1988 + 5 * i,
    bpm: 70 + 15 * i
  })
}
// 另选一个月，用十首不同曲目验证十二次完整起播。
for (const [i, id] of [...'IJKLMNOPQRIJ'].entries()) {
  const early = i < 3
  add(id, 152 + i, early ? 8 / 60 : 1)
  Object.assign(historyLog.at(-1), { duration: 60, end: early ? 'changed' : 'ended', album: '同名专辑' })
  if (id === 'I' || id === 'J')
    Object.assign(data[id], {
      source: id === 'I' ? 'NC' : 'KG',
      remote: { id: id === 'I' ? '101' : '102', releaseId: '590' },
      album: '同名专辑'
    })
}
const now = new Date()
const year = now.getFullYear()
const janFirst = (y) => Date.UTC(y, 0, 1) / 86400000 - day
add('A', janFirst(year - 1), 10, 0, false)
add('A', janFirst(year), 15, 0, false)
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data,
    historyLog,
    listening: [...songs.values()],
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: Object.keys(data) },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: ['B'] }
    ],
    prefs: {
      language: 'zh',
      appearanceMode: 'dark',
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false
    }
  })
)

const scale = process.argv.includes('--125') ? 1.25 : 1
let app
try {
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale]
  })
  const w = await app.firstWindow(),
    win = await app.browserWindow(w)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(10000)
  const el = (selector) => w.locator(selector)
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  const read = () => w.evaluate(() => window.light.initial())
  const resize = async (x, y, z = 1) => {
    await win.evaluate(
      (b, [x, y, z]) => {
        b.setSize(x, y)
        b.webContents.setZoomFactor(z)
      },
      [x, y, z]
    )
    await w.waitForTimeout(350)
  }
  const shot = async (target, file) => {
    await w.mouse.move(0, 0)
    await w.waitForTimeout(350)
    await target.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }))
    if (file === 'coverage')
      await el('.annual').evaluate((n) => {
        n.scrollTop = n.scrollHeight
      })
    await w.waitForTimeout(100)
    const png = await win.evaluate(async (b) =>
      (await b.webContents.capturePage()).toPNG().toString('base64')
    )
    writeFileSync(join(output, file + '.png'), Buffer.from(png, 'base64'))
    if (['continuity', 'coverage', 'library', 'measures'].includes(file)) {
      await target.screenshot({ path: join(output, file + '-panel.png') })
    }
  }
  const range = async (from = '01-01', to = '03-31') => {
    await el('[data-range=custom]').click()
    await w.getByLabel('开始日期').fill('2024-' + from)
    await w.getByLabel('结束日期').fill('2024-' + to)
    await el('.date-apply').click()
    await el('.annual-sub')
      .getByText(new RegExp(from + '.*' + to))
      .waitFor()
  }
  const focus = async (target) => {
    await target.waitFor()
    assert.ok(await target.evaluate((n) => n === document.activeElement), 'focus: ' + target)
  }
  const back = async (target) => {
    await el('.hist-back').click()
    await focus(target)
  }
  const reverse = async (target, selector) => {
    const frames = await target.evaluate(async (button, selector) => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const sample = () => {
        const box = document.querySelector(selector)
        return (
          box && {
            height: box.offsetHeight,
            opacity: Number(getComputedStyle(box).opacity),
            inert: box.inert,
            hidden: box.ariaHidden
          }
        )
      }
      const settle = async () =>
        Promise.all(
          document
            .querySelector(selector)
            .getAnimations()
            .map((a) => a.finished)
        )
      button.click()
      await frame()
      const entry = sample()
      await settle()
      const full = sample()
      button.click()
      await frame()
      let exit = sample()
      while (exit?.opacity === 1 && document.querySelector(selector).getAnimations().length) {
        await frame()
        exit = sample()
      }
      button.click()
      await frame()
      const reversed = sample()
      await settle()
      return { entry, full, exit, reversed, end: sample() }
    }, selector)
    assert.ok(frames.entry.opacity < 1 && frames.entry.height < frames.full.height)
    assert.ok(
      frames.exit.inert &&
        frames.exit.hidden === 'true' &&
        frames.exit.height > 0 &&
        frames.exit.opacity < 1
    )
    assert.ok(frames.reversed.height > 0 && !frames.reversed.inert && frames.end.opacity === 1)
  }
  const nav = (key) => el('.play-sources [data-value=' + key + ']')
  const toggle = el('.play-toggle')
  const coverage = el('.play-coverage')
  const rank = el('.annual-history-rank').first()
  const view = (key) => el('.annual-top [data-value=' + key + ']')
  const playSource = el('[data-visit="plays:source:KG"]')
  await resize(1366, 820)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.getByRole('button', { name: '听歌报告', exact: true }).first().click()
  await el('.annual-total strong').waitFor()
  const initial = await read()
  assert.equal(await el('.play-columns').count(), 0)
  if (now.getMonth() || now.getDate() > 1) {
    assert.match(await el('.equal-progress').innerText(), /不含今天[\s\S]*\+50%/)
    assert.equal(await el('.equal-progress button').count(), 2)
    assert.equal(await el('.report-compare').count(), 1)
    await el('[data-visit=elapsed-0]').click()
    await el('.hist-coverage')
      .getByText(/15 分钟.*仅有汇总/)
      .waitFor()
    await back(el('[data-visit=elapsed-0]'))
  }
  const query = { kind: 'custom', day, end: day + 90 }
  const report = await w.evaluate((q) => window.light.listeningReport(q), query)
  assert.equal(report.plays, undefined)
  assert.equal(report.library, undefined)
  await assert.rejects(
    w.evaluate((q) => window.light.listeningReport(q, undefined, false, {}), query),
    /Invalid report library/
  )
  await assert.rejects(
    w.evaluate((q) => window.light.listeningReport(q, undefined, 'all'), query),
    /Invalid report details/
  )
  await assert.rejects(
    w.evaluate((q) => window.light.listeningReport(q, { keys: ['invalid'] }, true), query),
    /Invalid history selection/
  )
  await range()
  assert.equal(await el('.annual-total strong').innerText(), '100')
  assert.equal(await el('.equal-progress').count(), 0)
  assert.match(await el('.annual-median').innerText(), /6 分钟/)
  assert.match(await el('.track-continuity').innerText(), /18%[\s\S]*11 首[\s\S]*33%[\s\S]*6 首中有 2 首/)
  assert.match(await el('.top-five').innerText(), /82%[\s\S]*18%/)
  await view('months').click()
  assert.match(await rank.innerText(), /温柔的风[\s\S]*3 个月[\s\S]*3 天/)
  await rank.locator('.annual-history').click()
  await el('.hist-row').first().waitFor()
  assert.equal(await el('.hist-row').count(), 3)
  await back(rank.locator('.annual-history'))
  assert.equal(await view('months').getAttribute('aria-pressed'), 'true')
  await shot(el('.report-insights'), 'continuity')
  await view('artists').click()
  const artist = el('.artist-toggle').first()
  await artist.focus()
  await reverse(artist, '.artist-reveal')
  const lead = el('.artist-reveal .annual-history')
  await lead.waitFor()
  assert.match(await el('.artist-reveal .insight-track').innerText(), /海岸电台[\s\S]*63%/)
  await lead.click()
  await el('.hist-row').first().waitFor()
  assert.equal(await el('.hist-row').count(), 1)
  await back(lead)
  await w.keyboard.press('Escape')
  await el('.artist-reveal .insight-track').waitFor({ state: 'detached' })
  await focus(artist)
  await el('.artist-toggle').nth(1).click()
  assert.match(await el('.artist-reveal .insight-track').innerText(), /并列代表曲/)
  await shot(el('.artist-reveal .insight-track'), 'artist')
  await view('tracks').click()
  await toggle.focus()
  await reverse(toggle, '.play-reveal')
  await coverage.waitFor()
  assert.match(await coverage.innerText(), /88 分钟 \/ 100 分钟[\s\S]*88%[\s\S]*12 分钟/)
  assert.deepEqual(await el('.play-columns dd').allTextContents(), ['11 条', '11 段', '30 分钟', '6 分钟'])
  assert.match(await el('.play-podcast').innerText(), /30 分钟.*34%/)
  assert.match(await el('.play-sources').innerText(), /本地[\s\S]*52 分钟/)
  assert.match(await el('.play-sources').innerText(), /酷狗[\s\S]*18 分钟/)
  const samples = el('.play-measures')
  const library = el('.library-toggle')
  const group = (key) => el('.library-breakdown [data-value=' + key + ']')
  const distribution = el('.library-distribution')
  assert.match(await samples.innerText(), /11 \/ 11 条[\s\S]*0 \/ 11 条[\s\S]*3 \/ 7 首/)
  assert.deepEqual(await samples.locator('b').allTextContents(), ['100%', '0%'])
  await shot(el('.play-breakdown'), 'coverage')
  await reverse(library, '.library-reveal')
  await distribution.waitFor()
  assert.match(await distribution.innerText(), /88%[\s\S]*流行[\s\S]*30%[\s\S]*未知[\s\S]*12%/)
  await shot(el('.library-breakdown'), 'library')
  await group('genre').press('ArrowRight')
  assert.equal(await group('album').getAttribute('aria-pressed'), 'true')
  assert.match(await distribution.innerText(), /未知[\s\S]*100%/)
  await group('decade').click()
  assert.match(await distribution.innerText(), /1980 年代/)
  await group('tempo').click()
  assert.match(await distribution.innerText(), /< 80 BPM/)
  await group('liked').click()
  assert.match(await distribution.innerText(), /已收藏[\s\S]*18%/)
  const session = el('[data-visit="plays:sessions"]')
  await session.click()
  await el('.hist-row').first().waitFor()
  assert.equal(await el('.hist-grouping').getAttribute('aria-pressed'), 'true')
  assert.match(await el('.hist-summary').innerText(), /12 分钟/)
  await back(session)
  assert.equal(await group('liked').getAttribute('aria-pressed'), 'true')
  const podcast = el('[data-visit="plays:podcast"]')
  await podcast.click()
  await el('.hist-row').first().waitFor()
  assert.equal(await el('.hist-row').count(), 1)
  await back(podcast)
  await nav('source').press('ArrowRight')
  assert.match(await el('.play-sources ul').innerText(), /未标注/)
  const search = el('[data-visit="plays:origin:搜索"]')
  await search.click()
  await el('.hist-row').first().waitFor()
  assert.match(await el('.hist-summary').innerText(), /36 分钟/)
  await back(search)
  await nav('list').click()
  assert.match(await el('.play-sources ul').innerText(), /歌单已不可用/)
  await nav('albumName').click()
  assert.match(await el('.play-sources ul').innerText(), /沿途[\s\S]*30 分钟.*34%/)
  await nav('origin').click()
  await checkControls(w, 'P1 report')

  await send({ type: 'settings', patch: { language: 'en', appearanceMode: 'light', reduce: true } })
  await w.getByRole('group', { name: 'Group plays by' }).waitFor()
  await w.getByRole('group', { name: 'Group library by' }).waitFor()
  assert.match(await samples.innerText(), /90% covered[\s\S]*Changed early[\s\S]*Tracks played again/)
  assert.match(await distribution.innerText(), /In favorites/)
  for (const [x, y, z] of [
    [1920, 1080, 1],
    [1366, 768, 1.25],
    [1280, 900, 1.5],
    [1280, 900, 1.75],
    [1280, 900, 2],
    [734, 564, 1]
  ]) {
    await resize(x, y, z)
    const overflow = await w.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          '.annual,.annual-order,.annual-row,.annual-length,.top-five,.play-breakdown,.play-contents,.play-columns,.play-sources,.play-coverage,.play-sources li,.play-columns dl,.track-continuity,.annual-sub,.annual-heading,.library-breakdown,.library-distribution,.report-bars,.play-measures,.play-measure-grid,.play-sample'
        )
      )
        .filter((n) => n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.className)
    )
    assert.deepEqual(overflow, [], [x, y, z].join('x') + ': ' + overflow)
    if (x === 734 || z === 2) await shot(el('.play-sources'), 'narrow-' + x)
    await el('.annual').evaluate((n) => {
      n.scrollTop = n.scrollHeight
    })
    assert.ok(
      await el('.play-sources .annual-history')
        .last()
        .evaluate((n) => {
          const r = n.getBoundingClientRect()
          return n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        })
    )
  }
  await w.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await group('liked').press('Escape')
  await focus(library)
  await distribution.waitFor({ state: 'detached' })
  await library.press('Enter')
  await distribution.waitFor()
  assert.equal(await el('.library-reveal').evaluate((n) => n.getAnimations().length), 0)
  await nav('origin').press('Escape')
  await focus(toggle)
  await coverage.waitFor({ state: 'detached' })
  await toggle.press('Enter')
  await coverage.waitFor()
  assert.equal(await el('.play-reveal').evaluate((n) => n.getAnimations().length), 0)
  await checkControls(w, 'P1 forced colors')
  await resize(1366, 820)
  await w.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' })
  await send({ type: 'settings', patch: { language: 'zh', reduce: false } })
  await nav('source').click()
  await playSource.click()
  await el('.hist-row').first().waitFor()
  assert.match(await el('.hist-summary').innerText(), /18 分钟/)
  await w.keyboard.press('Control+a')
  await w.getByRole('button', { name: '所选报告', exact: true }).first().click()
  await el('.report-scope').waitFor()
  assert.equal(await el('.track-continuity').count(), 0)
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await coverage.waitFor()
  assert.match(await coverage.innerText(), /18 分钟 \/ 18 分钟[\s\S]*100%/)
  if ((await library.getAttribute('aria-expanded')) !== 'true') await library.click()
  await group('genre').click()
  await distribution.getByText('100%', { exact: true }).first().waitFor()
  assert.doesNotMatch(await distribution.innerText(), /未知/)
  await el('.report-scope button').click()
  await coverage.getByText(/88 分钟 \/ 100 分钟/).waitFor()
  await distribution.getByText('88%', { exact: true }).first().waitFor()
  await range('04-01', '04-30')
  await toggle.click()
  await el('.play-message')
    .getByText(/记录不一致/)
    .waitFor()
  assert.equal(await el('.play-columns').count(), 0)
  assert.equal(await el('.annual-total strong').innerText(), '4')
  await el('.play-retry').click()
  await focus(toggle)
  await range('05-01', '05-31')
  await toggle.click()
  await el('.play-contents')
    .getByText(/仅有汇总/)
    .waitFor()
  assert.equal(await el('.play-columns').count(), 0)
  await library.click()
  await distribution.getByText('访谈', { exact: true }).waitFor()
  await range('06-01', '06-30')
  await toggle.click()
  await samples.waitFor()
  assert.deepEqual(await samples.locator('b').allTextContents(), ['75%', '25%', '20%'])
  await send({ type: 'settings', patch: { historySkip: 0 } })
  await samples.getByText('短听后切换').waitFor({ state: 'detached' })
  assert.deepEqual(await samples.locator('b').allTextContents(), ['75%', '20%'])
  await send({ type: 'settings', patch: { historySkip: 10 } })
  await samples.getByText('短听后切换').waitFor()
  await library.click()
  await group('album').click()
  await distribution.getByText(/网易云 #590/).waitFor()
  await distribution.getByText(/酷狗 #590/).waitFor()
  await group('album').press('Escape')
  await focus(library)
  await distribution.waitFor({ state: 'detached' })
  await shot(el('.play-breakdown'), 'measures')
  console.log(
    'PASS library metadata, missing labels, scoped totals, album identities, whole plays, restarts and live threshold'
  )
  await range()
  await view('months').click()
  assert.deepEqual((await read()).queue, initial.queue)
  await el('.annual-play').click()
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 0.3)
  const playing = await read()
  assert.deepEqual(
    playing.queue.map((row) => row.id),
    ['B', 'C', 'E', 'A', 'F', 'G', 'H']
  )
  assert.equal(playing.startedSession, playing.session)
  await send({ type: 'toggle' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS listening patterns: elapsed windows, medians, overlap, 7-day follow-up, concentration, months, credits, play details, sessions, drill-down, missing and inconsistent records, keyboard, scale and playback'
  )
} finally {
  await app?.close()
  profile.remove()
}
