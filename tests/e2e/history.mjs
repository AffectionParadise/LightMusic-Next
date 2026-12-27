import { watchHover, dismissMenu } from '../helpers/hover-return.mjs'
import { listeningLibrary } from '../helpers/listening-library.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { answerPrompt } from '../helpers/decision.mjs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { checkListBox } from '../helpers/list-checkbox.mjs'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'lm-history-check-'))

const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const year = new Date().getFullYear()
const { tracks, ids, lists } = listeningLibrary(dir)
const listening = [
  {
    id: 't1',
    title: tracks[1].title,
    artist: tracks[1].artist,
    slots: { [(Date.UTC(year - 1, 0, 1) / 86400000) * 4]: 40000 }
  }
]
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    lists,
    history: ids,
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
let app = await launch()

const errors = []
async function open() {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await w.getByRole('button', { name: '播放历史', exact: true }).first().click()
  await w.locator('.hist-row').first().waitFor()
  return w
}
try {
  let w = await open()
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const state = () => w.evaluate(() => window.light.initial())
  const page = () => w.evaluate(() => window.light.historyPage(0))
  const total = () => w.evaluate(async () => (await window.light.listeningReport({ kind: 'all' })).ms)
  const tab = (n) => w.locator('.hist-tabs button').nth(n).click()
  const play = (id, position = 0) => send({ type: 'play', ids: [id], position })
  async function waitForId(id, minimum = 0.45) {
    const start = Date.now()
    while (Date.now() - start < 8000) {
      const s = await state()
      if (s.startedSession === s.session && s.queue.find((x) => x.key === s.current)?.id === id) {
        const time = await w.locator('#audio-system').evaluate((el) => Number(el.dataset.clock))
        if (time >= minimum && (s.privateSession || (await page()).events[0]?.position >= minimum)) return
      }
      await w.waitForTimeout(70)
    }
    throw Error('No acknowledged playback clock for ' + id)
  }
  async function checkHistoryPlay(button, id) {
    const ready = w.locator('.hist-body[aria-busy=false] .hist-scroll')
    await ready.waitFor()
    // A refresh can finish between two Playwright assertions. Observe every
    // commit from the click through the first acknowledged playback position.
    const observation = await w.locator('.hist-page').evaluateHandle((root) => {
      const body = root.querySelector('.hist-body')
      const list = body.querySelector('.hist-scroll')
      const batch = root.querySelector('.hist-summary .hist-batch')
      const top = body.getBoundingClientRect().top
      const issues = new Set()
      let since
      const observer = new MutationObserver(() => {
        if (body.ariaBusy === 'true') since ??= performance.now()
        else since = undefined
        if (Math.abs(body.getBoundingClientRect().top - top) > 0.5) issues.add('list shifted')
        if (!list.isConnected || root.querySelector('.hist-empty')) issues.add('results cleared')
        if (batch && !batch.isConnected) issues.add('selection toolbar remounted')
        if (since !== undefined && performance.now() - since < 250 && root.querySelector('.hist-loading'))
          issues.add('refresh notice flashed')
      })
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy'] })
      return () => {
        observer.disconnect()
        return [...issues]
      }
    })
    await button.click()
    await waitForId(id)
    await ready.waitFor()
    assert.deepEqual(await observation.evaluate((finish) => finish()), [])
    await observation.dispose()
  }
  const pause = async () => {
    if ((await state()).playing) await send({ type: 'toggle' })
  }
  const undo = async () => {
    await w.locator('.hist-undo button').click()
    await w.locator('.hist-undo').waitFor({ state: 'detached' })
  }
  assert.equal((await page()).total, 0)
  assert.equal(await total(), 40000)
  assert.equal(await w.locator('.hist-date').first().innerText(), '早期记录')
  const check = w.locator('.hist-check')
  const checkExit = await watchHover(check)
  await check.click()
  const selectionActions = w.locator('.hist-count')
  const selectionActionsExit = await watchHover(selectionActions)
  await selectionActions.click()
  await dismissMenu(w)
  await selectionActionsExit()
  await check.click()
  await checkExit()
  const firstArt = w.locator('.hist-cover').first()
  const artExit = await watchHover(firstArt, { part: '.hist-hover', properties: ['opacity'] })
  await firstArt.press('Tab')
  await artExit({ stationary: true })
  await firstArt.click({ button: 'right' })
  await dismissMenu(w)
  await artExit()
  const boxes = w.locator('.hist-row input[data-multi]')
  const firstBox = boxes.first()
  const initialSession = (await state()).session
  await checkListBox(firstBox, 'empty')
  await firstBox.press('Space')
  await checkListBox(firstBox, 'checked')
  assert(
    await firstBox.evaluate(
      (el) =>
        el === document.activeElement && getComputedStyle(el.nextElementSibling).outlineStyle === 'solid'
    )
  )
  await w.locator('.hist-scroll').screenshot({
    path: resolve('.scratch/runs/checkboxes/history-' + scale + '.png'),
    animations: 'disabled'
  })
  await boxes.nth(2).click({ modifiers: ['Shift'] })
  assert.equal(await w.locator('.hist-row input:checked').count(), 3)
  await w.keyboard.press('Escape')
  await firstBox.dblclick({ position: { x: 2, y: 14 } })
  assert.equal(await w.locator('.hist-row input:checked').count(), 0)
  assert.equal((await state()).session, initialSession)
  await w.getByRole('checkbox', { name: '选择 光落在你肩上' }).check()
  const cover = w.getByRole('button', { name: '播放 · 风吹过北岸', exact: true })
  const scrollTop = () => w.locator('.hist-scroll').evaluate((el) => el.scrollTop)
  await cover.evaluate((el) => {
    el.closest('.hist-scroll').scrollTop = el.closest('.hist-row').offsetTop
  })
  const anchor = await scrollTop()
  assert(anchor > 0)
  await checkHistoryPlay(cover, 't5')
  assert.equal((await state()).history[0], 't5')
  assert.equal(await scrollTop(), anchor)
  await w.keyboard.press('Delete')
  await w.locator('.hist-undo').waitFor()
  assert(!(await state()).history.includes('t1'))
  assert((await state()).history.includes('t5'))
  assert((await total()) >= 40000)
  await undo()
  assert((await state()).history.includes('t1'))
  await waitForId('t5', 3.1)
  await pause()
  const first = (await page()).events[0]
  assert(first.ms > 2300)
  await w.locator('.hist-search input').fill('暮色航线')
  await checkHistoryPlay(w.locator('.hist-play'), 't2')
  await pause()
  await w.locator('.hist-search input').fill('')
  await w.locator('.hist-body[aria-busy=false]').waitFor()
  console.log('PASS history replay keeps the list, filtered results and selection toolbar stable')
  const before = await total()
  const second = (await page()).events[0]
  assert.equal(before, 40000 + first.ms + second.ms)
  await tab(1)
  const day = w.locator('.hist-day button[aria-expanded]:not([aria-haspopup])').first()
  await day.click({ button: 'right' })
  await w.getByRole('menu', { name: '播放历史操作' }).waitFor()
  await w.keyboard.press('Escape')
  assert.equal(await day.getAttribute('aria-expanded'), 'true')
  assert.ok(await day.evaluate((el) => el === document.activeElement))
  await day.click()
  // Dated and legacy groups have different labels and only the former has a report.
  await w.locator('.hist-day').getByText('早期记录', { exact: true }).waitFor()
  const groupActions = await w.locator('.hist-day').evaluateAll((groups) =>
    groups.map((group) => {
      const menu = group.querySelector('button[aria-haspopup="menu"]').getBoundingClientRect()
      const report = group.querySelector('.hist-group-report')?.getBoundingClientRect()
      return {
        inset: group.getBoundingClientRect().right - menu.right,
        gap: report && menu.left - report.right
      }
    })
  )
  assert.ok(groupActions.some(({ gap }) => gap === undefined))
  assert.ok(groupActions.some(({ gap }) => gap > 0 && gap <= 10))
  for (const { inset } of groupActions) {
    assert.ok(inset >= 0 && inset <= 10)
    assert.ok(Math.abs(inset - groupActions[0].inset) < 1)
  }
  await w.locator('.hist-locate').click()
  await w.locator('.hist-row:focus').waitFor()
  assert.match(await w.locator('.hist-row:focus').innerText(), /暮色航线/)
  await w.locator('.hist-row').filter({ hasText: '暮色航线' }).first().click()
  await w.keyboard.press('Delete')
  await w.locator('.hist-undo').waitFor()
  assert.equal(await total(), before - second.ms)
  await undo()
  assert.equal(await total(), before)
  await tab(2)
  await w.getByRole('button', { name: '继续播放 · 风吹过北岸' }).click()
  await waitForId('t5')
  await pause()
  assert(Math.abs((await page()).events[0].start - first.position) < 0.5)
  await tab(0)
  await w.locator('.hist-search input').fill('glznjs')
  await w.locator('.hist-body[aria-busy=false]').waitFor()
  await w.locator('.hist-row').filter({ hasText: '光落在你肩上' }).waitFor()
  assert.equal(await w.locator('.hist-row').count(), 1)
  await w.locator('.hist-search input').fill('')
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.locator('.hist-inspect').first().click()
  await w.locator('.hist-detail').waitFor()
  const movingArt = () => w.waitForFunction(() =>
    document.getAnimations().some((a) => a.id === 'entity-cover' && a.effect.target.matches('.hist-art'))
  )
  await movingArt()
  const reversal = await w.evaluate(async () => {
    const flight = () => document.getAnimations().find((a) => a.id === 'entity-cover')
    const rect = (a, at) => {
      a.pause()
      a.currentTime = at
      const { left, top, width } = a.effect.target.getBoundingClientRect()
      return [left, top, width]
    }
    const opening = flight()
    const source = rect(opening, 30)
    document.querySelector('.hist-detail-head button').click()
    await new Promise((resolve) => requestAnimationFrame(resolve))
    const back = flight()
    if (!back) throw Error('History drawer dropped the interrupted cover')
    if (back.effect.getTiming().duration >= opening.effect.getTiming().duration)
      throw Error('A short reversal restarted the full animation')
    const start = rect(back, 0)
    back.play()
    return source.map((value, i) => Math.abs(value - start[i]))
  })
  assert.ok(
    reversal.every((d) => d < 2),
    'Return starts on the visible cover'
  )
  await w.locator('.hist-detail').waitFor({ state: 'detached' })
  await w.waitForFunction(() => !document.querySelector('[data-cover-flight]'))
  await w.locator('.hist-inspect').first().click()
  await movingArt()
  await w.waitForFunction(() => !document.querySelector('[data-cover-flight]'))
  assert.equal(await w.locator('.hist-detail .hist-art').evaluate((el) => el.style.opacity), '')
  await w.keyboard.press('Escape')
  await movingArt()
  await w.locator('.hist-detail').waitFor({ state: 'detached' })
  await w.waitForFunction(() => !document.querySelector('[data-cover-flight]'))
  console.log('PASS history cover to detail and back to the same record')
  await w.locator('.hist-inspect').first().click()
  await movingArt()
  const backToHistory = () => w.getByRole('button', { name: '返回播放历史', exact: true }).click()
  const trackReport = w.locator('.hist-track-report')
  await trackReport.click()
  await w.locator('.annual-total').waitFor()
  assert.match(await w.locator('.report-scope').innerText(), /风吹过北岸/)
  const info = w.locator('.annual-head .btn[aria-expanded]').first()
  const infoExit = await watchHover(info)
  await info.click()
  await info.press('Enter')
  await infoExit()
  const details = w.locator('.annual-history-rank button.annual-history').first()
  const detailsExit = await watchHover(details)
  await w.locator('.annual-history-rank').first().click({ button: 'right' })
  await w.getByRole('menuitem', { name: '查看播放明细', exact: true }).click()
  await w.locator('.hist-row').first().waitFor()
  assert.equal(await w.locator('.hist-row').filter({ hasText: '暮色航线' }).count(), 0)
  await w.locator('.hist-back').click()
  await w.locator('.annual-total').waitFor()
  assert(
    await w
      .locator('.annual-history-rank button.annual-history')
      .first()
      .evaluate((n) => n === document.activeElement)
  )
  await detailsExit()
  await backToHistory()
  await trackReport.waitFor()
  assert(await trackReport.evaluate((n) => n === document.activeElement))
  // Returning to the report action can leave the artwork above the viewport.
  const clipped = await w.locator('.hist-detail .hist-art').evaluate(el =>
    el.getBoundingClientRect().bottom <= el.closest('.hist-detail').getBoundingClientRect().top
  )
  await w.keyboard.press('Escape')
  if (clipped) assert.equal(await w.locator('[data-cover-flight]').count(), 0)
  else await movingArt()
  await w.locator('.hist-detail').waitFor({ state: 'detached' })
  const today = w.locator('.hist-week-plot button').last()
  const weekExit = await watchHover(today, { part: 'i', properties: ['scale'] })
  await today.press('Tab')
  await weekExit({ stationary: true })
  await w.keyboard.press('Shift+Tab')
  await weekExit()
  await today.click()
  await w.locator('.hist-organize button').first().click()
  assert.match(await w.locator('.hist-day').first().innerText(), /–/)
  await w.locator('.hist-row').filter({ hasText: '暮色航线' }).first().click()
  await w.locator('.hist-report').click()
  await w.locator('.annual-total').waitFor()
  assert.match(await w.locator('.report-scope').innerText(), /1 条记录/)
  assert.match(await w.locator('.annual-history-rank').first().innerText(), /暮色航线/)
  await backToHistory()
  await w.locator('.hist-row input:checked').waitFor()
  assert.equal(await w.locator('.hist-organize button').first().getAttribute('aria-pressed'), 'true')
  await w.keyboard.press('Escape')
  await w.locator('.hist-report').click()
  await w.locator('.annual-total').waitFor()
  assert.equal(await w.locator('.annual-chart button').count(), 4)
  await w.locator('.bucket-detail').click()
  await w.locator('.hist-row').first().waitFor()
  assert.match(await w.locator('.hist-chips').innerText(), /时段/)
  await w.locator('.hist-back').click()
  await w.locator('.annual-total').waitFor()
  await backToHistory()
  await w.getByText('清除筛选', { exact: true }).first().click()
  await w.locator('.hist-report').click()
  const dayCell = w.locator('.annual-calendar g[role=button][tabindex="0"]')
  await dayCell.press('Enter')
  await w.locator('.hist-row').first().waitFor()
  await w.locator('.hist-back').click()
  await dayCell.waitFor()
  assert(await dayCell.evaluate((n) => n === document.activeElement))
  await w.locator('.annual-total').waitFor()
  await w.locator('.annual-history-rank button.annual-history').first().click()
  await w.locator('.hist-row').first().waitFor()
  assert.equal(
    await w
      .locator('.hist-tabs button[aria-pressed=true]')
      .innerText()
      .then((v) => v.includes('时间轴')),
    true
  )
  assert.equal(await w.locator('.hist-day').getByText('早期记录').count(), 0)
  await w.getByText('清除筛选', { exact: true }).first().click()
  await w.locator('.hist-search input').fill('暮色航线')
  await w.locator('.hist-body[aria-busy=false]').waitFor()
  const matches = w.locator('.hist-row').filter({ hasText: '暮色航线' })
  await matches.nth(1).waitFor()
  assert.equal(await matches.count(), 2)
  assert.match(await matches.last().innerText(), /早期记录/)
  await w.locator('.hist-report').click()
  await w.locator('.annual-total').waitFor()
  assert.match(await w.locator('.report-scope').innerText(), /筛选结果[\s\S]*1 条记录/)
  await w.getByRole('button', { name: '切换到完整报告' }).click()
  await w.locator('.annual-total').waitFor()
  assert.equal(await w.locator('.report-scope').count(), 0)
  await backToHistory()
  await w.locator('.hist-row').first().waitFor()
  assert.equal(await w.locator('.hist-search input').inputValue(), '暮色航线')
  await w.locator('.hist-search input').fill('')
  const baseline = await total()
  const records = (await page()).total
  await w.getByRole('button', { name: '本次启动隐私播放' }).click()
  await w.locator('.history-private-badge').waitFor()
  await play('t8')
  await waitForId('t8')
  await pause()
  assert.equal((await page()).total, records)
  assert.equal(await total(), baseline)
  await w.locator('.history-private-badge').click()
  await send({ type: 'settings', patch: { historyReports: false } })
  await play('t3')
  await waitForId('t3')
  await pause()
  assert.equal((await page()).total, records + 1)
  assert.equal(await total(), baseline)
  await send({ type: 'settings', patch: { historyReports: true } })
  const disable = send({ type: 'settings', patch: { historyLimit: 0 } })
  await answerPrompt(w, 'remove')
  await disable
  assert.equal(await total(), baseline)
  assert((await state()).history.length)
  await send({ type: 'settings', patch: { historyLimit: 500 } })
  const json = join(dir, 'history.json')
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ filePath: file, canceled: false })
  }, json)
  await send({ type: 'history', action: 'json', keys: [first.key, 'l:t1'] })
  const raw = readFileSync(json, 'utf8')
  assert(!raw.includes('.wav'))
  assert.equal(JSON.parse(raw).records[1].startedUTC, null)
  const csv = join(dir, 'cancel.csv')
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ filePath: file, canceled: true })
  }, csv)
  await send({ type: 'history', action: 'csv', keys: [first.key] })
  assert(!existsSync(csv))
  await send({ type: 'history', action: 'playlist', keys: ['t2', 't5', 't2'], title: '重听' })
  assert.deepEqual((await state()).lists.find((l) => l.title === '重听').ids, ['t2', 't5', 't2'])
  await send({ type: 'history', action: 'privacy', enabled: true })
  await app.close()
  app = await launch()
  w = await open()
  assert.equal((await page()).total, records + 1)
  assert(!(await state()).privateSession)
  assert.equal(await total(), baseline)
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((b) => b.webContents.getURL().includes('index.html'))
      .setSize(830, 680)
  )
  await send({ type: 'settings', patch: { language: 'en', reduce: true } })
  const manage = w.getByRole('button', { name: 'Manage history', exact: true })
  await manage.click()
  const actions = w.getByRole('menu', { name: 'History actions' })
  await actions.waitFor()
  const rows = await actions.getByRole('menuitem').evaluateAll((items) =>
    items.map((item) => {
      const label = item.querySelector('span')
      return {
        icon: item.querySelector('[data-icon]')?.dataset.icon,
        clipped: !label || label.scrollWidth > label.clientWidth + 1
      }
    })
  )
  assert.deepEqual(
    rows.slice(0, 3).map((row) => row.icon),
    ['historySessions', 'onThisDay', 'rediscover']
  )
  assert.ok(
    rows.every((row) => row.icon && !row.clipped),
    JSON.stringify(rows)
  )
  await w.keyboard.press('Escape')
  assert.ok(await manage.evaluate((el) => el === document.activeElement))
  await manage.click()
  await w.getByRole('menuitem', { name: 'Invert selection' }).click()
  await w.getByRole('button', { name: 'Deselect', exact: true }).click()
  assert.equal(await w.locator('.hist-row input:checked').count(), 0)
  await w.locator('.hist-filter-button').click()
  await w.getByLabel('Platform', { exact: true }).waitFor()
  assert(await w.locator('.hist-header').evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
  await w.locator('.hist-filter-button').click()
  await tab(1)
  await w.locator('.hist-day .hist-group-report').first().click()
  await w.locator('.annual-total').waitFor()
  await w.locator('.report-scope').waitFor()
  await w.getByRole('button', { name: 'Back to playback history' }).click()
  await w.locator('.hist-day .hist-group-report:focus').waitFor()
  await w
    .locator('.hist-day')
    .first()
    .getByRole('button', { name: /More actions/ })
    .click()
  await w.getByRole('menuitem', { name: 'Save and export' }).hover()
  await w.getByRole('menuitem', { name: 'Save as playlist', exact: true }).click()
  await w.locator('.hist-create').waitFor()
  await w.locator('.popup-menu').first().waitFor({ state: 'hidden' })
  await w.getByRole('textbox', { name: 'Playlist name' }).fill('One day')
  await w.locator('.hist-create button[type=submit]').click()
  await w.locator('.hist-create').waitFor({ state: 'detached' })
  assert((await state()).lists.some((l) => l.title === 'One day'))
  await send({ type: 'history', action: 'clearRecent' })
  assert.equal(await total(), baseline)
  await undo()
  const clear = send({ type: 'clearHistory' })
  await answerPrompt(w, 'remove')
  await clear
  assert.equal((await page()).total, 0)
  assert.deepEqual((await page()).legacy, [])
  assert.equal(await total(), 0)

  // A double-click on the repeat count bubbles independently of the two clicks.
  await tab(1)
  for (let i = 0; i < 2; i++) {
    await play('t3')
    await waitForId('t3')
    await pause()
  }
  const repeat = w.locator('.hist-group').filter({ hasText: '×2' })
  await repeat.waitFor()
  const merge = w.locator('.hist-merge')
  assert.equal(await merge.getAttribute('aria-pressed'), 'true')
  await merge.press('Space')
  await repeat.waitFor({ state: 'detached' })
  assert.equal(await w.locator('.hist-row').count(), 2)
  assert.equal(await merge.getAttribute('aria-pressed'), 'false')
  await merge.click()
  await repeat.waitFor()
  const paused = await state()
  await repeat.dblclick()
  assert.equal(await repeat.getAttribute('aria-expanded'), 'false')
  await repeat.click()
  assert.equal(await repeat.getAttribute('aria-expanded'), 'true')
  assert.equal(await w.locator('.hist-row').count(), 2)
  await repeat.press('Enter')
  assert.equal(await repeat.getAttribute('aria-expanded'), 'false')
  await repeat.locator('svg').dblclick()
  const unchanged = await state()
  assert.equal(unchanged.session, paused.session)
  assert.equal(unchanged.playing, false)
  assert.deepEqual(unchanged.queue, paused.queue)
  assert.equal(await w.locator('.hist-row[data-picked=true]').count(), 0)
  await w.locator('.hist-cover').first().dblclick()
  await waitForId('t3')
  await pause()
  assert.equal((await state()).session, paused.session + 1)
  await w.locator('.hist-song b').first().dblclick()
  await waitForId('t3')
  assert.equal((await state()).session, paused.session + 2)
  console.log('PASS repeat count toggles only, cover and row each play once')
  assert.deepEqual(errors, [])
  console.log(
    'PASS history · legacy, stable selection, clock, resume, scoped reports, calendar, time slots, session grouping, focus restoration, report drill-down, deletion, undo, search, privacy, exports, playlist, restart and compact English layout'
  )
} finally {
  await app.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
}
