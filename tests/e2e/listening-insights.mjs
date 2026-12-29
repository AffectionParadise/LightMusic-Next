import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { guideWave } from '../helpers/guide-wave.mjs'
import { checkControls } from '../helpers/browser-ui.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-insights-'))
const output = resolve('.scratch/runs/listening-insights')
mkdirSync(output, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE

// 沿用设计示例的五个虚构标题和 100 分钟报告时长。D 仅有汇总记录，无可播放文件。E 跨越周六午夜。
const titles = { A: '潮汐笔记', B: '北岸来信', C: '纸月亮', D: '橙花', E: '末班渡船' }
const ids = Object.keys(titles)
const data = {},
  listening = {},
  historyLog = []
const day = Date.UTC(2026, 5, 1) / 86400000
const wave = guideWave()
for (const id of ids) {
  const title = titles[id],
    artist = id === 'C' ? '虚构的很长很长的歌手完整联合署名与乐团名称' : '样例'
  listening[id] = { id, title, artist, slots: {} }
  if (id === 'D') continue
  const path = join(profile.path, id + '.wav')
  writeFileSync(path, wave)
  data[id] = { id, title, artist, album: '', format: 'WAV', duration: 24, path }
}
for (const [id, days] of [
  ['A', 2],
  ['B', 30],
  ['D', 7]
])
  listening[id].slots[(day - days) * 4] = 60000
for (const [id, date, period, minutes] of [
  ['B', 1, 1, 6],
  ['B', 2, 3, 6],
  ['C', 3, 3, 8],
  ['A', 6, 2, 36],
  ['E', 6, 3, 10],
  ['B', 8, 1, 6],
  ['C', 10, 3, 10],
  ['D', 11, 3, 12],
  ['B', 12, 3, 6]
]) {
  const k = (day + date - 1) * 4 + period,
    ms = minutes * 60000
  const slots = id === 'E' ? { [k]: 240000, [k + 1]: 360000 } : { [k]: ms }
  Object.assign(listening[id].slots, slots)
  if (id === 'D') continue
  const started = +new Date(2026, 5, date, id === 'E' ? 23 : period * 6, id === 'E' ? 56 : 0)
  historyLog.push({
    ...listening[id],
    slots,
    started,
    updated: started + ms,
    ms,
    duration: ms / 1000,
    covered: ms / 1000,
    key: 'e' + (historyLog.length + 1),
    end: 'ended'
  })
}
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data,
    historyLog,
    listening: Object.values(listening),
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: Object.keys(data) },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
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
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(8000)
  const win = await app.browserWindow(w)
  const resize = async (x, y, z = 1) => {
    await win.evaluate(
      (b, [x, y, z]) => {
        b.setSize(x, y)
        b.webContents.setZoomFactor(z)
      },
      [x, y, z]
    )
    await w.waitForTimeout(320)
  }
  const el = (selector) => w.locator(selector)
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  const state = () => w.evaluate(() => window.light.initial())
  const focus = async (locator) => {
    await locator.waitFor()
    assert.ok(await locator.evaluate((n) => n === document.activeElement), 'focus ' + locator)
  }
  const snapshot = async (target, file) => {
    await target.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await w.mouse.move(1, 1)
    await w.waitForTimeout(350)
    const png = await win.evaluate(async (b) =>
      (await b.webContents.capturePage()).toPNG().toString('base64')
    )
    writeFileSync(join(output, file + '.png'), Buffer.from(png, 'base64'))
    // 用完整窗口检查布局，并按易读比例截取指南所需面板。
    if (file === 'footprints' || file === 'matrix') {
      const panel = file === 'footprints' ? el('.report-insights') : target
      const { x, y, width, height } = await panel.boundingBox()
      await w.screenshot({
        path: join(output, file + '-panel.png'),
        clip: { x: x - 12, y: y - 12, width: width + 24, height: height + 24 }
      })
    }
  }
  const range = async (end = '14') => {
    await el('[data-range=custom]').click()
    await w.getByLabel('开始日期').fill('2026-06-01')
    await w.getByLabel('结束日期').fill('2026-06-' + end)
    await el('.date-apply').click()
    await el('.annual-sub')
      .getByText(new RegExp('06-01.*06-' + end))
      .waitFor()
  }
  const back = async (target) => {
    await el('.hist-back').click()
    await focus(target)
  }
  await resize(1366, 768)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.getByRole('button', { name: '听歌报告', exact: true }).first().click()
  await el('[data-range=all]').click()
  await el('.annual-total strong').getByText('103', { exact: true }).waitFor()
  assert.equal(await el('.footprint-toggle').count(), 0)
  await range('02')
  await el('.annual-total strong').getByText('12', { exact: true }).waitFor()
  assert.equal(await el('.annual-order').count(), 0)
  assert.match(await el('.annual-history-rank').innerText(), /2 天/)
  await range()
  assert.equal(await el('.annual-total strong').innerText(), '100')
  const initial = await state()
  const toggle = el('.footprint-toggle')
  const first = el('.annual-history-rank').first()
  assert.match(await first.innerText(), /潮汐笔记/)
  const order = el('.annual-order')
  await order.locator('[data-value=time]').press('ArrowRight')
  assert.match(await first.innerText(), /北岸来信[\s\S]*4 天[\s\S]*24 分钟/)
  assert.ok(await el('.annual-history-rank').last().locator('.annual-row').isDisabled())
  await first.locator('.annual-history').click()
  await el('.hist-row').first().waitFor()
  assert.equal(await el('.hist-row').count(), 4)
  await back(first.locator('.annual-history'))
  assert.equal(await order.locator('[data-value=days]').getAttribute('aria-pressed'), 'true')

  // 保持面板挂载，在真实帧上观察入场、退场和反向。
  await toggle.scrollIntoViewIfNeeded()
  const frames = await toggle.evaluate(async (button) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const box = () => document.querySelector('.footprint-reveal')
    const sample = () => {
      const el = box()
      return el && [el.offsetHeight, Number(getComputedStyle(el).opacity), el.inert, el.ariaHidden]
    }
    button.click()
    await frame()
    const entry = sample()
    await Promise.all(
      box()
        .getAnimations()
        .map((a) => a.finished)
    )
    const open = sample()
    button.click()
    await frame()
    let exit = sample()
    while (exit && exit[1] === 1 && box().getAnimations().length) {
      await frame()
      exit = sample()
    }
    button.click()
    await frame()
    const reverse = sample()
    await Promise.all(
      box()
        .getAnimations()
        .map((a) => a.finished)
    )
    return { entry, open, exit, reverse, end: sample() }
  })
  console.log('footprint frames', frames)
  assert.ok(frames.entry[0] < frames.open[0] && frames.entry[1] < 1)
  assert.ok(frames.exit[0] > 0 && frames.exit[1] < 1 && frames.exit[2] && frames.exit[3] === 'true')
  assert.ok(frames.reverse[0] > 0 && !frames.reverse[2])
  assert.deepEqual(frames.end, frames.open)
  const groups = el('.footprint-groups')
  assert.deepEqual(await groups.locator('section > p').allTextContents(), [
    '2 首 · 28 分钟',
    '2 首 · 48 分钟',
    '1 首 · 24 分钟'
  ])
  const gap = el('[data-group=gap]')
  assert.match(await gap.innerText(), /2026-05-02.*2026-06-01.*30 天/)
  await snapshot(groups, 'footprints')
  await gap.locator('.annual-history').click()
  await el('.hist-row').first().waitFor()
  await back(gap.locator('.annual-history'))
  await w.keyboard.press('Escape')
  await groups.waitFor({ state: 'detached' })
  await focus(toggle)
  await toggle.press('Enter')
  await groups.waitFor()

  const weekly = el('.report-weekdays')
  const matrix = el('.week-grid')
  const cell = (i) => matrix.locator('[data-cell="' + i + '"]')
  await weekly.locator('[data-value=matrix]').click()
  await cell(26).waitFor()
  assert.equal(await matrix.locator('button').count(), 28)
  assert.equal(await matrix.locator('button[tabindex="0"]').count(), 1)
  assert.equal(await cell(26).getAttribute('aria-pressed'), 'true')
  await cell(26).press('ArrowDown')
  await focus(cell(27))
  await w.keyboard.press('Escape')
  await focus(cell(26))
  await cell(27).press('Enter')
  assert.match(await el('.week-detail').innerText(), /周六.*4 分钟.*1 天/)
  const details = el('.week-detail button')
  await details.click()
  await el('.hist-row').first().waitFor()
  assert.equal(await el('.hist-row').count(), 1)
  assert.match(await el('.hist-summary').innerText(), /4 分钟/)
  await back(details)
  assert.equal(await cell(27).getAttribute('aria-pressed'), 'true')
  await cell(0).click()
  const lead = el('.week-matrix .insight-track .annual-history')
  await lead.click()
  await el('.hist-row').first().waitFor()
  assert.match(await el('.hist-summary').innerText(), /6 分钟/)
  await back(lead)
  await cell(19).click()
  assert.ok(await el('.week-matrix .insight-single').isDisabled())
  await details.click()
  await el('.hist-coverage').getByText(/12 分钟.*仅有汇总统计/).waitFor()
  assert.equal(await el('.hist-row').count(), 0)
  await back(details)
  await cell(15).click()
  assert.match(await el('.week-detail').innerText(), /18 分钟.*2 天/)
  assert.ok(
    await el('.week-matrix .annual-title b').evaluate(
      (n) => n.clientHeight >= parseFloat(getComputedStyle(n).fontSize)
    )
  )
  await snapshot(weekly, 'matrix')
  await checkControls(w, 'report insights')
  assert.deepEqual((await state()).queue, initial.queue)

  await send({ type: 'settings', patch: { language: 'en', appearanceMode: 'light', reduce: true } })
  await w.getByRole('group', { name: 'Rank tracks by' }).waitFor()
  await toggle.click()
  await groups.waitFor({ state: 'detached' })
  await toggle.click()
  await groups.waitFor()
  assert.equal(await groups.evaluate((n) => n.parentElement.getAnimations().length), 0)
  const sizes = [
    [1920, 1080, 1],
    [1366, 768, 1.25],
    [1280, 900, 1.5],
    [1280, 900, 1.75],
    [1280, 900, 2],
    [1024, 768, 1],
    [734, 564, 1]
  ]
  let transposed = false
  for (const [x, y, z] of sizes) {
    await resize(x, y, z)
    const layout = await w.evaluate(() => {
      const nodes = document.querySelectorAll(
        '.annual,.annual-top,.annual-heading,.annual-order,.annual-row,.annual-length,.report-insights,.insight-summary,.footprint-groups,.insight-track,.annual-title small,.week-detail,.week-grid,.week-grid button'
      )
      return [
        innerWidth,
        innerHeight,
        devicePixelRatio,
        Array.from(nodes)
          .filter((n) => !n.matches('.annual-row small') && n.scrollWidth > n.clientWidth + 1)
          .map((n) => n.className)
      ]
    })
    console.log('layout', x, y, z, layout)
    assert.deepEqual(layout[3], [])
    assert.equal(await cell(15).getAttribute('aria-pressed'), 'true')
    if (await matrix.evaluate((n) => getComputedStyle(n).getPropertyValue('--transpose').trim() === '1')) {
      transposed = true
      await cell(15).press('ArrowDown')
      await focus(cell(19))
    }
    await cell(15).focus()
    if (z === 2 || x === 734) await snapshot(weekly, 'compact-' + x)
    await el('.annual').evaluate((n) => {
      n.scrollTop = n.scrollHeight
    })
    assert.ok(
      await lead.evaluate((n) => {
        const r = n.getBoundingClientRect()
        return n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
      'last detail button must be reachable above playback controls'
    )
  }
  assert.ok(transposed)
  await w.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await checkControls(w, 'report in forced colors')
  await cell(15).press('Home')
  await focus(cell(0))
  await w.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' })
  await resize(1366, 768)
  await send({ type: 'settings', patch: { language: 'zh', reduce: false } })
  await weekly.locator('[data-value=total]').click()
  await matrix.waitFor({ state: 'detached' })
  await range('07')
  assert.equal(await weekly.locator('[data-value=matrix]').count(), 0)
  await range()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await el('.annual-period-link[data-visit=period-3]').click()
  await el('.hist-row').first().waitFor()
  assert.match(await el('.hist-summary').innerText(), /12 分钟/)
  await w.keyboard.press('Control+a')
  await w.getByRole('button', { name: '所选报告', exact: true }).first().click()
  await el('.report-scope').waitFor()
  await toggle.click()
  assert.equal(await el('.annual-total strong').innerText(), '34')
  assert.deepEqual(await groups.locator('section > p').allTextContents(), ['3 首 · 34 分钟', '0 首'])
  assert.equal(await groups.locator('[data-group=gap]').count(), 0)
  await weekly.locator('[data-value=matrix]').click()
  assert.ok(await cell(0).isDisabled())
  await cell(27).click()
  await details.click()
  await el('.hist-row').first().waitFor()
  assert.match(await el('.hist-summary').innerText(), /4 分钟/)
  await back(details)
  await el('.report-scope button').click()
  await el('.annual-total strong').getByText('100', { exact: true }).waitFor()
  await order.locator('[data-value=days]').click()

  const checkQueue = async (trigger, expected, selected) => {
    const before = (await state()).session
    await trigger.click()
    await w.waitForFunction((session) => {
      const player = document.querySelector('#audio-system').dataset
      return Number(player.session) > session && Number(player.clock) > 0.3
    }, before)
    const current = await state()
    assert.equal(current.startedSession, current.session)
    assert.deepEqual(
      current.queue.map((row) => row.id),
      expected
    )
    assert.equal(current.queue.find((row) => row.key === current.current).id, selected)
    await send({ type: 'toggle' })
  }
  await checkQueue(el('.annual-play'), ['B', 'C', 'E', 'A'], 'B')
  await checkQueue(el('.annual-history-rank').nth(2).locator('.annual-row'), ['B', 'C', 'E', 'A'], 'E')
  await checkQueue(gap.locator('.insight-single'), ['B'], 'B')
  await checkQueue(el('.week-matrix .insight-single'), ['A'], 'A')
  assert.deepEqual(errors, [])
  console.log(
    'PASS days, groups, matrix, selection, return focus, live playback, motion and compact layout'
  )
} finally {
  await app?.close()
  profile.remove()
}
