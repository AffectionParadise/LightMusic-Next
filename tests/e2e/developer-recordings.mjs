import { clickGlyph } from '../helpers/icon-target.mjs'
import { _electron as electron } from 'playwright'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

const profile = mkdtempSync(join(tmpdir(), 'lightmusic-diagnostics-'))
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({ version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false } })
)
const shots = resolve('.scratch/runs/developer')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const errors = []
const app = await launch()
const w = await app.firstWindow()
w.setDefaultTimeout(8500)
w.on('pageerror', (e) => errors.push(e.message))
const read = (kind = 'runtime') => w.evaluate((k) => window.light.recording(k, 'read', 0), kind)
const prefs = () => w.evaluate(async () => (await window.light.initial()).prefs)
const set = (patch) => w.evaluate((p) => window.light.send({ type: 'settings', patch: p }), patch)
const waitPref = (key, value) =>
  w.waitForFunction(([k, v]) => window.light.initial().then((s) => s.prefs[k] === v), [key, value])
const click = (label) => w.getByRole('button', { name: label, exact: true }).first().click()
const form = w.locator('.pref-page')
const panel = w.locator('.dev-overlay')
const field = (key) => form.locator('[data-pref="' + key + '"]')
async function toggle(key, value) {
  const box = field(key).locator('input')
  if ((await box.isChecked()) !== value) await box.click()
  await waitPref(key, value)
}
async function choose(key, value) {
  await field(key).locator(`button[data-value="${value}"]`).click()
  await waitPref(key, value)
}
const shot = async (name) => {
  await w.waitForTimeout(300)
  await w.screenshot({ path: join(shots, name + '.png') })
  assert.deepEqual(
    await w
      .locator('.dev-recorder, .dev-query, .dev-lines, .dev-monitor, .pref-page, .dev-overlay .body')
      .evaluateAll((nodes) =>
        nodes.filter((n) => n.scrollWidth > n.clientWidth + 2).map((n) => n.className)
      ),
    []
  )
}
const resize = async (x, y) => {
  await app.evaluate(
    ({ BrowserWindow }, size) =>
      BrowserWindow.getAllWindows()
        .find((v) => v.webContents.getURL().endsWith('#main'))
        .setContentSize(...size),
    [x, y]
  )
  await w.waitForTimeout(300)
}
const key = (key) => w.keyboard.press(key)
const waitLog = (text) =>
  w.waitForFunction(
    (text) =>
      window.light.recording('runtime', 'read', 0).then((v) => v.lines.some((line) => line.text === text)),
    text
  )
let runtimeFile, memoryFile
try {
  await w.locator('main').waitFor()
  await w.waitForTimeout(500)
  await key('Escape')
  await resize(1110, 770)
  assert.equal((await read('memory')).points.length, 0)
  assert.ok(!existsSync((await read()).path))
  assert.ok(!existsSync((await read('memory')).path))
  await assert.rejects(() => w.evaluate(() => window.light.recording('other', 'folder', 0)))
  await assert.rejects(() => w.evaluate(() => window.light.recording('runtime', 'read', -1)))
  await w.evaluate(() => {
    window.testLogCopy = ''
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: async (text) => {
        window.testLogCopy = text
      }
    })
  })
  await app.evaluate(({ shell }) => {
    shell.openPath = async (dir) => {
      globalThis.testFolder = dir
      return ''
    }
  })
  await click('设置')
  await click('开发者')
  await form.locator('.dev-versions').waitFor()
  const summary = await w.evaluate(() => window.light.developerInfo())
  await click('复制诊断摘要')
  await w.waitForFunction(() => window.testLogCopy.startsWith('{'))
  assert.deepEqual(JSON.parse(await w.evaluate(() => window.testLogCopy)), summary)
  await click('播放引擎诊断')
  await w.locator('.pref-content h3').filter({ hasText: '播放引擎' }).waitFor()
  await click('开发者')
  await field('consoleCapture').locator('input').waitFor()
  console.log('PASS resource report, clipboard payload and engine diagnostics navigation')
  assert.equal(await field('consoleCapture').locator('input').isChecked(), true)
  await w.evaluate(() => {
    console.info('[Library] Index ready')
    console.warn('[Player] Waiting for buffer')
    console.error('[Player] Test decoder error')
    console.warn('[Library] Missing artwork')
    console.warn('[Source] access_token=SECRET_SHOULD_NOT_APPEAR')
  })
  await waitLog('Waiting for buffer')
  await form.getByText('Waiting for buffer', { exact: false }).first().waitFor()
  assert.ok(!JSON.stringify((await read()).lines).includes('SECRET_SHOULD_NOT_APPEAR'))
  const checkLogText = async () => {
    const text = w.locator('.dev-line span').first()
    await text.waitFor()
    assert.ok(
      await text.evaluate(
        (node) => getComputedStyle(node).color === getComputedStyle(node.closest('.dev-recorder')).color
      )
    )
  }
  await checkLogText()
  await shot('runtime')
  await form.getByLabel('日志级别').locator('[data-value=warn]').click()
  await form.getByLabel('日志模块').selectOption('Player')
  const query = form.getByLabel('搜索运行日志')
  await query.fill('BUFFER')
  assert.equal(await form.locator('.dev-line').count(), 1)
  await click('复制结果')
  await w.waitForFunction(() => window.testLogCopy.includes('[Player] Waiting for buffer'))
  assert.ok(!(await w.evaluate(() => window.testLogCopy)).includes('decoder error'))
  await clickGlyph(w, form.getByRole('button', { name: '清除筛选', exact: true }))
  assert.equal(await query.inputValue(), '')
  await form.getByLabel('日志级别').locator('[data-value=all]').click()
  const line = form.locator('.dev-line').first()
  await line.press('Control+a')
  assert.equal(await form.locator('.dev-line[aria-pressed=true]').count(), 2)
  await line.press('Control+f')
  assert.ok(await query.evaluate((el) => el === document.activeElement))
  const session = await w.context().newCDPSession(w)
  const compose = (text) => session.send('Input.imeSetComposition', {
    text, selectionStart: text.length, selectionEnd: text.length
  })
  await compose('pin')
  assert.equal(await query.inputValue(), 'pin')
  assert.equal(await form.locator('.dev-line[aria-pressed=true]').count(), 2)
  await query.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape', keyCode: 229, bubbles: true, cancelable: true
  })))
  await compose('')
  assert.equal(await query.inputValue(), '')
  assert.equal(await form.locator('.dev-line[aria-pressed=true]').count(), 2)
  await session.detach()
  await line.press('Control+i')
  assert.equal(await form.locator('.dev-line[aria-pressed=true]').count(), 0)
  await line.press('Space')
  await line.press('Shift+End')
  await form.locator('.dev-line:focus').last().waitFor()
  assert.equal(await form.locator('.dev-line[aria-pressed=true]').count(), 2)
  await w.keyboard.press('Escape')
  assert.equal(await form.locator('.dev-line[aria-pressed=true]').count(), 0)
  await form.locator('.dev-line').first().click()
  await form
    .locator('.dev-line')
    .nth(1)
    .click({ modifiers: ['Shift'] })
  assert.equal(await form.locator('.dev-line[aria-pressed=true]').count(), 2)
  await click('复制选中')
  await w.waitForFunction(() => window.testLogCopy.split('\n').length === 2)
  await click('暂停刷新')
  await w.evaluate(() => console.info('[Player] Not shown until resume'))
  await waitLog('Not shown until resume')
  assert.equal(await form.locator('.dev-line').count(), 2)
  await click('继续刷新')
  await form.locator('.dev-line').nth(2).waitFor()
  await click('清空')
  await form.locator('.dev-line').first().waitFor({ state: 'detached' })
  console.log('PASS trusted requests, log capture, masking, filters, selection, pause, copy and clear')
  await toggle('runtimeLogEnabled', true)
  await choose('runtimeLogMode', 'overwrite')
  await choose('runtimeLogMode', 'append')
  await w.evaluate(() => {
    console.info('[Player] Runtime persisted')
    console.error('Authorization: Bearer SECRET_SHOULD_NOT_APPEAR')
  })
  await waitLog('Runtime persisted')
  await form.locator('[data-recording=runtime]').getByRole('button', { name: '打开目录' }).click()
  runtimeFile = (await read()).path
  for (let i = 0; i < 40 && !(await app.evaluate(() => globalThis.testFolder)); i++) await delay(30)
  assert.equal(await app.evaluate(() => globalThis.testFolder), dirname(runtimeFile))
  assert.match(readFileSync(runtimeFile, 'utf8'), /Runtime persisted/)
  assert.doesNotMatch(readFileSync(runtimeFile, 'utf8'), /SECRET_SHOULD_NOT_APPEAR/)
  await toggle('consoleCapture', false)
  const before = readFileSync(runtimeFile, 'utf8')
  await w.evaluate(() => console.warn('[Player] secret test OFF'))
  assert.deepEqual((await read()).lines, [])
  await toggle('memoryMonitor', true)
  await choose('memoryInterval', 1)
  await toggle('memoryLogEnabled', true)
  await choose('memoryLogMode', 'append')
  await w.waitForFunction(() =>
    window.light.recording('memory', 'read', 0).then((v) => v.points.length >= 3)
  )
  const mem = await read('memory')
  memoryFile = mem.path
  const last = mem.points.at(-1)
  assert.ok(last.working > 0 && last.cpu >= 0)
  assert.ok(last.heap > 0, 'renderer heap')
  assert.ok(mem.processes.some((p) => p.role === 'Renderer' && p.working > 0))
  assert.equal(readFileSync(runtimeFile, 'utf8'), before)
  console.log(
    'PASS independent file gates, live memory samples and renderer heap',
    mem.processes.length,
    'processes'
  )
  await key('Alt+Shift+M')
  await panel.locator('.dev-plot').waitFor()
  await panel.locator('summary').click()
  await panel.locator('tr').last().scrollIntoViewIfNeeded()
  await shot('memory')
  await panel.getByLabel('监控指标').selectOption('heap')
  await panel.locator('.dev-plot svg').hover()
  await key('Escape')
  await panel.waitFor({ state: 'detached' })
  await form.locator('.dev-monitor').waitFor()
  const samples = (await read('memory')).points.length
  await w.waitForFunction(
    (n) => window.light.recording('memory', 'read', 0).then((v) => v.points.length > n),
    samples
  )
  // Closing the gate must flush even the last batch still in memory.
  await toggle('memoryMonitor', false)
  const stopped = readFileSync(memoryFile, 'utf8')
  const finalSample = JSON.parse(stopped.trim().split('\n').at(-1))
  assert.ok(finalSample.processes.length > 0 && finalSample.id > last.id)
  await w.waitForTimeout(1300)
  assert.equal((await read('memory')).points.length, 0)
  assert.equal(stopped, readFileSync(memoryFile, 'utf8'))
  await toggle('consoleCapture', true)
  await click('完成')
  await w.locator('.backdrop.settings').waitFor({ state: 'detached' })
  await key('Alt+Shift+D')
  await panel.locator('.dev-log').waitFor()
  await key('Alt+Shift+M')
  await panel.locator('[data-recording=memory]').waitFor()
  assert.equal((await prefs()).memoryMonitor, false)
  await key('Alt+Shift+M')
  await panel.waitFor({ state: 'detached' })
  await set({ language: 'en', theme: 'day', reduce: true })
  await resize(690, 490)
  await click('Settings')
  await w.locator('.pref-search input').fill('Sample interval')
  await w.locator('.pref-results button').first().click()
  await toggle('memoryMonitor', true)
  await choose('memoryInterval', 5)
  await field('memoryInterval').locator('.setting-info').click()
  await shot('narrow')
  await key('Alt+Shift+M')
  await panel.locator('.dev-plot').waitFor()
  await panel.locator('.dev-plot').scrollIntoViewIfNeeded()
  await shot('narrow-chart')
  await key('Escape')
  await panel.waitFor({ state: 'detached' })
  await click('Revert')
  await w.locator('.backdrop.settings').waitFor({ state: 'detached' })
  assert.equal((await prefs()).memoryMonitor, false)
  assert.equal((await prefs()).memoryInterval, 1)
  await key('Alt+Shift+D')
  await panel.locator('.dev-log').waitFor()
  await checkLogText()
  await shot('narrow-log')
  await key('Escape')
  await panel.waitFor({ state: 'detached' })
  await set({ shortcutsOn: false })
  await waitPref('shortcutsOn', false)
  await key('Alt+Shift+D')
  await w.waitForTimeout(250)
  assert.equal(await panel.count(), 0)
  await set({ shortcutsOn: true, consoleCapture: false })
  await waitPref('consoleCapture', false)
  assert.deepEqual(errors, [])
  console.log(
    'PASS shortcuts, Escape, background sampling, stop, narrow bilingual layout, search and revert'
  )
} catch (error) {
  await w.screenshot({ path: join(shots, 'failure.png') }).catch(() => {})
  console.error(errors)
  console.error(
    'last rows',
    (await read().catch(() => ({ lines: [] }))).lines.slice(-4).map((v) => [v.level, v.scope])
  )
  throw error
} finally {
  await app.close()
}
const restart = await launch()
try {
  const win = await restart.firstWindow()
  await win.locator('main').waitFor()
  const restored = await win.evaluate(async () => (await window.light.initial()).prefs)
  assert.equal(restored.consoleCapture, false)
  assert.equal(restored.runtimeLogEnabled, true)
  assert.equal(restored.memoryLogMode, 'append')
  assert.equal(restored.memoryInterval, 1)
  assert.deepEqual(
    await win.evaluate(async () => (await window.light.recording('runtime', 'read', 0)).lines),
    []
  )
  console.log('PASS recording settings and disabled capture across restart')
} finally {
  await restart.close()
}
